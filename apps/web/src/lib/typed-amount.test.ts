import { describe, expect, it } from 'vitest'
import { typedAmount } from './typed-amount'

describe('an amount typed into the raise ring', () => {
  it('reads chips however they are written', () => {
    for (const text of ['1500', '1,500', ' 1 500 ', '1.5k', '1.5K']) {
      expect(typedAmount(text, null)).toBe(1500)
    }
    expect(typedAmount('0.1m', null)).toBe(100_000)
  })

  it('reads big blinds when amounts are shown in them', () => {
    expect(typedAmount('3', 500)).toBe(1500)
    expect(typedAmount('3.7 BB', 500)).toBe(1850)
    expect(typedAmount('4k', 500)).toBe(4000)
  })

  it('says nothing for what is not a figure', () => {
    for (const text of ['', '-5', 'all', '1.2.3', '0', '3bb', '1e9', '99999999999999999999']) {
      expect(typedAmount(text, null)).toBeNull()
    }
  })
})
