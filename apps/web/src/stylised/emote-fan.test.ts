import { describe, expect, it } from 'vitest'
import { EMOTE_LABELS } from '../lib/social'
import { offered, waitingFor } from './emote-fan'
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
  it('waits for permission and observes both limits without replaying an expired request', () => {
    const request = { name: 'wave', at: 14 } as const
    expect(waitingFor(request, 15, [], false)).toBe('wait')
    expect(waitingFor(request, 15, [12], true)).toBe('wait')
    expect(waitingFor(request, 16, [12], true)).toBe('send')
    expect(waitingFor(request, 19, [0, 6, 12], true)).toBe('wait')
    expect(waitingFor(request, 20, [0, 6, 12], true)).toBe('send')
    expect(waitingFor(request, 22, [], true)).toBe('drop')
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
