import { randomUUID } from 'node:crypto'
import { BOUTIQUE_CATALOGUE, type BoutiqueItem } from '@river/engine'
import { describe, expect, it } from 'vitest'
import { SupabaseBanList } from './ban-store.js'
import { SupabaseBoutiqueStore } from './boutique-store.js'
import { SupabaseLedger } from './ledger.js'
import { readBody, serviceHeaders } from './supabase-rest.js'

const baseUrl = process.env.RIVER_BOT_CANARY_URL
const serviceRoleKey = process.env.RIVER_BOT_CANARY_SERVICE_KEY
const local =
  baseUrl !== undefined &&
  ['127.0.0.1', 'localhost'].includes(new URL(baseUrl).hostname) &&
  serviceRoleKey !== undefined

function pick(itemId: string): BoutiqueItem {
  const item = BOUTIQUE_CATALOGUE.find((entry) => entry.id === itemId)
  if (!item) throw new Error('missing starter item')
  return item
}

describe.skipIf(!local)('boutique transactions', () => {
  const options = { supabaseUrl: baseUrl ?? '', serviceRoleKey: serviceRoleKey ?? '' }
  const headers = serviceHeaders(options.serviceRoleKey)
  const store = new SupabaseBoutiqueStore(options)
  const ledger = new SupabaseLedger(options)
  const bans = new SupabaseBanList(options)
  const suit = pick('suit-lost-luggage')
  const commuter = pick('suit-commuter')

  async function player(): Promise<string> {
    const response = await fetch(`${baseUrl}/auth/v1/admin/users`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        email: `boutique-${randomUUID()}@example.invalid`,
        email_confirm: true,
      }),
    })
    return ((await readBody(response)) as { id: string }).id
  }

  it('charges once across simultaneous purchases, retries and a reused request', async () => {
    const id = await player()
    const start = await ledger.balance(id)
    const results = await Promise.all([store.buy(id, suit, 'a'), store.buy(id, suit, 'a')])
    expect(results).toEqual([start - suit.price, start - suit.price])
    await expect(store.buy(id, suit, 'b')).rejects.toThrow('already owned')
    await expect(store.buy(id, commuter, 'a')).rejects.toThrow('request reused')
    expect(await ledger.balance(id)).toBe(start - suit.price)
    expect(await store.list(id)).toEqual([
      { itemId: suit.id, equipped: false, acquiredAt: expect.any(String) },
    ])
    const later = await store.buy(id, commuter, 'c')
    expect(await store.buy(id, suit, 'a')).toBe(later)
    expect(await ledger.balance(id)).toBe(later)
  })

  it('gives a developer account everything for nothing, and refuses anybody else', async () => {
    const id = await player()
    const start = await ledger.balance(id)
    await expect(store.giveAll(id)).rejects.toThrow('not a developer')
    expect(await store.list(id)).toEqual([])
    await store.buy(id, suit, 'a')
    await fetch(`${baseUrl}/auth/v1/admin/users/${id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ app_metadata: { river_role: 'developer' } }),
    })
    await store.giveAll(id)
    await store.giveAll(id)
    expect((await store.list(id)).map(({ itemId }) => itemId).sort()).toEqual(
      BOUTIQUE_CATALOGUE.map((item) => item.id).sort(),
    )
    expect(await ledger.balance(id)).toBe(start - suit.price)
    expect(await store.wear(id, 'suit-chairman')).toBe(true)
  })

  it('spends only chips left after a buy-in even when two items are bought together', async () => {
    const id = await player()
    const buyIn = (await ledger.balance(id)) - Math.max(suit.price, commuter.price)
    const seating = { playerId: id, buyIn, ref: 'table:sit', openedAtMs: Date.now() }
    await ledger.debitSeat(
      { playerId: id, delta: -buyIn, reason: 'table_buy_in', ref: 'table:sit:debit' },
      seating,
    )
    try {
      const before = await ledger.balance(id)
      const results = await Promise.allSettled([
        store.buy(id, suit, 'a', 0),
        store.buy(id, commuter, 'b', 0),
      ])
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
      const failure = results.find((result) => result.status === 'rejected')
      expect(String(failure?.reason)).toContain('insufficient balance')
      expect(await store.list(id)).toHaveLength(1)
      expect(await ledger.balance(id)).toBe(
        before - (results[0].status === 'fulfilled' ? suit.price : commuter.price),
      )
    } finally {
      await ledger.closeWith(
        { playerId: id, delta: buyIn, reason: 'table_cash_out', ref: 'table:stand:credit' },
        seating,
      )
    }
  })

  it('keeps the last seat when two different purchases race, including an exact fit', async () => {
    const id = await player()
    const dining = pick('suit-dining-car')
    const ring = pick('hand-signet')
    expect(await ledger.balance(id)).toBe(150_000)
    await store.buy(id, dining, 'a')
    const results = await Promise.allSettled([
      store.buy(id, ring, 'b'),
      store.buy(id, commuter, 'c'),
    ])
    expect(results[0]).toEqual({ status: 'fulfilled', value: 50_000 })
    expect(results[1].status).toBe('rejected')
    if (results[1].status === 'rejected')
      expect(String(results[1].reason)).toContain('keeps a seat')
    await expect(store.buy(id, suit, 'd')).rejects.toThrow('keeps a seat')
    expect(await ledger.balance(id)).toBe(50_000)
    expect(await store.list(id)).toHaveLength(2)
    expect(await store.buy(id, ring, 'b')).toBe(50_000)
  })

  it('leaves other accessories in place, keeps the date and never wears an emote', async () => {
    const id = await player()
    const watch = pick('wrist-stationmaster')
    const ring = pick('hand-signet')
    const scarf = pick('neck-white-silk')
    const emote = pick('emote-shrug')
    for (const thing of [watch, ring, scarf, emote]) {
      await store.buy(id, thing, thing.id, 0)
      expect(await store.wear(id, thing.id)).toBe(thing !== emote)
    }
    const before = await store.list(id)
    expect(before.filter((row) => row.equipped)).toHaveLength(3)
    expect(before.every((row) => Number.isFinite(Date.parse(row.acquiredAt)))).toBe(true)
    const balance = await ledger.balance(id)
    expect(await store.rest(id, suit.id)).toBe(false)
    expect(await store.rest(id, emote.id)).toBe(false)
    expect(await store.rest(id, watch.id)).toBe(true)
    expect(await store.rest(id, watch.id)).toBe(true)
    expect(await store.list(id)).toEqual(
      before.map((row) => (row.itemId === watch.id ? { ...row, equipped: false } : row)),
    )
    expect(await ledger.balance(id)).toBe(balance)
  })

  it('rejects bad quotes and rolls back the debit if the ownership insert fails', async () => {
    const id = await player()
    const before = await ledger.balance(id)
    await expect(store.buy(id, { ...suit, price: 1 }, 'a')).rejects.toThrow(
      'invalid boutique quote',
    )
    await expect(store.buy(id, { ...suit, id: 'unknown' }, 'a')).rejects.toThrow(
      'invalid boutique quote',
    )
    // The ownership row rejects this request id after the ledger call.
    await expect(store.buy(id, suit, ':')).rejects.toThrow('check constraint')
    expect(await ledger.balance(id)).toBe(before)
    expect(await store.list(id)).toEqual([])
  })

  it('changes an outfit for free, leaving other slots alone', async () => {
    const id = await player()
    const accessory = pick('wrist-stationmaster')
    await store.buy(id, suit, 'a')
    await store.buy(id, accessory, 'b')
    expect(await store.wear(id, suit.id)).toBe(true)
    expect(await store.wear(id, accessory.id)).toBe(true)
    expect(await store.wear(id, commuter.id)).toBe(false)
    expect(await store.list(id)).toContainEqual({
      itemId: suit.id,
      equipped: true,
      acquiredAt: expect.any(String),
    })
    const balance = await store.buy(id, commuter, 'c')
    expect(await store.wear(id, commuter.id)).toBe(true)
    expect(await store.list(id)).toEqual(
      expect.arrayContaining([
        { itemId: suit.id, equipped: false, acquiredAt: expect.any(String) },
        { itemId: commuter.id, equipped: true, acquiredAt: expect.any(String) },
        { itemId: accessory.id, equipped: true, acquiredAt: expect.any(String) },
      ]),
    )
    expect(await ledger.balance(id)).toBe(balance)
  })

  it('refuses banned and erased players, removing ownership but keeping the ledger', async () => {
    const id = await player()
    const balance = await store.buy(id, suit, 'a')
    await bans.setBanned(id, true)
    try {
      await expect(store.buy(id, commuter, 'b')).rejects.toThrow('boutique unavailable')
      await expect(store.wear(id, suit.id)).rejects.toThrow('boutique unavailable')
      await expect(store.rest(id, suit.id)).rejects.toThrow('boutique unavailable')
      await expect(store.list(id)).rejects.toThrow('boutique unavailable')
    } finally {
      await bans.setBanned(id, false)
    }
    await readBody(
      await fetch(`${baseUrl}/rest/v1/rpc/erase_player`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ p_player_id: id }),
      }),
    )
    const inventory = await fetch(`${baseUrl}/rest/v1/player_boutique_items?player_id=eq.${id}`, {
      headers,
    })
    expect(await readBody(inventory)).toEqual([])
    await expect(store.buy(id, commuter, 'b')).rejects.toThrow('boutique unavailable')
    await expect(store.wear(id, suit.id)).rejects.toThrow('boutique unavailable')
    await expect(store.rest(id, suit.id)).rejects.toThrow('boutique unavailable')
    await expect(store.list(id)).rejects.toThrow('boutique unavailable')
    expect(await ledger.balance(id)).toBe(balance)
  })
})
