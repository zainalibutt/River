import { LOOK_COLOURS, OWN_LOOKS } from '@river/engine'
import { describe, expect, it } from 'vitest'
import { inPlaces } from './looks-seen'
import { HERO } from './stage'
import { ACCENTS, HAIRS, JACKETS, SKINS } from './wardrobe'

describe('what the others have on', () => {
  it('goes to the chair each of them is in, and never to the viewer’s', () => {
    const looks = new Map([
      ['me', OWN_LOOKS.avery],
      ['you', OWN_LOOKS.quinn],
      ['gone', OWN_LOOKS.quinn],
    ])
    const seen = inPlaces(looks, ['seat-0', 'me', 'bot-1', 'you'], 1)
    expect([...seen]).toEqual([[1, OWN_LOOKS.quinn]])
    expect(seen.has(HERO)).toBe(false)
  })
  it('counts as many colours as there are', () => {
    expect({ jacket: JACKETS.length, accent: ACCENTS.length, hair: HAIRS.length, skin: SKINS.length }).toEqual(LOOK_COLOURS) // biome-ignore format: one line
  })
})
