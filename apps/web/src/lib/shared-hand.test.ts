import type { SharedHand } from '@river/server'
import { describe, expect, it } from 'vitest'
import { sharedRecord } from './shared-hand'

const card = (rank: string, suit: string) => ({ rank, suit })
const hand = {
  version: 1,
  playedAtMs: 1,
  stake: { smallBlind: 250, bigBlind: 500 },
  from: 4,
  seats: [
    { seat: 1, name: 'Nyx', bot: true, startingStack: 100_000, cards: null },
    {
      seat: 4,
      name: 'Ann',
      bot: false,
      startingStack: 100_000,
      cards: [card('A', 's'), card('K', 'd')],
    },
  ],
  actions: [],
  board: [],
  potSize: 750,
  results: [],
  review: null,
} as unknown as SharedHand

describe('a hand behind a link', () => {
  it('is told of by seat, with the house marked and the sharer’s own cards', () => {
    const told = sharedRecord(hand)
    expect(told.from).toBe('Ann')
    expect(told.cards).toHaveLength(2)
    expect(told.record.seats.map((seat) => seat.playerId)).toEqual(['bot:seat-1', 'seat-4'])
    expect(told.people[0]).toEqual({ seat: 1, name: 'Nyx', cards: null })
  })

  it('carries no seed, which would give away the cards nobody showed', () => {
    expect(sharedRecord(hand).record).toMatchObject({ commit: '', revealedSeed: null })
  })
})
