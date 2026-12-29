import { describe, expect, it } from 'vitest'
import { houseLine, signedBlinds, standingLine, standingsFrom } from './house-board'

describe('the board against Midas and Nyx', () => {
  it('says outright what somebody has lost or won', () => {
    expect(standingLine('midas', { hands: 40, net: -12.34 })).toBe(
      'You have lost 12.3 big blinds to Midas over 40 hands.',
    )
    expect(standingLine('nyx', { hands: 1, net: 1.5 })).toBe(
      'You are up 1.5 big blinds against Nyx over 1 hand.',
    )
    expect(standingLine('nyx', { hands: 9, net: 0.01 })).toBe('You and Nyx are level over 9 hands.')
    expect(standingLine('midas', undefined)).toBe('You have not played Midas yet.')
  })

  it('gives the bot its own side', () => {
    const board = { bot: 'midas' as const, people: 3, hands: 1200, net: 41.5, rows: [] }
    expect(houseLine(board)).toBe(
      'Midas is up 41.5 big blinds against 3 players, over 1,200 hands.',
    )
    expect(houseLine({ ...board, people: 0 })).toBe('Nobody has played Midas yet.')
  })

  it('signs a result, and calls a rounded nothing nothing', () => {
    expect([12.5, -3, -0.04].map(signedBlinds)).toEqual(['+12.5 bb', '−3 bb', '0 bb'])
  })

  it('reads its own rows as the database gives them, numerics as text', () => {
    expect(
      standingsFrom([
        { bot: 'midas', hands: 40, net_big_blinds: '-12.34' },
        { bot: 'other', hands: 1, net_big_blinds: '1' },
      ]),
    ).toEqual({ midas: { hands: 40, net: -12.34 } })
  })
})
