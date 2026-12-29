import {
  BettingHand,
  type BotDecision,
  type BotObservationV1,
  type BotPolicy,
  type Card,
  type HandAction,
  type HandRecord,
  midasPersonality,
  mulberry32,
  type Street,
  type TurnAction,
} from '@river/engine'
import { withStrategyCapture } from './bot-aivat.js'
import { applyRecorded, viewAt } from './bot-public-replay.js'
import { emptyOpponentSummary, profileFor } from './bot-service.js'

/**
 * What River's solver would have done at each of one player's own decisions in
 * a hand that is over.
 *
 * It is asked the way it is asked at the table: with that player's two cards,
 * what everybody could see at that moment, and nothing that came later. What
 * anybody else held is not in the record and is not used.
 */

/** Raised when the answers would come out differently, so an old one is worked out again. */
export const REVIEW_VERSION = 1

export interface ReviewChoice {
  action: TurnAction
  /** How often the solver does this here, from 0 to 1. */
  share: number
}

export interface ReviewedDecision {
  /** Which of the record's actions this was. */
  index: number
  street: Street
  pot: number
  /** What it cost to stay in: 0 where a check was free. */
  toCall: number
  currentBet: number
  took: TurnAction
  /** Most often first, or null where the solver had no answer. */
  choices: ReviewChoice[] | null
  /** Why there is none: more than two were still in, or it was a spot it does not work out. */
  why: 'many' | 'unsolved' | null
}

export interface HandReview {
  version: number
  decisions: ReviewedDecision[]
}

interface OwnDecision {
  index: number
  taken: HandAction
  observation: BotObservationV1
}

/**
 * The player's decisions as they stood, from the record alone, or null for a
 * record that does not replay. A record does not say who had the button, so
 * each seat is tried: only the right one puts every action in its place.
 */
export function ownDecisions(
  record: HandRecord,
  playerId: string,
  ownHole: readonly Card[],
): OwnDecision[] | null {
  if (record.seats.length < 2 || record.actions.length === 0) return null
  for (let dealerIndex = 0; dealerIndex < record.seats.length; dealerIndex += 1) {
    const found = replayed(record, playerId, ownHole, dealerIndex)
    if (found !== null) return found
  }
  return null
}

function replayed(
  record: HandRecord,
  playerId: string,
  ownHole: readonly Card[],
  dealerIndex: number,
): OwnDecision[] | null {
  const own: OwnDecision[] = []
  try {
    const hand = new BettingHand({
      seats: record.seats.map((seat) => ({ id: seat.playerId, stack: seat.startingStack })),
      dealerIndex,
      smallBlind: record.stake.smallBlind,
      bigBlind: record.stake.bigBlind,
    })
    const table = {
      roomId: 'review',
      handNumber: record.handNumber,
      board: record.board,
      dealerSeat: record.seats[dealerIndex]?.seat,
      seats: record.seats.map((seat) => ({
        seat: seat.seat,
        playerId: seat.playerId,
        stack: seat.startingStack,
        betHand: 0,
        betStreet: 0,
        folded: false,
        allIn: false,
        away: false,
      })),
      opponents: record.seats
        .filter((seat) => seat.playerId !== playerId)
        .map((seat) => emptyOpponentSummary(seat.playerId)),
    } as unknown as BotObservationV1
    for (const [index, taken] of record.actions.entries()) {
      const seat = record.seats.find((entry) => entry.seat === taken.seat)
      if (
        seat === undefined ||
        hand.finished ||
        hand.toActId !== seat.playerId ||
        hand.street !== taken.street ||
        (taken.potBefore !== undefined && taken.potBefore !== hand.pot())
      ) {
        return null
      }
      if (seat.playerId === playerId) {
        const view = viewAt(hand, table, seat, record.actions.slice(0, index), {})
        own.push({
          index,
          taken,
          observation: { ...view, actor: { ...view.actor, hole: ownHole } },
        })
      }
      applyRecorded(hand, seat.playerId, taken)
    }
  } catch {
    return null
  }
  return own
}

/** A policy's wish as the table would have taken it, so two that come to one action are one. */
function asPlayed(decision: BotDecision, observation: BotObservationV1): TurnAction {
  const { legal } = observation
  const quiet: TurnAction = legal.check ? { kind: 'check' } : { kind: 'fold' }
  if (decision.kind === 'raiseTo') {
    if (!legal.raiseTo.enabled) return legal.allIn.enabled ? { kind: 'allIn' } : { kind: 'call' }
    const to = Math.min(Math.max(decision.to, legal.raiseTo.min), legal.raiseTo.max)
    return to === legal.raiseTo.max ? { kind: 'allIn' } : { kind: 'raiseTo', to }
  }
  if (decision.kind === 'call') return legal.call.enabled ? { kind: 'call' } : quiet
  if (decision.kind === 'allIn') return legal.allIn.enabled ? { kind: 'allIn' } : { kind: 'call' }
  return decision.kind === 'check' ? quiet : { kind: decision.kind }
}

const keyOf = (action: TurnAction) =>
  action.kind === 'raiseTo' ? `raiseTo:${action.to}` : action.kind

export function reviewHand(
  record: HandRecord,
  playerId: string,
  ownHole: readonly Card[],
  policy: BotPolicy,
  beforeEach: () => void = () => undefined,
  /** Whether the answer just given was cut off too early to be worth anything. */
  cutShort: () => boolean = () => false,
): HandReview | null {
  const decisions = ownDecisions(record, playerId, ownHole)
  if (decisions === null) return null
  const personality = midasPersonality()
  return {
    version: REVIEW_VERSION,
    decisions: decisions.map(({ index, taken, observation }): ReviewedDecision => {
      const base = {
        index,
        street: observation.street,
        pot: observation.pot,
        toCall: observation.amountToCall,
        currentBet: observation.currentBet,
        took: taken.action,
      }
      beforeEach()
      const rng = mulberry32(record.handNumber + index)
      let captured: ReturnType<typeof withStrategyCapture>['choices']
      try {
        captured = withStrategyCapture(rng, () =>
          policy.decide({
            observation,
            profile: profileFor(personality),
            personality,
            tilt: observation.tilt,
            rng,
          }),
        ).choices
      } catch {
        captured = undefined
      }
      if (cutShort()) captured = undefined
      if (captured === undefined) {
        const live = observation.seats.filter((seat) => seat.playerId !== null && !seat.folded)
        return { ...base, choices: null, why: live.length > 2 ? 'many' : 'unsolved' }
      }
      const shares = new Map<string, ReviewChoice>()
      for (const { decision, probability } of captured) {
        const action = asPlayed(decision, observation)
        const entry = shares.get(keyOf(action)) ?? { action, share: 0 }
        entry.share += probability
        shares.set(keyOf(action), entry)
      }
      const choices = [...shares.values()]
        .filter((choice) => choice.share >= 0.005)
        .map((choice) => ({ ...choice, share: Math.round(choice.share * 1000) / 1000 }))
        .sort((a, b) => b.share - a.share)
      return { ...base, choices, why: null }
    }),
  }
}
