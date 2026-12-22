import { describe, expect, it } from 'vitest'
import { haltAt, moonAt, POSTS, passingAt, travelled } from './outside'

describe('the line outside', () => {
  it('never stops, runs backwards or jumps, however the clock is moved', () => {
    for (let t = -200; t < 400; t += 0.05) {
      const pace = (travelled(t + 0.05) - travelled(t)) / 0.05
      expect(pace, `at ${t.toFixed(2)}`).toBeGreaterThan(0.4)
      expect(pace, `at ${t.toFixed(2)}`).toBeLessThan(1.0001)
    }
  })

  it('brings every lamp in and out gently, and leaves the country dark between halts', () => {
    let last = passingAt(0).bright
    let lit = 0
    for (let t = 1 / 60; t < 168; t += 1 / 60) {
      const { bright, x } = passingAt(t)
      expect(bright).toBeGreaterThanOrEqual(0)
      expect(bright).toBeLessThanOrEqual(1)
      // No frame differs from the one before by enough to be a flash.
      expect(Math.abs(bright - last), `at ${t.toFixed(2)}`).toBeLessThan(0.04)
      if (bright > 0) {
        lit++
        expect(Math.abs(x)).toBeLessThan(POSTS.apart / 2)
      }
      last = bright
    }
    // A light part of the time, not most of it.
    expect(lit / (168 * 60)).toBeLessThan(0.2)
    expect(lit).toBeGreaterThan(0)
  })

  it('takes turns between a station and a road, and says the same thing twice', () => {
    expect(haltAt(30)).toEqual({ past: 0, station: true })
    expect(haltAt(114).station).toBe(false)
    expect(haltAt(114).past).toBeCloseTo(0, 6)
    expect(haltAt(77.7)).toEqual(haltAt(77.7))
    for (let t = 0; t < 300; t += 0.5) {
      expect(moonAt(t)).toBeGreaterThan(0.2)
      expect(moonAt(t)).toBeLessThanOrEqual(1)
    }
  })
})
