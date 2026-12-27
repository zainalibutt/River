import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { journey } from './loading'
import { Controls, PIECES } from './loading-controls'

const drawn = (upTo: number) =>
  renderToStaticMarkup(createElement(Fragment, null, PIECES.slice(0, upTo)))
const count = (html: string, what: string) => html.split(what).length - 1

describe('the controls painted before they are wanted', () => {
  it('begin with one, and not with all of them', () => {
    const first = renderToStaticMarkup(createElement(Controls, { held: false }))
    expect(first).toContain(drawn(1))
    expect(first).not.toContain('action-menu')
  })

  it('come to one of everything the table puts over the room', () => {
    const all = drawn(PIECES.length)
    for (const [what, many] of [
      ['class="hero-cards"', 2],
      ['class="cluster-board"', 1],
      ['shown-hand', 1],
      ['class="seat-dealer"', 1],
      ['class="action-menu', 3],
      ['class="action-coach"', 2],
    ] as const)
      expect(count(all, what), what).toBe(many)
    for (const word of ['CHECK', 'CALL', 'RAISE', 'ALL IN', 'FOLD']) expect(all).toContain(word)
  })

  it('are waited for only where somebody is painting them', () => {
    expect(journey.painted).toBe(true)
  })
})
