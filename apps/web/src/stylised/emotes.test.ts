import { describe, expect, it } from 'vitest'
import { ACTS, actOf, begin, type Doing, doingAt, EMOTES, LEAVES, minds, NOTICES, type Notice, roundAt, through } from './emotes' // biome-ignore format: one line

const ALL = [...EMOTES, ...(Object.keys(NOTICES) as Notice[])]
const TICK = 1 / 120
// About where a hand is with nothing to do, on a hip or by a thigh, and how high a head is over a chest.
const REST = { l: [0.1, -0.24, 0.16], r: [-0.27, -0.42, 0.04] } as const
const HEAD = 0.3
function wrist(doing: readonly Doing[], now: number, side: 'l' | 'r'): number[] {
  const at: number[] = [...REST[side]]
  for (const { hands } of doingAt(doing, now))
    for (const hand of hands)
      if (hand.side === side)
        hand.hold.at.forEach((v, i) => {
          const to = v + (i === 1 && hand.from === 'head' ? HEAD : 0)
          at[i] = (at[i] ?? 0) + (to - (at[i] ?? 0)) * hand.w
        })
  return at
}
const fastest = (doing: readonly Doing[], from: number, to: number) => {
  let most = 0
  for (const side of ['l', 'r'] as const)
    for (let t = from; t < to; t += TICK) {
      const [a, b] = [wrist(doing, t, side), wrist(doing, t + TICK, side)]
      most = Math.max(most, Math.hypot(...a.map((v, i) => v - (b[i] ?? 0))))
    }
  return most
}

describe('what is done in front of the glass', () => {
  it('begins and ends with nothing out of place', () => {
    for (const name of ALL) {
      const { length, body } = actOf(name)
      expect(body[0]).toEqual([0, {}])
      expect(body.at(-1)).toEqual([length, {}])
      expect(doingAt([{ name, at: 5 }], 4.99)).toEqual([])
      expect(doingAt([{ name, at: 5 }], 5.001 + length)).toEqual([])
    }
  })
  it('never moves a hand three centimetres in a hundred-and-twentieth of a second', () => {
    for (const name of ALL)
      expect(fastest([{ name, at: 0 }], 0, actOf(name).length), name).toBeLessThan(0.03)
  })
  it('nor when it is broken off for another at any moment', () => {
    for (const name of EMOTES)
      for (let at = 0.2; at < ACTS[name].length; at += 0.45) {
        const doing = begin([{ name, at: 0 }], 'cuffs', at)
        expect(fastest(doing, at - TICK, at + LEAVES + 0.4), `${name} ${at}`).toBeLessThan(0.03)
      }
  })
  it('turns once round, and faces where it faced', () => {
    const facing = (t: number) => roundAt(doingAt([{ name: 'turn', at: 0 }], t))
    expect(facing(0)).toBe(0)
    expect(Math.abs(facing(ACTS.turn.length - 0.01))).toBeCloseTo(Math.PI * 2, 5)
  })
  it('does not let a small thing break into a set piece', () => {
    expect(minds([{ name: 'bow', at: 0 }], 'hat', 1)).toBe(false)
    expect(minds([{ name: 'bow', at: 0 }], 'hat', 9)).toBe(true)
    expect(minds([{ name: 'hat', at: 0 }], 'hat', 0.2)).toBe(false)
    expect(minds([{ name: 'hat', at: 0 }], 'jacket', 0.2)).toBe(true)
  })
  it('goes through its keys without going past them', () => {
    const keys = [[0, 0], [1, 1], [2, 1], [3, 0]] as const // biome-ignore format: a line
    for (let t = -1; t < 4; t += 0.01) {
      expect(through(keys, t)).toBeGreaterThanOrEqual(0)
      expect(through(keys, t)).toBeLessThanOrEqual(1)
    }
    expect(through(keys, 1.5)).toBe(1)
  })
})
