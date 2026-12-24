import { mulberry32 } from '@river/engine'
import { describe, expect, it } from 'vitest'
import { chairsFilled, type Visit, visitFor, whoLeaves, whoShows } from './bot-traffic.js'

describe('coming and going', () => {
  it('changes the company over an evening, and never the champion', () => {
    const rng = mulberry32(7)
    const visits = new Map<string, Visit>()
    for (const id of ['nell', 'a', 'b', 'c', 'd', 'e']) visits.set(id, visitFor(rng, true))
    let [came, left, plungers] = [0, 0, 0]
    for (let hand = 0; hand < 200; hand++) {
      const gone = whoLeaves(visits, 'nell', new Set(), rng)
      if (gone !== null) {
        expect(gone).not.toBe('nell')
        visits.delete(gone)
        left += 1
      }
      const filled = chairsFilled(6, visits.size, rng)
      while (visits.size < filled) {
        const visit = visitFor(rng, false)
        if (visit.plunger) plungers += 1
        visits.set(`new-${came++}`, visit)
      }
      expect(visits.has('nell')).toBe(true)
      expect(visits.size).toBeGreaterThanOrEqual(4)
      expect(visits.size).toBeLessThanOrEqual(6)
    }
    expect(left).toBeGreaterThan(20)
    expect(left).toBeLessThan(120)
    expect(plungers).toBeGreaterThan(0)
  })

  it('leaves somebody to play against', () => {
    const over = { hands: 9, stays: 1, plunger: false }
    const visits = new Map([['nell', { ...over }], ['a', { ...over }]]) // biome-ignore format: a table
    expect(whoLeaves(visits, 'nell', new Set(['a']), () => 0)).toBeNull()
  })
})

describe('showing a hand nobody had to see', () => {
  const bot = (playerId: string) => playerId.startsWith('bot')
  const won = [{ kind: 'uncontested' as const, playerId: 'bot-a', amount: 10 }]
  it('is only for the house, now and then, by how the hand ended', () => {
    expect(whoShows(won, bot, () => 0.9)).toBeNull()
    expect(whoShows(won, bot, () => 0.1)).toEqual({ playerId: 'bot-a', which: 'both' })
    expect(whoShows([{ ...won[0], playerId: 'zed' } as (typeof won)[0]], bot, () => 0)).toBeNull()
    const told = { kind: 'showdown' as const, awards: [] }
    expect(whoShows([told], bot, () => 0)).toBeNull()
    expect(whoShows([{ ...told, mucked: ['bot-b'] }], bot, () => 0)?.playerId).toBe('bot-b')
  })
})
