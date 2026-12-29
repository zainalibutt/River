import type { ReviewedDecision } from '@river/server'
import { describe, expect, it } from 'vitest'
import { actionWords, comparison, sameKindShare, tookWords } from './hand-review'

const amount = (chips: number) => chips.toLocaleString('en-GB')
const decision: ReviewedDecision = {
  index: 0,
  street: 'river',
  pot: 4_500,
  toCall: 2_000,
  currentBet: 2_000,
  took: { kind: 'call' },
  choices: [
    { action: { kind: 'raiseTo', to: 8_500 }, share: 0.5 },
    { action: { kind: 'allIn' }, share: 0.2 },
    { action: { kind: 'call' }, share: 0.3 },
  ],
  why: null,
}

describe('what the solver would have done', () => {
  it('names a first bet a bet and one over it a raise', () => {
    const raise = { kind: 'raiseTo' as const, to: 8_500 }
    expect(actionWords(raise, decision, amount)).toBe('Raise to 8,500')
    expect(actionWords(raise, { ...decision, currentBet: 0 }, amount)).toBe('Bet 8,500')
    expect(tookWords(decision, amount)).toBe('You called 2,000')
    expect(tookWords({ ...decision, took: { kind: 'allIn' } }, amount, 'Ann')).toBe(
      'Ann went all in',
    )
  })

  it('counts every size of raise as raising', () => {
    expect(sameKindShare({ ...decision, took: { kind: 'raiseTo', to: 4_000 } })).toBeCloseTo(0.7)
    expect(sameKindShare(decision)).toBeCloseTo(0.3)
  })

  it('says how often, and calls nothing a mistake', () => {
    expect(comparison(decision)).toBe('The solver calls here some of the time.')
    expect(comparison({ ...decision, took: { kind: 'allIn' } })).toBe(
      'The solver mostly raises here too.',
    )
    expect(comparison({ ...decision, took: { kind: 'fold' } })).toBe(
      'The solver does not do what you did here.',
    )
  })

  it('says so where there is no answer', () => {
    expect(comparison({ ...decision, choices: null, why: 'many' })).toContain('More than two')
    expect(comparison({ ...decision, choices: null, why: 'unsolved' })).toContain('no answer')
  })
})
