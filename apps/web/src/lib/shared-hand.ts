import type { Card, HandRecord } from '@river/engine'
import type { SharedHand } from '@river/server'
import type { HandPerson } from './hand-story'

/**
 * A shared hand as the hand panel reads one. A shared hand has no player ids, so
 * each seat stands for itself, with the house's marked the way the house is.
 */
export function sharedRecord(hand: SharedHand): {
  record: HandRecord
  people: HandPerson[]
  from: string
  cards: readonly Card[] | null
} {
  const sharer = hand.seats.find((one) => one.seat === hand.from)
  return {
    record: {
      handNumber: 0,
      startedAtMs: hand.playedAtMs,
      stake: hand.stake,
      seats: hand.seats.map(({ seat, bot, startingStack }) => ({
        seat,
        startingStack,
        playerId: `${bot ? 'bot:' : ''}seat-${seat}`,
      })),
      actions: hand.actions,
      board: [...hand.board],
      potSize: hand.potSize,
      results: hand.results,
      commit: '',
      revealedSeed: null,
    },
    people: hand.seats.map(({ seat, name, cards }) => ({ seat, name, cards })),
    from: sharer?.name ?? 'A player',
    cards: sharer?.cards ?? null,
  }
}
