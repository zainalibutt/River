import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fixing } from './character'
import { chair, cuesFor, shotAt, shownAt } from './director'
import { type Act, arrange, HERO, SEATS } from './stage'

const STEP = 1 / 60
const far = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(...a.map((value, i) => value - (b[i] ?? 0)))

/** Two all in on the turn, everybody else out, and as much of the rest as has happened by `now`. */
const hand = (a: number, b: number, now = Infinity): Act[] =>
  (
    [
      { at: 1, kind: 'bet', seat: a, amount: 100 },
      { at: 2, kind: 'bet', seat: b, amount: 100 },
      { at: 3, kind: 'fold', seat: HERO },
      { at: 5, kind: 'board', from: 0, count: 3 },
      { at: 9, kind: 'board', from: 3, count: 1 },
      { at: 13, kind: 'allin', seat: a, amount: 5000 },
      { at: 20, kind: 'allin', seat: b, amount: 5000 },
      { at: 25, kind: 'reveal', seat: a },
      { at: 25.6, kind: 'reveal', seat: b },
      { at: 31, kind: 'board', from: 4, count: 1 },
      { at: 35, kind: 'win', seat: a, amount: 10_000, big: true },
    ] as Act[]
  ).filter((act) => act.at <= now)

describe('the last two in, with everything', () => {
  beforeEach(() => {
    arrange(5)
  })
  afterEach(() => {
    arrange(5)
  })

  it.each([5, 8])('is filmed without a cut or a jolt, whichever two of %i they are', (n) => {
    arrange(n)
    for (const a of SEATS)
      for (const b of SEATS) {
        if (a === b) continue
        const cues = cuesFor(hand(a.index, b.index))
        let was = shotAt(cues, 10, false)
        for (let t = 10 + STEP; t < 44; t += STEP) {
          const now = shotAt(cues, t, false)
          expect(
            far(now.at, was.at) / STEP,
            `${a.index}, ${b.index} at ${t.toFixed(2)}`,
          ).toBeLessThan(5)
          was = now
        }
      }
  })

  it('is never surprised: being told what has happened moves nothing at that moment', () => {
    for (const [a, b] of [
      [2, 3],
      [0, 4],
      [1, 3],
    ] as const)
      for (const { at } of hand(a, b)) {
        const before = shotAt(cuesFor(hand(a, b, at - 1e-3)), at, false)
        const after = shotAt(cuesFor(hand(a, b, at)), at, false)
        expect(far(before.at, after.at), `${a}, ${b} told at ${at}`).toBeLessThan(0.02)
        expect(far(before.aim, after.aim), `${a}, ${b} told at ${at}`).toBeLessThan(0.02)
        expect(Math.abs(before.blur - after.blur)).toBeLessThan(0.02)
      }
  })

  it('is down by the felt as the last card turns over', () => {
    const cues = cuesFor(hand(2, 3))
    expect(shotAt(cues, 32.6, false).at[1]).toBeLessThan(1.15)
    expect(shotAt(cues, 33, false).at[1]).toBeLessThan(1.15)
  })

  it('leaves the viewer in their chair if one of the two is them', () => {
    const own: Act[] = hand(2, 3).map((act) =>
      'seat' in act && act.seat === 3 ? ({ ...act, seat: HERO } as Act) : act,
    )
    const held = cuesFor(own.filter((act) => act.kind !== 'fold')).filter((cue) => cue.rack)
    expect(held).toEqual([])
  })

  it('goes in on each hand as it is turned over, and on the one that won', () => {
    const cues = cuesFor(hand(2, 3))
    const near = (t: number, seat: number) => far(shotAt(cues, t, false).aim, shownAt(seat))
    expect(near(27.8, 3)).toBeLessThan(0.15)
    expect(near(36.7, 2)).toBeLessThan(0.1)
  })

  it('stays with the cards when the viewer gets up after they are shown', () => {
    const own: Act[] = [
      { at: 8, kind: 'allin', seat: 3, amount: 1000 },
      { at: 11, kind: 'turn', seat: HERO },
      { at: 13, kind: 'allin', seat: HERO, amount: 1000 },
      { at: 13.4, kind: 'reveal', seat: HERO },
      { at: 13.9, kind: 'reveal', seat: 3 },
    ]
    const aim = shotAt(cuesFor(own), 15.7, false).aim
    expect(far(aim, shownAt(3))).toBeLessThan(0.15)
    expect(far(shotAt(cuesFor(own), 19, false).at, chair().at)).toBeGreaterThan(0.6)
  })

  it('keeps closing on whoever has won, and goes home after', () => {
    const cues = cuesFor(hand(2, 3))
    const gap = (t: number) => {
      const { at, aim } = shotAt(cues, t, false)
      return far(at, aim)
    }
    // The hand that won has been looked at first.
    expect(gap(40.4)).toBeLessThan(gap(38.6))
    expect(far(shotAt(cues, 44.6, false).at, chair().at)).toBeLessThan(0.02)
  })
})

describe('eyes at rest', () => {
  it('settle now and then by a hair, and are still in between', () => {
    let moving = 0
    let was = fixing(7, 0)
    for (let t = STEP; t < 60; t += STEP) {
      const now = fixing(7, t)
      expect(Math.hypot(...now)).toBeLessThan(1.5)
      if (far(now, was) > 1e-6) moving++
      was = now
    }
    expect(moving).toBeGreaterThan(30)
    expect(moving * STEP).toBeLessThan(60 * 0.1)
  })
})
