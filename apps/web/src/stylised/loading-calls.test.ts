import { describe, expect, it } from 'vitest'
import { ARRIVAL } from './arrival'
import { calls, FILM } from './loading'

describe('the table calling the viewer away from the way in', () => {
  it('knows how long the film is', () => expect(FILM).toBe(ARRIVAL * 1000))
  it('never calls when it is not their turn', () => expect(calls(false, null, 0, 5000)).toBe(false))
  it('always calls where somebody else would wait, or where nothing is being shown', () => {
    expect(calls(true, null, 0, 100)).toBe(true)
    expect(calls(true, 15_000, 0, null)).toBe(true)
  })
  it('lets a film finish that leaves them time to think, and no other', () => {
    expect(calls(true, 15_000, 0, 6000)).toBe(false)
    expect(calls(true, 15_000, 0, 9500)).toBe(true)
  })
})
