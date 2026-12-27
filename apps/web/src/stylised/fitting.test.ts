import { afterEach, describe, expect, it, vi } from 'vitest'
import { held, nearestTo, resting, run, type Slide, thrown, which } from './fitting-slide'
import { ACCENTS, HAIRS, JACKETS, OWN, readLook, SKINS } from './wardrobe'

const rail = { places: 6, round: false }
const wheel = { places: 10, round: true }
const settle = (slide: Slide, dt: number) => {
  let [now, seconds] = [slide, 0]
  let far = now.at
  while (!resting(now) && seconds < 5) {
    now = run(now, dt)
    far = Math.max(far, now.at)
    seconds += dt
  }
  return { now, seconds, far }
}

describe('a thing that is pushed along', () => {
  it('comes to rest exactly in a place, soon, and hardly past it, however slow the frames are', () => {
    for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
      const { now, seconds, far } = settle({ at: 0, speed: 0, to: 1 }, dt)
      expect(now.at).toBe(1)
      expect(seconds).toBeLessThan(1)
      expect(far).toBeLessThan(1.05)
    }
  })
  it('gives a little past an end and no more', () => {
    expect(held(2.4, rail)).toBe(2.4)
    expect(held(-1, rail)).toBeLessThan(0)
    expect(held(-50, rail)).toBeGreaterThan(-0.6)
    expect(held(50, rail)).toBeLessThan(5.6)
  })
  it('runs on further the harder it is thrown, and stops at the ends', () => {
    expect(thrown(2, 0, rail)).toBe(2)
    expect(thrown(2, 6, rail)).toBe(3)
    expect(thrown(2, 90, rail)).toBe(5)
    expect(thrown(2, -90, rail)).toBe(0)
  })
  it('goes round a wheel the short way', () => {
    expect(nearestTo(0, 9, wheel)).toBe(-1)
    expect(which(-1, wheel)).toBe(9)
    expect(nearestTo(23.2, 4, wheel)).toBe(24)
  })
})

describe('a look that was saved before', () => {
  it('keeps everything it said, and wears nothing new', () => {
    const old = { build: 'avery', cut: 'curls', outfit: 'roll', eyes: 'round', beard: 'goatee', pin: 'flower', ears: 'none', jacket: 5, accent: 4, hair: 3, skin: 4 } // biome-ignore format: one look
    expect(readLook(old)).toMatchObject({ ...old, pocket: 'none', hat: 'none', gloves: 'none', weave: 'plain' }) // biome-ignore format: one look
  })
  it('finds its pocket square where squares are kept now', () => {
    expect(readLook({ build: 'avery', pin: 'square' })).toMatchObject({ pin: 'none', pocket: 'square' }) // biome-ignore format: one look
  })
  it('falls back on what the body came in, piece by piece', () => {
    const odd = readLook({ build: 'quinn', hat: 'crown', skin: 99, accent: -1, jacket: 2.5, cut: 'scarf' }) // biome-ignore format: one look
    expect(odd).toEqual({ ...OWN.quinn, cut: 'scarf' })
  })
  it('has a colour for every number it can hold', () => {
    const last = { jacket: JACKETS.length - 1, accent: ACCENTS.length - 1, hair: HAIRS.length - 1, skin: SKINS.length - 1 } // biome-ignore format: one look
    expect(readLook({ build: 'avery', ...last })).toMatchObject(last)
  })
  afterEach(() => vi.unstubAllGlobals())
  it('is read out of the browser as it was left there', async () => {
    const kept = JSON.stringify({ build: 'quinn', cut: 'turban', pin: 'square', accent: 3 })
    vi.stubGlobal('window', { localStorage: { getItem: () => kept, setItem: () => undefined } })
    vi.resetModules()
    const { wardrobe } = await import('./wardrobe')
    expect(wardrobe()).toMatchObject({ build: 'quinn', cut: 'turban', pocket: 'square', accent: 3 })
  })
})
