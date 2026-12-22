import type { RoomSeatView, RoomView } from '@river/server'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TableCluster } from '@/components/room-table/table-cluster'

/**
 * The server deals an all-in run-out in one message; the dealer on the felt takes several seconds
 * to turn it over. The panel beside it must not get there first.
 */

const you: RoomSeatView = {
  seat: 0,
  playerId: 'you',
  name: 'you',
  stack: 0,
  betHand: 0,
  betStreet: 0,
  folded: false,
  allIn: true,
  hole: null,
  hasHole: true,
  sittingOut: false,
  busted: false,
  disconnected: false,
  dealer: false,
}

const runOut: RoomView = {
  venueId: 'rooftop',
  handNumber: 3,
  phase: 'between',
  street: 'river',
  board: [
    { rank: 'A', suit: 's' },
    { rank: '2', suit: 'd' },
    { rank: '7', suit: 's' },
    { rank: '9', suit: 'h' },
    { rank: '3', suit: 'd' },
  ],
  pot: 201_000,
  currentBet: 0,
  countdownMs: 0,
  seats: [you],
  currentActor: null,
  legal: null,
  turnDeadlineMs: null,
  turnBudgetMs: null,
  commit: null,
  revealedSeed: null,
  clientSeeds: null,
  message: null,
  revealed: false,
  selfId: 'you',
  challenges: [],
  hostPlayerId: 'you',
  inviteCode: 'ABCDEF',
}

const panel = (boardShown: number | null) =>
  renderToStaticMarkup(
    createElement(TableCluster, {
      view: runOut,
      peek: false,
      onPeek: () => undefined,
      compact: false,
      dealt: true,
      boardShown,
      showing: false,
      bigBlind: null,
    }),
  )
const cards = (markup: string) => markup.split('class="cluster-board-card"').length - 1

describe('the panel beside the felt', () => {
  it('shows only the cards the dealer has turned over', () => {
    expect(panel(0)).not.toContain('community cards')
    for (const [turned, street] of [
      [3, 'flop'],
      [4, 'turn'],
      [5, 'river'],
    ] as const) {
      expect(cards(panel(turned))).toBe(turned)
      expect(panel(turned)).toContain(`${street}, ${turned} community cards`)
    }
  })

  it('shows what the server sent where no felt is counting', () => {
    expect(cards(panel(null))).toBe(5)
  })
})
