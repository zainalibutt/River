import { describe, expect, it } from 'vitest'
import { STYLISED_CAST } from './cast'
import { type Beat, dry, gestureLength, type Pose, poseAt, smoked } from './motion'

const manner = dry(STYLISED_CAST.avery.manner)
const HAND = ['reach', 'hold', 'lift', 'near', 'tip'] as const
const at = (beats: readonly Beat[], t: number): Pose => poseAt(manner, beats, [], t)
const smoke = (called = Number.POSITIVE_INFINITY): Beat => ({
  at: 10,
  gesture: 'draw',
  keys: smoked(called),
})
const length = gestureLength('draw') / manner.tempo

describe('the cigar on the rail', () => {
  it('is taken to the lips, and laid back where it was', () => {
    const beats = [smoke()]
    expect(at(beats, 10 + 2.5 / manner.tempo).near).toBeCloseTo(1)
    for (const channel of HAND) expect(at(beats, 10 + length + 1)[channel]).toBeCloseTo(0)
  })

  it('is put down whenever the table calls, and never jumps', () => {
    for (let called = 0.1; called < 8; called += 0.35) {
      const beats = [smoke(called)]
      // As quick as the ember dulls when it leaves the lips, and nothing quicker.
      let was = at(beats, 10)
      for (let t = 10; t < 10 + length + 2; t += 1 / 60) {
        const now = at(beats, t)
        for (const channel of HAND) expect(Math.abs(now[channel] - was[channel])).toBeLessThan(0.2)
        // Whatever is off its place is in the hand.
        if (now.lift > 0.02) expect(now.hold).toBeGreaterThan(0.98)
        was = now
      }
      const free = 10 + Math.min(length, (called + 1.65) / manner.tempo) + 0.05
      for (const channel of HAND) expect(at(beats, free)[channel]).toBeCloseTo(0)
    }
  })

  it('leaves the chips to the other hand while it is in this one', () => {
    const beats: Beat[] = [smoke(4), { at: 10 + 4.4 / manner.tempo, gesture: 'check' }]
    expect(at(beats, 10 + 4.8 / manner.tempo).left).toBe(1)
    expect(at(beats, 10 + 4.8 / manner.tempo).hold).toBeGreaterThan(0.9)
  })
})
