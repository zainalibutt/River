import { describe, expect, it } from 'vitest'
import { FLIGHT, pitchedAt, servedAt } from './dealing'
import { mayPerform, shutsAfter } from './manners-gate'
import { type Act, contact, DEMO_HAND, HERO } from './stage'

const may = (acts: readonly Act[], now: number, seat = HERO) => mayPerform(acts, seat, now)

describe('when anybody may play about', () => {
  it('is open while nothing is asked of them', () => {
    expect(may([], 3)).toBe(true)
    expect(may([{ at: 1, kind: 'turn', seat: 2 }], 3)).toBe(true)
  })

  it('shuts the instant their turn comes and stays shut until they act', () => {
    const turn: Act = { at: 5, kind: 'turn', seat: HERO }
    expect(may([turn], 4.999)).toBe(true)
    expect(may([turn], 5)).toBe(false)
    expect(may([turn], 5000)).toBe(false)
    const check: Act = { at: 9, kind: 'check', seat: HERO }
    expect(may([turn, check], 9.1)).toBe(false)
    expect(may([turn, check], contact(check).release + 0.71)).toBe(true)
    // Somebody else's turn is nothing to do with them.
    expect(may([turn], 6, 2)).toBe(true)
  })

  it('shuts from their cards arriving until they have been looked at, or two seconds', () => {
    const deal: Act = { at: 1, kind: 'deal' }
    const [first, served] = [1 + pitchedAt(HERO, 0) + FLIGHT, servedAt(1, HERO)]
    expect(may([deal], first - 0.01)).toBe(true)
    expect(may([deal], first + 0.01)).toBe(false)
    expect(may([deal], served + 1.99)).toBe(false)
    expect(may([deal], served + 2.01)).toBe(true)
    const look: Act = { at: served + 0.2, kind: 'look', seat: HERO, until: served + 0.9 }
    expect(may([deal, look], served + 0.8)).toBe(false)
    expect(may([deal, look], served + 1)).toBe(true)
    // Nobody waits for somebody who was not dealt in.
    expect(may([{ ...deal, places: [0, 1] }], served)).toBe(true)
  })

  it('shuts while their cards are held up, however long that is', () => {
    const look: Act = { at: 20, kind: 'look', seat: HERO, until: Number.POSITIVE_INFINITY }
    expect(may([look], 400)).toBe(false)
    expect(may([look], 400, 3)).toBe(true)
  })

  it('shuts for whoever is all in, and nobody else, until the pot has been pushed', () => {
    const all: Act = { at: 10, kind: 'allin', seat: 3, amount: 100 }
    expect(may([all], 60, 3)).toBe(false)
    for (const seat of [0, HERO]) expect(may([all], 60, seat)).toBe(true)
    const win: Act = { at: 30, kind: 'win', seat: 3, big: true }
    const over = contact(win).release + 0.8
    expect(may([all, win], over - 0.01, 3)).toBe(false)
    expect(may([all, win], over + 0.01, 3)).toBe(true)
    expect(may([all, { at: 40, kind: 'deal', places: [0] }], 40.1, 3)).toBe(true)
  })

  it('shuts for whoever is showing their cards', () => {
    const acts: Act[] = [{ at: 10, kind: 'reveal', seat: 3 }, { at: 14, kind: 'win', seat: 3, big: false }] // biome-ignore format: a hand
    expect(may(acts, 12, 3)).toBe(false)
    expect(may(acts, 9.9, 3)).toBe(true)
    expect(may(acts, 12)).toBe(true)
  })

  it('says when something begun now would have to stop, and never before it is known', () => {
    const turn: Act = { at: 5, kind: 'turn', seat: HERO }
    expect(shutsAfter([], HERO, 4)).toBe(Number.POSITIVE_INFINITY)
    expect(shutsAfter([turn], HERO, 4)).toBe(5)
    expect(shutsAfter([turn], HERO, 6)).toBe(6)
    // Whatever is still to come changes nothing about now.
    for (let t = 0; t < 80; t += 0.05) {
      const known = DEMO_HAND.filter((act) => act.at <= t)
      if (may(DEMO_HAND, t)) expect(may(known, t)).toBe(true)
    }
  })
})
