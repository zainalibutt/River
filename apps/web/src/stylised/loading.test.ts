import { describe, expect, it } from 'vitest'
import { cuesFor, deciding, shotAt } from './director'
import { TableFeed, type TableNews } from './feed'
import { slowest } from './frames-count'
import { placeOf } from './live'
import { filmed, Journey, SHARE, STEPS } from './loading'
import { type Act, arrange, HERO } from './stage'

describe('the wait for the carriage', () => {
  it('counts what is done, and comes to exactly all of it', () => {
    expect(STEPS.reduce((sum, step) => sum + SHARE[step], 0)).toBeCloseTo(1, 9)
    const way = new Journey()
    way.begin()
    expect(way.progress).toEqual({ phase: 'loading', part: 0, step: 'code' })
    for (const step of STEPS) {
      way.tell(step, 0, 4)
      expect(way.progress.step).toBe(step)
      way.tell(step, 4, 4)
    }
    expect(way.progress.part).toBeCloseTo(1, 9)
    expect(way.marks.map((mark) => mark.name)).toEqual(['begin', ...STEPS])
  })

  it('never takes back what it has said, whoever else turns up', () => {
    const way = new Journey()
    way.begin()
    way.tell('people', 5, 6)
    const said = way.progress.part
    way.tell('people', 5, 9)
    expect(way.progress.part).toBe(said)
    way.tell('people', 9, 9)
    expect(way.progress.part).toBeGreaterThan(said)
  })

  it('starts from nothing the next time, and says nothing more once the room is open', () => {
    const way = new Journey()
    way.begin()
    way.tell('code', 1, 1)
    way.enter('ready')
    way.tell('people', 0, 3)
    expect(way.progress.part).toBe(1)
    way.begin()
    expect(way.progress.part).toBe(0)
  })

  it('is followed by the film only for somebody the table is not waiting for', () => {
    expect(filmed(true, false)).toBe(true)
    expect(filmed(true, true)).toBe(false)
    expect(filmed(false, false)).toBe(false)
  })
})

describe('the count of frames', () => {
  it('knows the average, the slowest of the recent ones, and forgets the rest', () => {
    const times = [400, ...new Array(200).fill(10), 60]
    const { mean, worst, dropped } = slowest(times, 1000)
    expect(worst).toBe(60)
    expect(dropped).toBe(1)
    expect(mean).toBeCloseTo((60 + 94 * 10) / 95, 6)
    expect(times).toHaveLength(95)
  })
})

describe('the camera at a real table', () => {
  const seats = 6
  const mine = 2
  const news = (more: Partial<TableNews>): TableNews => ({
    seats,
    heroSeat: mine,
    handNumber: 1,
    stacks: [0, 1, 2, 3].map((seat) => ({ seat, amount: 1000 })),
    holeSeats: [0, 1, 2, 3].map((seat) => ({
      seat,
      mucked: false,
      shown: null,
      revealDelay: 0,
      secondRevealDelay: 0,
    })) as unknown as TableNews['holeSeats'],
    moments: [],
    cues: [],
    board: [],
    turn: false,
    ...more,
  })
  const flop = [
    { rank: 'A', suit: 'h' },
    { rank: 'K', suit: 'd' },
    { rank: '2', suit: 'c' },
  ] as unknown as TableNews['board']
  const away = (hand: readonly Act[], t: number) => {
    const [here, home] = [shotAt(cuesFor(hand), t, false, deciding(hand)), shotAt([], t, true)]
    return Math.hypot(...here.at.map((value, i) => value - (home.at[i] ?? 0)))
  }
  arrange(seats - 1)

  it('films the flop for somebody with cards who has not been asked yet', () => {
    const feed = new TableFeed()
    feed.tell(0, news({}))
    feed.tell(10, news({ board: flop }))
    expect(away(feed.live.state.hand, 12)).toBeGreaterThan(0.3)
  })

  it('keeps still from the moment they are asked, and is home soon after', () => {
    const first = new TableFeed()
    first.tell(0, news({}))
    first.tell(10, news({ board: flop, turn: true }))
    for (let t = 10; t < 20; t += 0.1) expect(away(first.live.state.hand, t)).toBeLessThan(0.006)

    const late = new TableFeed()
    late.tell(0, news({}))
    late.tell(10, news({ board: flop }))
    late.tell(11.5, news({ board: flop, turn: true }))
    expect(away(late.live.state.hand, 11.5)).toBeGreaterThan(0.1)
    for (let t = 12.3; t < 20; t += 0.1) expect(away(late.live.state.hand, t)).toBeLessThan(0.006)
  })

  it('takes a blind for a blind, and not for an answer', () => {
    const feed = new TableFeed()
    const blind = {
      serial: 1,
      handNumber: 1,
      commits: [{ seat: mine, amount: 50, path: 'push' }],
      awards: [],
      sweep: false,
      truth: { bets: [{ seat: mine, amount: 50 }], pot: 0 },
    } as unknown as TableNews['moments'][number]
    feed.tell(0, news({ moments: [blind], turn: true }))
    feed.tell(1, news({ moments: [blind], turn: true }))
    const { hand } = feed.live.state
    expect(hand.filter((act) => act.kind === 'turn')).toHaveLength(1)
    expect(deciding(hand)).toEqual([[expect.any(Number), Number.POSITIVE_INFINITY]])
  })

  it('walks home from the last pot when the next hand is dealt, and does not jump', () => {
    const winner = placeOf(0, mine, seats) ?? 0
    const last: Act[] = [
      { at: 0, kind: 'deal', places: [0, 1, 2, HERO] },
      { at: 9, kind: 'fold', seat: HERO },
      { at: 10, kind: 'win', seat: winner, amount: 900, big: true },
    ]
    const dealt = 12.5
    let was: readonly number[] | null = null
    let worst = 0
    for (let t = 9; t < 18; t += 1 / 60) {
      const hand: Act[] = t < dealt ? last : [...last, { at: dealt, kind: 'deal', places: [0, 1] }]
      const { at } = shotAt(cuesFor(hand), t, false, deciding(hand))
      if (was !== null)
        worst = Math.max(worst, Math.hypot(...at.map((x, i) => x - (was?.[i] ?? 0))))
      was = at
    }
    expect(away([...last, { at: dealt, kind: 'deal', places: [0, 1] }], dealt)).toBeGreaterThan(0.5)
    expect(worst).toBeLessThan(0.12)
    expect(away([...last, { at: dealt, kind: 'deal', places: [0, 1] }], dealt + 1)).toBeLessThan(
      0.01,
    )
  })
})
