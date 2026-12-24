import { describe, expect, it } from 'vitest'
import { CHEAT, GAME, gameAt } from './patience'

describe('the two in the corner', () => {
  it('keeps every game within its own time, and is the same game whenever it is asked for', () => {
    for (const game of [0, 1, 7]) {
      const { his, hers } = gameAt(game)
      for (const { at } of [...his.beats, ...hers.beats, ...his.looks, ...hers.looks]) {
        expect(at).toBeGreaterThanOrEqual(game * GAME)
        expect(at).toBeLessThan((game + 1) * GAME)
      }
      expect(gameAt(game)).toEqual({ his, hers })
    }
  })

  it('has each thing he does over before the next begins', () => {
    const { his } = gameAt(3)
    for (const [i, beat] of his.beats.entries()) {
      const next = his.beats[i + 1]
      if (next) expect(beat.at + (beat.keys?.at(-1)?.[0] ?? 0)).toBeLessThanOrEqual(next.at)
    }
  })

  it('has her rap the table with her eyes on the book, and look only when he has put it back', () => {
    const { hers } = gameAt(0)
    const eyes = (t: number) => hers.looks.findLast((look) => look.at <= t)?.yaw
    expect(eyes(CHEAT.raps)).toBe(0)
    expect(eyes(CHEAT.back)).toBe(0)
    expect(eyes(CHEAT.back + 2)).toBeGreaterThan(0)
  })
})
