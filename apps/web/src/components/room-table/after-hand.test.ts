import { describe, expect, it } from 'vitest'
import { stillOffered } from './after-hand'

describe('showing cards after a hand', () => {
  const offer = { handNumber: 7 } as Parameters<typeof stillOffered>[0]
  const view = (phase: string, handNumber: number) =>
    ({ phase, handNumber }) as unknown as Parameters<typeof stillOffered>[1]
  it('is only ever offered between that hand and the next', () => {
    expect(stillOffered(offer, view('between', 7))).toBe(true)
    expect(stillOffered(offer, view('between', 8))).toBe(false)
    expect(stillOffered(offer, view('in-hand', 8))).toBe(false)
    expect(stillOffered(offer, view('in-hand', 7))).toBe(false)
    expect(stillOffered(null, view('between', 7))).toBe(false)
  })
})
