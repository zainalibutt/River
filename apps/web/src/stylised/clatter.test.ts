import { describe, expect, it } from 'vitest'
import { PACK } from './dealer-work'
import { shufflesIn } from './dealing'
import { discsAt, SQUARE, SWEEP } from './heaps'
import { hushAt, lineAt, score, stirs } from './sound'
import { type Act, arrange, contact, DEMO_HAND, DEMO_LENGTH, DEMO_STACKS, SEATS } from './stage'

/** How many of the table's chips are still on their way at a moment, and how many there are. */
function moving(hand: readonly Act[], t: number) {
  const [a, b] = [discsAt(hand, DEMO_STACKS, t - 0.008), discsAt(hand, DEMO_STACKS, t + 0.008)]
  if (a.length !== b.length) return Number.POSITIVE_INFINITY
  return a.filter((disc, i) => {
    const next = b[i]
    return (
      next !== undefined && Math.hypot(disc.x - next.x, disc.y - next.y, disc.z - next.z) > 0.0004
    )
  }).length
}

describe('the sound of the chips', () => {
  it('is only ever heard while chips are moving, or have that moment stopped', () => {
    arrange(5)
    const chips = score(DEMO_HAND).filter((hit) => hit.effect === 'made:chip')
    expect(chips.length).toBeGreaterThan(40)
    for (const { at } of chips) {
      const near = [-0.09, -0.06, -0.03, 0].some((back) => moving(DEMO_HAND, at + back) > 0)
      expect(near, `nothing moving at ${at.toFixed(2)}`).toBe(true)
    }
  })

  it('is over when they are still', () => {
    const chips = score(DEMO_HAND).filter((hit) => hit.effect === 'made:chip')
    for (const act of DEMO_HAND) {
      if (act.kind !== 'gather' && act.kind !== 'win') continue
      const [from, still] =
        act.kind === 'gather'
          ? [act.at, act.at + SWEEP + SQUARE]
          : [contact(act).grip, contact(act).release + 0.63]
      expect(moving(DEMO_HAND, still + 0.02)).toBe(0)
      const own = chips.filter((hit) => hit.at >= from && hit.at <= still)
      expect(own.length).toBeGreaterThan(5)
      expect(Math.max(...own.map((hit) => hit.at))).toBeGreaterThan(still - 0.15)
    }
  })

  it('never has two the same, so that a heap of them is not a loop', () => {
    const chips = score(DEMO_HAND).filter((hit) => hit.effect === 'made:chip')
    expect(new Set(chips.map((hit) => hit.at.toFixed(5))).size).toBeGreaterThan(chips.length * 0.95)
    expect(new Set(chips.map((hit) => hit.volume.toFixed(5))).size).toBeGreaterThan(
      chips.length * 0.9,
    )
  })
})

describe('what is heard at a real table', () => {
  it('does not change when more of the hand is known', () => {
    const whole = score(DEMO_HAND)
    for (let k = 1; k < DEMO_HAND.length; k++) {
      const next = DEMO_HAND[k]?.at ?? 0
      const before = (hits: ReturnType<typeof score>) =>
        hits.filter((hit) => hit.at < next && hit.effect !== 'made:scrape')
      expect(before(score(DEMO_HAND.slice(0, k)))).toEqual(before(whole))
    }
  })

  it('has nothing to say about chips nobody put in', () => {
    expect(score([{ at: 2, kind: 'gather' }])).toEqual([])
  })
})

describe('players in their chairs', () => {
  it('are heard now and then, the same way each time, and not while they act', () => {
    arrange(8)
    const heard = (hand: readonly Act[]) => {
      const hits = []
      for (let t = 0; t < 180; t += 0.05) hits.push(...stirs(hand, t, t + 0.05))
      return hits
    }
    const quiet = heard([])
    expect(heard([])).toEqual(quiet)
    expect(quiet.length).toBeGreaterThan(20)
    expect(quiet.length).toBeLessThan(150)
    for (const hit of quiet) expect(hit.volume).toBeLessThan(0.06)
    const busy = SEATS.flatMap((seat): Act[] =>
      Array.from({ length: 60 }, (_, i) => ({ at: i * 3, kind: 'check', seat: seat.index })),
    )
    expect(heard(busy)).toEqual([])
    expect(stirs([], 0, 60)).toEqual([])
    arrange(5)
  })
})

describe('the train on its line', () => {
  it('slows past a halt and never jumps', () => {
    let last = lineAt(0)
    let [slow, fast] = [1, 0]
    for (let t = 0.05; t < 200; t += 0.05) {
      const now = lineAt(t)
      expect(Math.abs(now.pace - last.pace)).toBeLessThan(0.02)
      expect(Math.abs(now.beside - last.beside)).toBeLessThan(0.08)
      slow = Math.min(slow, now.pace)
      fast = Math.max(fast, now.pace)
      last = now
    }
    expect(slow).toBeLessThan(0.6)
    expect(fast).toBeCloseTo(1, 1)
    expect(DEMO_LENGTH).toBeGreaterThan(0)
  })
})

describe('how quiet the carriage goes', () => {
  it('goes quiet for an all-in, eases there and back, and says nothing about what is to come', () => {
    let last = 0
    let most = 0
    for (let t = 0; t < DEMO_LENGTH; t += 0.05) {
      const now = hushAt(DEMO_HAND, t)
      expect(Math.abs(now - last), `at ${t.toFixed(2)}`).toBeLessThan(0.08)
      expect(
        hushAt(
          DEMO_HAND.filter((act) => act.at <= t),
          t,
        ),
      ).toBe(now)
      last = now
      most = Math.max(most, now)
    }
    expect(most).toBe(1)
    const wall = DEMO_HAND.find((act) => act.kind === 'allin')?.at ?? 0
    expect(hushAt(DEMO_HAND, wall + 1.3)).toBe(1)
    expect(hushAt([], 40)).toBe(0)
  })
})

describe('the shuffle', () => {
  const [shuffle] = shufflesIn(DEMO_HAND)
  const edges = (hand: readonly Act[], from: number, to: number) =>
    score(hand).filter((hit) => hit.effect === 'made:edge' && hit.at >= from && hit.at < to)

  it('has a click for every card that falls, closer together as it goes', () => {
    if (shuffle === undefined) throw new Error('nobody shuffled')
    const [from, to] = shuffle.heard.riffle.map((t) => shuffle.at + t) as [number, number]
    const clicks = edges(DEMO_HAND, from, to).map((hit) => hit.at)
    expect(clicks).toHaveLength(PACK)
    expect((clicks[1] ?? 0) - (clicks[0] ?? 0)).toBeGreaterThan(
      (clicks.at(-1) ?? 0) - (clicks.at(-2) ?? 0),
    )
  })

  it('stops where he is broken off', () => {
    if (shuffle === undefined) throw new Error('nobody shuffled')
    const [from, to] = shuffle.heard.riffle.map((t) => shuffle.at + t) as [number, number]
    // The next hand comes sooner than he thought.
    const deal: Act = { at: (from + to) / 2, kind: 'deal' }
    const upTo = DEMO_HAND.filter((act) => act.at < deal.at)
    const until = shufflesIn([...upTo, deal]).find(({ at }) => at === shuffle.at)?.until
    expect(until).toBeCloseTo(deal.at, 5)
    const left = edges([...upTo, deal], from, Number.POSITIVE_INFINITY)
    expect(left.length).toBeGreaterThan(5)
    expect(left.length).toBeLessThan(PACK)
    for (const { at } of left) expect(at).toBeLessThan(deal.at)
  })
})
