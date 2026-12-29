import { existsSync } from 'node:fs'
import type { BotPolicy, Card, HandRecord } from '@river/engine'
import { describe, expect, it } from 'vitest'
import { captureCumulativeStrategy } from './bot-aivat.js'
import { pokerGuardPolicy } from './bot-poker-guard.js'
import { RIVER_CANDIDATE_TUNING, riverSolverPolicy } from './bot-river-policy.js'
import { setSolveDeadline, takeBelowFloorSolves } from './bot-river-solver.js'
import { ownDecisions, reviewHand } from './hand-review.js'
import { workerHandReviewer } from './hand-reviewer.js'

const cards = (text: string) =>
  text.split(' ').map((card) => ({ rank: card[0], suit: card[1] })) as Card[]
const hole = cards('As Kd')

/** Heads-up at 250/500: Ann has the button and raises, Nyx calls, and it is checked to the river. */
const record: HandRecord = {
  handNumber: 7,
  startedAtMs: 0,
  stake: { smallBlind: 250, bigBlind: 500 },
  seats: [
    { seat: 2, playerId: 'bot:nell', startingStack: 50_000 },
    { seat: 5, playerId: 'ann', startingStack: 50_000 },
  ],
  actions: [
    { seat: 5, street: 'preflop', action: { kind: 'raiseTo', to: 1_250 }, amountCommitted: 1_000, potBefore: 750 }, // biome-ignore format: one action a line
    { seat: 2, street: 'preflop', action: { kind: 'call' }, amountCommitted: 750, potBefore: 1_750 }, // biome-ignore format: one action a line
    { seat: 2, street: 'flop', action: { kind: 'check' }, amountCommitted: 0, potBefore: 2_500 },
    { seat: 5, street: 'flop', action: { kind: 'check' }, amountCommitted: 0, potBefore: 2_500 },
    { seat: 2, street: 'turn', action: { kind: 'check' }, amountCommitted: 0, potBefore: 2_500 },
    { seat: 5, street: 'turn', action: { kind: 'check' }, amountCommitted: 0, potBefore: 2_500 },
    { seat: 2, street: 'river', action: { kind: 'raiseTo', to: 2_000 }, amountCommitted: 2_000, potBefore: 2_500 }, // biome-ignore format: one action a line
    { seat: 5, street: 'river', action: { kind: 'call' }, amountCommitted: 2_000, potBefore: 4_500 }, // biome-ignore format: one action a line
  ],
  board: cards('Ah 7c 2d 9s 4h'),
  potSize: 6_500,
  results: [],
  commit: 'c',
  revealedSeed: null,
}

describe('going back over a hand', () => {
  it('finds the button, and shows each decision only what was known then', () => {
    const own = ownDecisions(record, 'ann', hole)
    expect(own?.map(({ index }) => index)).toEqual([0, 3, 5, 7])
    expect(own?.map(({ observation }) => observation.dealerSeat)).toEqual([5, 5, 5, 5])
    expect(own?.map(({ observation }) => observation.board.length)).toEqual([0, 3, 4, 5])
    expect(own?.map(({ observation }) => observation.actions?.length)).toEqual([0, 3, 5, 7])
    expect(own?.[3]?.observation).toMatchObject({ pot: 4_500, amountToCall: 2_000 })
    expect(own?.[0]?.observation.actor.hole).toEqual(hole)
  })

  it('refuses a record whose actions do not add up', () => {
    const [first, ...rest] = record.actions
    const wrong = { ...record, actions: [{ ...first, potBefore: 9 }, ...rest] } as HandRecord
    expect(ownDecisions(wrong, 'ann', hole)).toBeNull()
    expect(ownDecisions({ ...record, actions: [] }, 'ann', hole)).toBeNull()
  })

  it('counts two wishes that come to one action as one, most often first', () => {
    const policy: BotPolicy = {
      id: 'split',
      version: 1,
      decide(context) {
        captureCumulativeStrategy(
          context.rng,
          [0.2, 0.3, 0.5],
          (index) =>
            [{ kind: 'raiseTo', to: 10 }, { kind: 'raiseTo', to: 20 }, { kind: 'call' }][
              index
            ] as never,
        )
        return {
          policyId: 'split',
          policyVersion: 1,
          observationVersion: 1,
          decision: { kind: 'call' },
          fallbackReason: null,
        }
      },
    }
    const review = reviewHand(record, 'ann', hole, policy)
    expect(review?.decisions[0]?.choices).toEqual([
      { action: { kind: 'raiseTo', to: 1_000 }, share: 0.5 },
      { action: { kind: 'call' }, share: 0.5 },
    ])
  })

  it('says it has no answer where the solver gave none', () => {
    const silent: BotPolicy = {
      id: 'silent',
      version: 1,
      decide: () => {
        throw new Error('no')
      },
    }
    const review = reviewHand(record, 'ann', hole, silent)
    expect(review?.decisions[0]).toMatchObject({ choices: null, why: 'unsolved' })
  })

  it('says a decision was not worked out rather than give half an answer', () => {
    const river = riverSolverPolicy(pokerGuardPolicy, 'river-solver', 1, RIVER_CANDIDATE_TUNING)
    takeBelowFloorSolves()
    const review = reviewHand(
      record,
      'ann',
      hole,
      river.policy,
      () => setSolveDeadline(performance.now(), 0.5, performance.now()),
      () => takeBelowFloorSolves() > 0,
    )
    setSolveDeadline(undefined)
    expect(review?.decisions[3]).toMatchObject({ street: 'river', choices: null, why: 'unsolved' })
  })

  it('works a hand out on its own thread, without any model', async () => {
    const reviewer = workerHandReviewer({ execArgv: ['--import', 'tsx'], decisionMostMs: 25_000 })
    const review = await reviewer.review(record, 'ann', hole)
    await reviewer.close()
    if (review === null || review === 'busy') throw new Error('no review')
    expect(review.decisions).toHaveLength(4)
    const [preflop, , , river] = review.decisions
    // The tables for before the flop are not in the repository, and without them it says so.
    const tables = existsSync(new URL('../models/private/preflop/v3/100bb.json', import.meta.url))
    if (!tables) expect(preflop).toMatchObject({ choices: null, why: 'unsolved' })
    for (const one of tables ? [preflop, river] : [river]) {
      const total = one?.choices?.reduce((sum, choice) => sum + choice.share, 0) ?? 0
      expect(total).toBeGreaterThan(0.95)
      expect(total).toBeLessThan(1.01)
    }
    // Top pair with the best kicker is raised before the flop and does not fold on this river.
    if (tables) expect(preflop?.choices?.[0]?.action.kind).toBe('raiseTo')
    expect(river?.choices?.[0]?.action.kind).not.toBe('fold')
  }, 60_000)
})
