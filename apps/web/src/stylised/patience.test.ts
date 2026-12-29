import { describe, expect, it } from 'vitest'
import { GESTURES } from './motion'
import { CHEAT, EVENING, GAME, gameAt, lowered } from './patience'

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
    for (const { his } of [gameAt(2), gameAt(3)])
      for (const [i, beat] of his.beats.entries()) {
        const next = his.beats[i + 1]
        const long = (beat.keys ?? GESTURES[beat.gesture]).at(-1)?.[0] ?? 0
        if (next) expect(beat.at + long).toBeLessThanOrEqual(next.at + 1e-9)
      }
  })

  it('has her rap the table with her eyes on the book, and look only when he has put it back', () => {
    const { hers } = gameAt(0)
    const eyes = (t: number) => hers.looks.findLast((look) => look.at <= t)?.yaw
    expect(eyes(CHEAT.raps)).toBe(0)
    expect(eyes(CHEAT.back)).toBe(0)
    expect(eyes(CHEAT.back + 2)).toBeGreaterThan(0)
  })

  it('spends every other game over a story and a glass, with the book down', () => {
    expect(gameAt(1).his.beats).not.toHaveLength(gameAt(0).his.beats.length)
    expect(gameAt(3).hers.beats).toHaveLength(gameAt(1).hers.beats.length)
    expect(lowered(GAME / 2)).toBe(0)
    expect(lowered(GAME + EVENING.toast)).toBe(1)
    // It is up again before the cards are, and never jumps.
    expect(lowered(2 * GAME - 0.01)).toBe(0)
    for (let t = 0; t < 3 * GAME; t += 1 / 30)
      expect(Math.abs(lowered(t + 1 / 30) - lowered(t))).toBeLessThan(0.05)
  })
})
