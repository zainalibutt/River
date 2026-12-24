import { describe, expect, it } from 'vitest'
import { BOUTIQUE_CATALOGUE } from './boutique.js'
import { boughtIn, LOOK_KINDS, lookOf, OWN_LOOKS, readLook } from './look.js'

describe('a look told to the table', () => {
  it('is only ever choices from the lists, whatever was sent', () => {
    for (const odd of [null, 'hat', 4, [], { build: '<b>', skin: 1.5, jacket: -1, hat: {} }])
      expect(readLook(odd)).toEqual(OWN_LOOKS.avery)
    const sent = { ...OWN_LOOKS.quinn, hat: 'topper', note: 'read this', skin: 99 }
    expect(readLook(sent)).toEqual({ ...OWN_LOOKS.quinn, hat: 'topper' })
  })
  it('keeps what is free, and takes off what was never bought', () => {
    const grand = { ...OWN_LOOKS.quinn, outfit: 'chairman', ring: 'signet', hat: 'bowler' } as const
    expect(boughtIn(grand)).toEqual(['suit-chairman', 'hand-signet'])
    expect(lookOf(grand, ['hand-signet'])).toEqual({ ...grand, outfit: 'silk' })
    expect(lookOf(grand, ['hand-signet', 'suit-chairman'])).toEqual(grand)
    expect(boughtIn(OWN_LOOKS.avery)).toEqual([])
  })
  it('knows everything the boutique sells to wear', () => {
    const sold = BOUTIQUE_CATALOGUE.filter(({ slot }) => slot !== 'emote' && slot !== 'table-item')
    const known = (['outfit', 'wrist', 'ring', 'neck'] as const).flatMap((part) =>
      LOOK_KINDS[part].flatMap((value) => boughtIn({ ...OWN_LOOKS.avery, [part]: value })),
    )
    expect(known.sort()).toEqual(sold.map(({ id }) => id).sort())
  })
})
