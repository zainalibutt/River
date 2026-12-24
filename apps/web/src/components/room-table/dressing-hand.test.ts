import { DEFAULT_STAKE } from '@river/engine'
import type { RoomView } from '@river/server'
import { describe, expect, it } from 'vitest'
import { standing } from './dressing-hand'

const BIG = DEFAULT_STAKE.bigBlind
const view = (board: number, mine: number, theirs: number) =>
  ({
    selfId: 'me',
    board: Array.from({ length: board }, () => '2c'),
    seats: [
      { playerId: 'me', betStreet: mine },
      { playerId: 'them', betStreet: theirs },
    ],
  }) as unknown as RoomView

describe('what stands, as said by the looking-glass', () => {
  it('does not call the blinds a raise', () => {
    expect(standing(view(0, 0, BIG), null)).toBe('Not raised')
  })
  it('says what it was raised to, and whether it has been met', () => {
    expect(standing(view(0, 0, BIG * 3), null)).toMatch(/^Raised to .*\d$/)
    expect(standing(view(0, BIG * 3, BIG * 3), null)).toMatch(/, matched$/)
  })
  it('calls the first chips after the flop a bet', () => {
    expect(standing(view(3, 0, 0), null)).toBe('No bet')
    expect(standing(view(3, 0, BIG), null)).toMatch(/^Bet /)
  })
})
