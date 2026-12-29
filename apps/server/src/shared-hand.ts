import type { Card, HandRecord, HandSeatResult } from '@river/engine'
import { isBotPlayer } from './bot-service.js'
import type { HandReview } from './hand-review.js'

/** One player's saved hand, as the server reads it back to go over it or to share it. */
export interface SavedHand {
  playedAtMs: number
  record: HandRecord
  ownHole: readonly Card[] | null
  shown: Readonly<Record<string, readonly Card[]>>
  /** The others' names, in the order of the record's seats. */
  opponents: readonly string[]
  review: HandReview | null
}

export interface SharedSeat {
  seat: number
  name: string
  bot: boolean
  startingStack: number
  /** The cards seen here: the owner's own, and anybody's who showed. */
  cards: readonly Card[] | null
}

/**
 * A hand as whoever has its link sees it.
 *
 * Built field by field, never copied from the record. The record names players
 * by their account ids and holds the seed the deck was cut from, and that seed
 * gives away every card dealt, the ones nobody showed among them.
 */
export interface SharedHand {
  version: 1
  playedAtMs: number
  stake: { smallBlind: number; bigBlind: number }
  /** The seat of whoever shared it. */
  from: number
  seats: SharedSeat[]
  actions: HandRecord['actions']
  board: readonly Card[]
  potSize: number
  results: HandSeatResult[]
  review: HandReview | null
}

export function sharedHand(
  saved: SavedHand,
  ownerId: string,
  ownerName: string,
): { hand: SharedHand; people: string[] } | null {
  const { record } = saved
  const own = record.seats.find((seat) => seat.playerId === ownerId)
  if (own === undefined) return null
  const others = record.seats.filter((seat) => seat.playerId !== ownerId)
  const nameOf = (playerId: string) =>
    saved.opponents[others.findIndex((seat) => seat.playerId === playerId)] ?? 'A player'
  const showed = new Set(record.results.filter((one) => one.showed).map((one) => one.seat))
  return {
    people: record.seats.map((seat) => seat.playerId).filter((id) => !isBotPlayer(id)),
    hand: {
      version: 1,
      playedAtMs: saved.playedAtMs,
      stake: { smallBlind: record.stake.smallBlind, bigBlind: record.stake.bigBlind },
      from: own.seat,
      seats: record.seats.map(({ seat, playerId, startingStack }) => ({
        seat,
        name: playerId === ownerId ? ownerName : nameOf(playerId),
        bot: isBotPlayer(playerId),
        startingStack,
        cards:
          playerId === ownerId
            ? saved.ownHole
            : showed.has(seat)
              ? (saved.shown[String(seat)] ?? null)
              : null,
      })),
      actions: record.actions.map((entry) => ({
        seat: entry.seat,
        street: entry.street,
        action: entry.action,
        ...(entry.amountCommitted === undefined ? {} : { amountCommitted: entry.amountCommitted }),
        ...(entry.potBefore === undefined ? {} : { potBefore: entry.potBefore }),
        ...(entry.streetBetAfter === undefined ? {} : { streetBetAfter: entry.streetBetAfter }),
      })),
      board: record.board,
      potSize: record.potSize,
      results: record.results.map(({ seat, delta, showed: seen }) => ({
        seat,
        delta,
        showed: seen,
      })),
      review: saved.review,
    },
  }
}
