import { describe, expect, it } from 'vitest'
import type { Act } from './stage'
import { warmthOf } from './turn-light'

const hand: Act[] = [
  { at: 1, kind: 'deal', places: [0, 1, 2] },
  { at: 5, kind: 'turn', seat: 1 },
  { at: 6, kind: 'mood', seat: 1, gesture: 'peek' },
  { at: 7, kind: 'fold', seat: 1 },
  { at: 8, kind: 'turn', seat: 2 },
]

describe('the light on whoever is to act', () => {
  const warm = warmthOf(hand, [0, 1, 2])
  it('comes up on one person at a time, and stays on while they think', () => {
    expect(warm(1, 4.9)).toBe(1)
    expect(warm(1, 5.5)).toBeCloseTo(2.1)
    expect(warm(1, 6.9)).toBeCloseTo(2.1)
    expect(warm(1, 7.5)).toBeLessThanOrEqual(1)
    expect(warm(2, 7.9)).toBe(1)
    expect(warm(2, 9)).toBeCloseTo(2.1)
    expect(warm(0, 9)).toBe(1)
  })
  it('leaves whoever folded, and chairs with nobody in them, in the dark', () => {
    expect(warm(1, 9)).toBeCloseTo(0.62)
    expect(warm(5, 9)).toBe(0.4)
  })
})
