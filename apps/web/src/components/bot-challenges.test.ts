import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BotChallenges } from './bot-challenges'

describe('heads-up menu challenges', () => {
  it('hides Midas when unavailable, always offers Nyx, and calls nobody else the champion', () => {
    const markup = renderToStaticMarkup(
      createElement(BotChallenges, {
        midasAvailable: false,
        midasSeatsFree: 0,
        onSelect: () => {},
      }),
    )
    expect(markup).toContain('aria-label="Nyx 1v1"')
    expect(markup).not.toContain('Champion')
    expect(markup).not.toContain('Midas')
    expect(markup).not.toContain('Nell')
  })

  it('offers Midas first, as the champion, when the server enables it', () => {
    const markup = renderToStaticMarkup(
      createElement(BotChallenges, { midasAvailable: true, midasSeatsFree: 1, onSelect: () => {} }),
    )
    expect(markup).toContain('aria-label="Champion, Midas 1v1"')
    expect(markup).toContain('aria-label="Nyx 1v1"')
    expect(markup.indexOf('Midas')).toBeLessThan(markup.indexOf('Nyx'))
    expect(markup).not.toContain('disabled')
    expect(markup).not.toContain('Midas is busy')
    expect(markup).toContain('Champion · 1v1')
  })

  it('keeps Midas visible but disabled with a clear busy reason when capacity is full', () => {
    const markup = renderToStaticMarkup(
      createElement(BotChallenges, { midasAvailable: true, midasSeatsFree: 0, onSelect: () => {} }),
    )
    expect(markup).toContain('aria-label="Champion, Midas 1v1" disabled=""')
    expect(markup).toContain('Midas is busy, try again shortly')
    expect(markup.split('</button>')[1]).not.toContain('disabled')
  })
})
