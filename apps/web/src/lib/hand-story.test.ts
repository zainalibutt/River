import type { Card, HandRecord } from '@river/engine'
import type { RoomEvent, RoomView } from '@river/server'
import { describe, expect, it } from 'vitest'
import { bestFive, type HandPerson, offerOf, storyOf } from './hand-story'
import { withCardsShown, withSettledHands } from './history'

const cards = (text: string) =>
  text.split(' ').map((one) => ({ rank: one[0], suit: one[1] }) as Card)
const record = (over: Partial<HandRecord> = {}): HandRecord => ({
  handNumber: 9,
  startedAtMs: 0,
  stake: { smallBlind: 1, bigBlind: 2 },
  seats: [
    { seat: 0, playerId: 'me', startingStack: 100 },
    { seat: 3, playerId: 'edna', startingStack: 100 },
    { seat: 5, playerId: 'nyx', startingStack: 100 },
  ],
  actions: [{ seat: 5, street: 'flop', action: { kind: 'fold' } }] as HandRecord['actions'],
  board: cards('Kh 7c 2d 9s 9d'),
  potSize: 210,
  results: [
    { seat: 0, delta: -100, showed: true },
    { seat: 3, delta: 110, showed: true },
    { seat: 5, delta: -10, showed: false },
  ],
  commit: 'c',
  revealedSeed: 's',
  ...over,
})
const people: HandPerson[] = [
  { seat: 0, name: 'Zed', cards: cards('Ks Ac') },
  { seat: 3, name: 'Edna', cards: cards('9h 4c') },
  { seat: 5, name: 'Nyx', cards: null },
]

describe('how a hand went', () => {
  it('says who won with what, what you had, and where it turned', () => {
    const story = storyOf(record(), people, 'me')
    expect(story.headline).toMatch(/^Lost to Edna: trip nines$/)
    expect(story.detail).toMatch(/^You had two pair.*ahead until the river\.$/i)
    expect(story.rows.map((row) => row.name)).toEqual(['Edna', 'You', 'Nyx'])
    expect(story.rows[0]?.counts).toHaveLength(5)
    expect(story.rows[2]?.folded).toBe('flop')
  })

  it('says nothing of a hand that was not seen', () => {
    const unseen = people.map((one) => (one.seat === 3 ? { ...one, cards: null } : one))
    const story = storyOf(record(), unseen, 'me')
    expect(story.headline).toBe('Lost to Edna')
    expect(story.rows[0]).toMatchObject({ made: null, counts: [] })
    expect(story.detail).not.toContain('ahead')
  })

  it('finds the five that count, and none before there are five', () => {
    expect(
      bestFive(cards('9h 4c Kh 7c 2d 9s 9d')).filter((card) => card.rank === '9'),
    ).toHaveLength(3)
    expect(bestFive(cards('9h 4c'))).toEqual([])
  })

  it('adds what somebody chose to show to the hand it was, and to no other', () => {
    const hands = withSettledHands(
      [],
      [record({ handNumber: 8 }), record()],
      undefined,
      () => people,
    )
    const shown = withCardsShown(hands, { handNumber: 9, seat: 5, cards: [null, ...cards('2h')] })
    expect(shown[0]?.people?.[2]?.cards).toEqual([null, ...cards('2h')])
    expect(shown[1]?.people?.[2]?.cards).toBeNull()
  })
})

describe('what there is left to show', () => {
  const view = {
    selfId: 'me',
    handNumber: 9,
    seats: [{ seat: 0, playerId: 'me', hole: cards('Ks Ac') }],
  } as unknown as RoomView
  const ended: RoomEvent = { kind: 'handRecorded', record: record() }
  const told = (event: RoomEvent) => offerOf(view, [event, ended])?.how ?? null
  it('is a hand that nobody has seen, by how it ended', () => {
    expect(told({ kind: 'uncontested', playerId: 'me', amount: 1 })).toBe('won')
    expect(told({ kind: 'uncontested', playerId: 'edna', amount: 1 })).toBe('folded')
    expect(told({ kind: 'showdown', awards: [], mucked: ['me'] })).toBe('lost')
    expect(told({ kind: 'showdown', awards: [] })).toBeNull()
    expect(offerOf(view, [])).toBeNull()
  })
})
