import type { HandRecord } from '@river/engine'
import { describe, expect, it } from 'vitest'
import {
  peopleIn,
  type RecordedHand,
  recordedHandFrom,
  SESSION_GAP_MS,
  scorecard,
  sessions,
} from './player-record'

const record = {
  handNumber: 1,
  seats: [] as HandRecord['seats'],
  actions: [] as HandRecord['actions'],
  results: [] as HandRecord['results'],
} as HandRecord

function hand(overrides: Partial<RecordedHand>): RecordedHand {
  return {
    handId: 'h',
    playedAtMs: 0,
    roomKind: 'bots',
    bigBlind: 500,
    netChips: 0,
    showed: false,
    record,
    ownHole: null,
    shown: {},
    opponents: [],
    ...overrides,
  }
}

describe('a private record', () => {
  const hands = [
    hand({ playedAtMs: 0, netChips: 1_500, showed: true, opponents: ['Nell'] }),
    hand({ playedAtMs: 60_000, netChips: -500, showed: true, opponents: ['Nyx', 'Jules'] }),
    hand({ playedAtMs: 120_000, netChips: -1_000, bigBlind: 1_000 }),
    hand({ playedAtMs: 120_000 + SESSION_GAP_MS + 1, netChips: 2_000 }),
  ]

  it('counts each hand at its own stake and every showdown', () => {
    expect(scorecard(hands, 'me')).toEqual({
      hands: 4,
      netBigBlinds: 5,
      showdowns: 2,
      showdownsWon: 1,
    })
  })

  it('counts a showdown lost without showing, and not one already folded out of', () => {
    const seats = ['me', 'bot:nell', 'bot:mickey'].map((playerId, seat) => ({
      seat,
      playerId,
      startingStack: 100_000,
    }))
    const results = seats.map(({ seat }) => ({ seat, delta: 0, showed: seat === 1 }))
    const lost = { ...record, seats, results }
    const folded = {
      ...lost,
      actions: [{ seat: 0, street: 'flop' as const, action: { kind: 'fold' as const } }],
    }
    const counted = (one: HandRecord) => scorecard([hand({ record: one })], 'me').showdowns
    expect(counted(lost)).toBe(1)
    expect(counted(folded)).toBe(0)
  })

  it('splits sittings where play stopped for half an hour, newest first', () => {
    expect(sessions(hands).map((entry) => [entry.hands, entry.netBigBlinds])).toEqual([
      [1, 4],
      [3, 1],
    ])
  })

  it('puts each name and the cards that were shown back in their seats', () => {
    const seat = (at: number, playerId: string) => ({ seat: at, playerId, startingStack: 1 })
    const queens = [
      { rank: 'Q', suit: 's' },
      { rank: 'Q', suit: 'd' },
    ] as const
    const saved = hand({
      record: {
        ...record,
        seats: [seat(1, 'ben'), seat(4, 'me'), seat(6, 'bot:nell')],
      } as HandRecord,
      opponents: ['Ben', 'Nyx'],
      shown: { '6': queens },
    })
    expect(peopleIn(saved, 'me')).toEqual([
      { seat: 1, name: 'Ben', cards: null },
      { seat: 4, name: 'You', cards: saved.ownHole },
      { seat: 6, name: 'Nyx', cards: queens },
    ])
  })

  it('refuses a row it cannot read', () => {
    expect(recordedHandFrom({ hand_id: 'x', record: {}, big_blind: 0 })).toBeNull()
    expect(
      recordedHandFrom({
        hand_id: 'x',
        record: {},
        big_blind: 500,
        played_at: '2026-10-09T18:00:00Z',
        net_chips: '-250',
        showed: true,
        opponents: ['Nell'],
      }),
    ).toMatchObject({ netChips: -250, showed: true, opponents: ['Nell'] })
  })
})
