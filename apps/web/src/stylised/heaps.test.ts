import { describe, expect, it } from 'vitest'
import { type Disc, discsAt, HEIGHT, RADIUS, settledAt } from './heaps'
import { pilesAt } from './pieces'
import { FELT } from './rig'
import { type Act, arrange, contact, DEMO_HAND, DEMO_LENGTH, DEMO_STACKS } from './stage'

arrange(8)
const worth = (discs: readonly Disc[]) => discs.reduce((sum, disc) => sum + disc.value, 0)
const ALL_IN: readonly Act[] = [
  { at: 0, kind: 'bet', seat: 1, amount: 400 },
  { at: 1, kind: 'bet', seat: 2, amount: 900, big: true },
  { at: 4, kind: 'allin', seat: 3, amount: 5000 },
  { at: 7, kind: 'allin', seat: 1, amount: 5000 },
  { at: 10, kind: 'gather' },
  { at: 13, kind: 'win', seat: 3, big: false, amount: 9000 },
  { at: 17, kind: 'win', seat: 1, big: false },
]
const HANDS = [
  { hand: DEMO_HAND, stacks: DEMO_STACKS, long: DEMO_LENGTH, pot: 0 },
  { hand: ALL_IN, stacks: [5000, 5000, 5000, 5000, 0, 0, 0, 0, 5000], long: 22, pot: 175 },
]

describe('every chip', () => {
  it('is worth exactly what the piles say, at every moment of a hand', () => {
    for (const { hand, stacks, long, pot } of HANDS)
      for (let t = 0; t < long; t += 0.05) {
        const piles = pilesAt(hand, stacks, t, pot)
        expect(worth(discsAt(hand, stacks, t, pot)), `${t}`).toBe(
          piles.reduce((sum, pile) => sum + pile.amount, 0),
        )
      }
  })

  it('never goes into the felt, whichever way up it is', () => {
    let [low, when] = [9, 0]
    for (const { hand, stacks, long, pot } of HANDS)
      for (let t = 0; t < long; t += 0.05)
        for (const disc of discsAt(hand, stacks, t, pot)) {
          const under =
            disc.y -
            RADIUS * Math.abs(Math.sin(disc.tilt)) +
            Math.min(0, HEIGHT * Math.cos(disc.tilt))
          if (under < low) [low, when] = [under, t]
        }
    expect(low, `at ${when}`).toBeGreaterThan(FELT - 0.001)
  })

  it('comes off the front of a stack, and what stays behind it does not move toward the table', () => {
    const act = ALL_IN[1] as Extract<Act, { kind: 'bet' }>
    const { grip } = contact(act)
    const before = discsAt([], [0, 0, 5000, 0, 0, 0, 0, 0, 0], 0)
    const during = discsAt([act], [0, 0, 5000, 0, 0, 0, 0, 0, 0], grip + 0.001)
    // Nothing has jumped: each chip is where one was, or is change put on top of one.
    for (const disc of during)
      expect(Math.min(...before.map((b) => Math.hypot(b.x - disc.x, b.z - disc.z)))).toBeLessThan(
        0.004,
      )
  })

  it('has a place of its own at every moment, whatever is bet and however many are seated', () => {
    const mixes = [
      [5, 5],
      [5, 10, 25],
      [50, 100, 300, 300, 200],
      [35, 35, 35, 35],
      [990, 15, 4999, 5000],
      [5000, 5000, 5000, 5000, 5000],
    ]
    let [worst, when, still] = [9, '', 9]
    for (const others of [5, 8]) {
      arrange(others)
      for (const mix of mixes) {
        const stacks = Array.from({ length: 9 }, (_, i) => (i < others ? 5000 : i === 8 ? 5000 : 0))
        const hand: Act[] = [
          ...mix.map((amount, seat): Act => ({ at: seat * 0.4, kind: 'bet', seat, amount })),
          { at: 5, kind: 'bet', seat: 0, amount: 45 },
          { at: 8, kind: 'gather' },
          { at: 11, kind: 'win', seat: 0, big: false, amount: 5 },
          { at: 14, kind: 'win', seat: 1, big: false },
        ]
        for (let t = 0; t < 18; t += 1 / 24) {
          const discs = discsAt(hand, stacks, t, 15).sort((a, b) => a.x - b.x)
          const quiet = settledAt(hand, t) !== null
          for (let i = 0; i < discs.length; i++)
            for (let j = i + 1; j < discs.length; j++) {
              const [a, b] = [discs[i] as Disc, discs[j] as Disc]
              if (b.x - a.x > HEIGHT) break
              const apart = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
              if (quiet) still = Math.min(still, apart)
              if (apart < worst) [worst, when] = [apart, `${mix} at ${t.toFixed(2)} of ${others}`]
            }
        }
      }
    }
    arrange(8)
    expect(still).toBeGreaterThan(HEIGHT * 0.99)
    // On the move they may pass close by, but never one through the very place of another.
    expect(worst, when).toBeGreaterThan(0.0001)
  }, 60_000)

  it('is in the same place at any two moments that nothing moved between', () => {
    for (const { hand, stacks, long, pot } of HANDS) {
      const seen = new Map<number, string>()
      for (let t = 0; t < long; t += 0.03) {
        const over = settledAt(hand, t)
        if (over === null) continue
        const now = JSON.stringify(discsAt(hand, stacks, t, pot))
        expect(now === (seen.get(over) ?? now), `at ${t.toFixed(2)}`).toBe(true)
        seen.set(over, now)
      }
      expect(seen.size).toBeGreaterThan(3)
    }
  })

  it('does not know what has not happened, and rests exactly as if it had always been there', () => {
    const [first, ...later] = ALL_IN
    const now = contact(first as Act).release - 0.05
    const stacks = HANDS[1]?.stacks ?? []
    expect(discsAt([first as Act], stacks, now)).toEqual(
      discsAt([first as Act, ...later.map((act) => ({ ...act, at: act.at + 5 }))], stacks, now),
    )
    const settled = discsAt(ALL_IN, stacks, 40)
    expect(settled.every((disc) => disc.tilt === 0)).toBe(true)
    expect(discsAt(ALL_IN, stacks, 60)).toEqual(settled)
  })

  it('never jumps: only change is put down where no chip was, and then on top of others', () => {
    const step = 1 / 60
    let [worst, when, tallest] = [0, 0, 0]
    for (const { hand, stacks, long, pot } of HANDS) {
      let last = discsAt(hand, stacks, 0, pot)
      for (let t = step; t < long; t += step) {
        const now = discsAt(hand, stacks, t, pot)
        for (const [i, disc] of now.entries()) {
          const same = last[i]
          if (
            same !== undefined &&
            Math.hypot(same.x - disc.x, same.y - disc.y, same.z - disc.z) < 0.01
          )
            continue
          let [near, above] = [9, 9]
          for (const b of last) {
            const flat = Math.hypot(b.x - disc.x, b.z - disc.z)
            near = Math.min(near, Math.hypot(flat, b.y - disc.y))
            if (flat < 0.004) above = Math.min(above, Math.abs(disc.y - b.y))
          }
          if (above < 9 && near > 0.05) tallest = Math.max(tallest, above)
          else if (near > worst) [worst, when] = [near, t]
        }
        last = now
      }
    }
    // Three metres a second, at sixty frames.
    expect(worst, `at ${when.toFixed(3)}`).toBeLessThan(0.05)
    expect(tallest).toBeLessThan(HEIGHT * 13)
  }, 60_000)
})
