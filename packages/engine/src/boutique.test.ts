import { describe, expect, it } from 'vitest'
import { BOUTIQUE_CATALOGUE } from './boutique.js'

describe('boutique catalogue', () => {
  it('has 20 distinct items across all five kinds and tiers', () => {
    expect(BOUTIQUE_CATALOGUE).toHaveLength(20)
    expect(new Set(BOUTIQUE_CATALOGUE.map((item) => item.id)).size).toBe(20)
    expect(new Set(BOUTIQUE_CATALOGUE.map((item) => item.kind))).toEqual(
      new Set(['suit', 'dress', 'accessory', 'table-item', 'emote']),
    )
    expect(new Set(BOUTIQUE_CATALOGUE.map((item) => item.tier))).toEqual(new Set([1, 2, 3, 4, 5]))
  })

  it('keeps a separate place for each accessory and sells no free manners', () => {
    expect(BOUTIQUE_CATALOGUE.map(({ slot }) => slot)).toEqual([
      ...Array(6).fill('outfit'),
      'wrist',
      'wrist',
      'hand',
      'neck',
      ...Array(5).fill('table-item'),
      ...Array(5).fill('emote'),
    ])
    expect(
      BOUTIQUE_CATALOGUE.filter((item) => item.kind === 'emote').map((item) => item.id),
    ).toEqual(['emote-finger-guns', 'emote-shrug', 'emote-hat', 'emote-applause', 'emote-brush'])
  })

  it('offers named items for a positive whole number of play chips', () => {
    for (const item of BOUTIQUE_CATALOGUE) {
      expect(item.id).toMatch(/^[a-z0-9-]{1,64}$/)
      expect(item.name.trim()).not.toBe('')
      expect(item.description.trim()).not.toBe('')
      expect(item.description).not.toMatch(/[\r\n]/)
      expect(Number.isSafeInteger(item.price)).toBe(true)
      expect(item.price).toBeGreaterThan(0)
    }
  })
})
