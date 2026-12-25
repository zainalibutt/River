import { describe, expect, it } from 'vitest'
import {
  clearOfHalts,
  deadMans,
  HALF_LONG,
  omenAt,
  printAt,
  TUNNEL,
  tunnelAt,
  tunnelFrom,
  tunnelsBegin,
  visitAt,
} from './tunnel'

const [first = 0, second = 0] = tunnelsBegin(2)

describe('the tunnel', () => {
  it('comes a few minutes in, and again, and is not there between', () => {
    expect(first).toBeGreaterThan(60)
    expect(first).toBeLessThan(240)
    expect(tunnelAt(first - 0.01)).toBeNull()
    expect(tunnelAt(first + TUNNEL + 0.01)).toBeNull()
    expect(tunnelAt(second + 5)?.since).toBeCloseTo(5, 6)
  })

  it('is on open line, clear of every station and row of lamps', () => {
    for (const t of tunnelsBegin(8)) expect(clearOfHalts(t), String(t)).toBe(true)
  })

  it('goes over the carriage from the front, and off it the same way', () => {
    expect(tunnelAt(first + 0.001)?.from).toBeCloseTo(HALF_LONG, 1)
    let [from, to] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY]
    for (let s = 0; s < TUNNEL; s += 0.02) {
      const now = tunnelAt(first + s)
      if (now === null) throw new Error('out of it already')
      expect(now.from).toBeLessThan(from)
      expect(now.to).toBeLessThan(to)
      expect(now.from).toBeLessThan(now.to)
      ;[from, to] = [now.from, now.to]
    }
    expect(from).toBeLessThan(-HALF_LONG)
    expect(to).toBeLessThan(-HALF_LONG + 0.5)
  })

  it('changes nothing in one jump but the light of a lamp', () => {
    let last = tunnelAt(first)
    for (let s = 0.01; s < TUNNEL; s += 0.01) {
      const now = tunnelAt(first + s)
      if (now === null || last === null) throw new Error('out of it already')
      for (const key of ['dark', 'stranger', 'hat'] as const)
        expect(Math.abs(now[key] - last[key]), `${key} at ${s}`).toBeLessThan(0.05)
      last = now
    }
    expect(last?.dark).toBeLessThan(0.01)
    expect(last?.stranger).toBe(0)
  })

  it('shows the living as they come and go, and the stranger only between', () => {
    for (let s = 0; s < TUNNEL; s += 0.02) {
      const now = tunnelAt(first + s)
      if (now && (s < 1.2 || s > TUNNEL - 0.5)) {
        expect(now.living, String(s)).toBeGreaterThan(0.5)
        expect(now.stranger, String(s)).toBe(0)
      }
      if (now && now.hat > 0) expect(now.stranger).toBe(1)
    }
  })

  it('leaves a hand on the glass, which goes', () => {
    expect(printAt(first)).toBe(0)
    expect(printAt(first + TUNNEL)).toBe(1)
    expect(printAt(first + TUNNEL + 13)).toBeGreaterThan(0.2)
    expect(printAt(first + TUNNEL + 27)).toBe(0)
  })

  it('can be had at any time by a bench', () => {
    expect(tunnelAt(20, 18)?.since).toBe(2)
    expect(printAt(18 + TUNNEL, 18)).toBe(1)
  })
})

describe('the stranger', () => {
  it('comes for an ace and an eight, and for nothing else', () => {
    expect(deadMans(['As', '8c'])).toBe(true)
    expect(deadMans(['8h', 'Ad'])).toBe(true)
    for (const hand of [['As', 'Ac'], ['8s', '8c'], ['As', 'Kc'], ['As'], []])
      expect(deadMans(hand)).toBe(false)
  })
  it('never brings a tunnel on top of one of the line’s own', () => {
    for (let at = 0; at < 1500; at += 1) {
      const t = omenAt(at)
      if (t === null) continue
      expect(t).toBeGreaterThan(at)
      for (let s = 0; s < 17; s++) expect(tunnelFrom(t + s)).toBeNull()
    }
  })
  it('is in the dressing room’s glass now and then, and comes and goes without a jump', () => {
    let [last, seen] = [0, 0]
    for (let t = 0; t < 180; t += 1 / 30) {
      const much = visitAt(t)?.stranger ?? 0
      expect(Math.abs(much - last)).toBeLessThan(0.05)
      if (much > 0.9) seen += 1 / 30
      last = much
    }
    expect(seen).toBeGreaterThan(8)
    expect(seen).toBeLessThan(40)
  })
})
