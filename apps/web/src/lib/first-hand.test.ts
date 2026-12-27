import { describe, expect, it } from 'vitest'
import { coachLine } from './first-hand'

describe('coachLine', () => {
  it('says what a check costs, and what a call does', () => {
    expect(coachLine(true, 'Check')).toBe('Nobody has bet, so a check is free.')
    expect(coachLine(false, 'Call 500')).toBe('Call 500 to stay in, or fold.')
  })
})
