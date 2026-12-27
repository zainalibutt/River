import { describe, expect, it } from 'vitest'
import { EMOTE_LABELS } from '../lib/social'
import { offered, rested } from './emote-fan'
import { ACTS, doingAt, SHOTS, TABLE_EMOTES } from './emotes'

describe('the fan at the table', () => {
  it('offers free or owned cards with favourites first, and all ten in development', () => {
    expect(offered([], [], false)).toEqual(['wave', 'cuffs', 'bow', 'wink', 'coin'])
    expect(offered(['emote-hat'], ['hatTip', 'wave', 'brush', 'wave'], false)).toEqual([
      'hatTip',
      'wave',
      'cuffs',
      'bow',
      'wink',
      'coin',
    ])
    expect(offered([], [], true)).toEqual(TABLE_EMOTES)
    expect(TABLE_EMOTES.every((name) => EMOTE_LABELS[name].length > 0)).toBe(true)
  })
  it('rests three seconds after one, and takes no more than three in twelve', () => {
    expect(rested(15, [])).toBe(true)
    expect(rested(14.9, [12])).toBe(false)
    expect(rested(15, [12])).toBe(true)
    expect(rested(11.9, [0, 4, 8])).toBe(false)
    expect(rested(12, [0, 4, 8])).toBe(true)
  })
  it('holds the interrupted frame and gives the hands back in three tenths', () => {
    for (const name of TABLE_EMOTES) {
      const doing = [{ name, at: 0, seated: true, until: 0.51 }]
      expect(doingAt(doing, 0.66)[0]?.t).toBe(0.51)
      expect(doingAt(doing, 0.66)[0]?.share).toBeCloseTo(0.5)
      expect(doingAt(doing, 0.81)).toEqual([])
    }
  })
  it('fires the right, then the left, then both, and is ready again before each', () => {
    const thumbs = (t: number) =>
      doingAt([{ name: 'fingerGuns', at: 0, seated: true }], t)[0]?.hands.map(({ hold }) =>
        Math.round(hold.thumb),
      )
    const [right, left, pair] = SHOTS
    expect(thumbs(right - 0.07)).toEqual([1, 1])
    expect(thumbs(right)).toEqual([1, 0])
    expect(thumbs(left)).toEqual([0, 1])
    expect(thumbs(pair - 0.07)).toEqual([1, 1])
    expect(thumbs(pair)).toEqual([0, 0])
  })
  it('puts something on the face for every one of them', () => {
    const face = ['smileL', 'smileR', 'browUpL', 'browUpR', 'frown', 'lid', 'squint'] as const
    for (const name of TABLE_EMOTES)
      expect(
        ACTS[name].body.some(([, keys]) => face.some((part) => (keys[part] ?? 0) > 0.05)),
        name,
      ).toBe(true)
  })
})
