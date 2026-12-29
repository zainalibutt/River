import { describe, expect, it } from 'vitest'
import { hasContactDetails } from './contact-details.js'

describe('contact details in chat', () => {
  it.each([
    'see https://example.test/a',
    'join discord.gg/abc',
    'www.example.test',
    'Example.co.uk is better',
    'write to ann@example.test',
    '07700 900123',
    'text +44 7700 900-123',
  ])('finds them in %s', (text) => expect(hasContactDetails(text)).toBe(true))

  it.each([
    'Nice hand',
    'I had 1,000,000,000 chips',
    '10000000000 to call?',
    'raise to 100.000.000',
    'ok.so I folded',
    'me @ the river',
    '0.5 pot, 0.75 pot, 100% pot',
    'well...that was close',
  ])('leaves %s alone', (text) => expect(hasContactDetails(text)).toBe(false))
})
