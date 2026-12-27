import { describe, expect, it } from 'vitest'
import { frameOf } from './dealer-hands'
import { EACH, handsAt, PACK, packAt, ROWS, type Stint } from './dealer-work'
import { dealerBeats, shufflesIn, stintsOf } from './dealing'
import { FELT } from './rig'
import { type Act, DEMO_HAND } from './stage'

const TICK = 1 / 120
const now = new Float32Array(PACK * EACH)
const was = new Float32Array(PACK * EACH)
const upTo = (hand: readonly Act[], t: number) => hand.filter((act) => act.at <= t)
const win = DEMO_HAND.findLast((act) => act.kind === 'win') as Act
/** What it is, whatever pace it is done at. */
const kind = ({ work }: Stint) => (work === null ? 0 : work.length > 5.5 ? 'shuffle' : work.length)

/** The furthest a wrist and the bottom card go in a hundred-and-twentieth of a second. */
function fastest(told: (t: number) => readonly Act[], from: number, to: number) {
  let [hand, card] = [0, 0]
  let last: (readonly number[])[] | null = null
  for (let t = from; t < to; t += TICK) {
    const stints = stintsOf(told(t))
    const { r, l } = handsAt(stints, t)
    const wrists = [frameOf('r', r).p, frameOf('l', l).p]
    const has = packAt(stints, t, now)
    if (last !== null) {
      wrists.forEach((p, i) => {
        hand = Math.max(hand, Math.hypot(...p.map((v, k) => v - (last?.[i]?.[k] ?? 0))))
      })
      const mid = Math.floor(ROWS / 2) * 3
      card = Math.max(card, Math.hypot(...[0, 1, 2].map((k) => (now[mid + k] ?? 0) - (was[mid + k] ?? 0)))) // biome-ignore format: one sum
    }
    for (let i = 0; i < has; i++)
      expect(now[i * EACH + 1], `${t.toFixed(2)}`).toBeGreaterThan(FELT - 0.001)
    was.set(now)
    last = wrists
  }
  return { hand, card }
}

describe('the conductor with nobody to deal to', () => {
  it('shuffles, squares and cuts, and never does one of them twice running', () => {
    for (const hand of [[], upTo(DEMO_HAND, win.at)]) {
      const stints = stintsOf(hand).filter(({ at }) => at > (hand.length > 0 ? win.at : 0))
      expect(stints.length).toBeGreaterThan(60)
      stints.forEach((stint, i) => {
        const next = stints[i + 1]
        if (next === undefined) return
        expect(kind(next), `at ${stint.at}`).not.toBe(kind(stint))
        // One is over before the other is begun, once the cards are in; and he is not idle long.
        const gap = next.at - stint.at - (stint.work?.length ?? 0)
        if (i > 2) expect(gap).toBeGreaterThan(0.1)
        if (i > 3) expect(gap).toBeLessThan(2.8)
      })
      expect(new Set(stints.map(kind)).size).toBeGreaterThanOrEqual(3)
      const shuffles = stints.filter((stint) => kind(stint) === 'shuffle').map(({ at }) => at)
      expect(shufflesIn(hand).map(({ at }) => at)).toEqual(expect.arrayContaining(shuffles))
    }
  })

  it('has the same to do whenever it is asked, and does not know that a hand is coming', () => {
    const deal: Act = { at: 41, kind: 'deal' }
    const seen = (hand: readonly Act[]) =>
      stintsOf(hand)
        .filter(({ at }) => at > 34 && at < 41)
        .map((stint) => [stint.at, kind(stint)])
    expect(seen([deal])).toEqual(seen([]))
    expect(seen([]).length).toBeGreaterThan(0)
  })

  it('goes no faster than a hand goes, at it or stopped by a hand to deal', () => {
    expect(fastest(() => [], 0, 60).hand).toBeLessThan(0.03)
    // Broken off at every stage of each of them.
    for (let at = 3; at < 34; at += 1.37) {
      const { hand, card } = fastest(
        (t) => (t < at ? [] : [{ at, kind: 'deal' }]),
        at - 0.1,
        at + 1,
      )
      expect(hand, `dealt at ${at}`).toBeLessThan(0.03)
      expect(card, `dealt at ${at}`).toBeLessThan(0.035)
    }
    const after = upTo(DEMO_HAND, win.at)
    for (let at = win.at + 9; at < win.at + 32; at += 1.9) {
      const deal: Act = { at, kind: 'deal' }
      const { hand } = fastest((t) => (t < at ? after : [...after, deal]), at - 0.1, at + 1)
      expect(hand, `dealt at ${at}`).toBeLessThan(0.03)
    }
  }, 60_000)
})

it('has the whole of a long wait ready at once, so that nobody sees it being worked out', () => {
  const acts: Act[] = [
    { at: 10, kind: 'allin', seat: 2, amount: 5000 },
    { at: 20, kind: 'win', seat: 2, amount: 9000, big: true },
  ]
  dealerBeats(acts)
  const keys = new Set(dealerBeats(acts).map((beat) => beat.keys))
  // A quarter of an hour of it is some two hundred things done, and only a handful different.
  expect(dealerBeats(acts).length).toBeGreaterThan(80)
  expect(keys.size).toBeLessThan(16)
})
