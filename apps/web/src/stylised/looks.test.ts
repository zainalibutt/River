import { afterEach, describe, expect, it, vi } from 'vitest'
import { HOOKS, hang, inLook, isFree, isIn, kept, LOOKS } from './looks'
import { BUILDS, OWN, readLook } from './wardrobe'

describe('a whole look', () => {
  it('is all of it in everybody’s trunk, and says nothing the wardrobe cannot read', () => {
    for (const look of LOOKS) {
      expect(isFree(look), look.id).toBe(true)
      for (const build of BUILDS) {
        const on = inLook(OWN[build], look)
        expect(on, look.id).toMatchObject(look.wear)
        expect(readLook(on)).toEqual(on)
      }
    }
  })
  it('changes what somebody has on, and never who they are', () => {
    const them = { ...OWN.avery, cut: 'afro', hair: 5, skin: 8, beard: 'full' } as const
    const her = { ...OWN.quinn, cut: 'bun', hair: 3, skin: 4, lips: 'plum' } as const
    for (const look of LOOKS)
      for (const who of [them, her]) {
        const { build, cut, hair, skin, beard, lips } = who
        expect(inLook(who, look)).toMatchObject({ build, cut, hair, skin, beard, lips })
      }
  })
  it('has no beard for the one who has lipstick, whatever was sent', () => {
    expect(readLook({ ...OWN.quinn, beard: 'full' }).beard).toBe('none')
    expect(readLook({ ...OWN.quinn, lips: 'oxblood' }).lips).toBe('oxblood')
  })
  it('knows itself, and is no two of them the same', () => {
    for (const look of LOOKS)
      expect(LOOKS.filter((other) => isIn(inLook(OWN.avery, look), other))).toEqual([look])
  })
  afterEach(() => vi.unstubAllGlobals())
  it('stays on its hook, and an odd thing on another does no harm', () => {
    let held: string | null = null
    vi.stubGlobal('window', { localStorage: { getItem: () => held, setItem: (_: string, to: string) => { held = to } } }) // biome-ignore format: one line
    expect(kept()).toEqual(Array(HOOKS).fill(null))
    hang([null, OWN.quinn])
    expect(kept()).toEqual([null, OWN.quinn, null, null])
    held = '["hat", 4, {"build":"quinn"}]'
    expect(kept()).toEqual([null, null, readLook({ build: 'quinn' }), null])
    held = 'not that'
    expect(kept()).toEqual(Array(HOOKS).fill(null))
  })
})
