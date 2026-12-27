import { BOUTIQUE_CATALOGUE, type BoutiqueItem } from '@river/engine'
import { describe, expect, it, vi } from 'vitest'
import { boutiqueFor } from './boutique-service.js'
import { SupabaseBoutiqueStore } from './boutique-store.js'

const PLAYER = '323c30d2-9e36-4c4d-96c8-a315322b113d'
const first = BOUTIQUE_CATALOGUE[0]
if (first === undefined) throw new Error('the boutique catalogue is empty')
const item: BoutiqueItem = first
const buy = { kind: 'buyBoutiqueItem', itemId: item.id, requestId: 'buy-1' } as const
const acquiredAt = '2026-12-24T03:04:05Z'
const rest = { kind: 'restBoutiqueItem', itemId: item.id, requestId: 'rest-1' } as const
const wear = { kind: 'wearBoutiqueItem', itemId: item.id, requestId: 'wear-1' } as const

function setup() {
  const request = vi.fn<typeof fetch>()
  const store = new SupabaseBoutiqueStore({
    supabaseUrl: 'https://river.supabase.co/',
    serviceRoleKey: 'server-secret',
    fetch: request,
    timeoutMs: 250,
  })
  return { request, store }
}

describe('the boutique', () => {
  it('lists the catalogue with purchases and worn items for the player', async () => {
    const { request, store } = setup()
    request.mockResolvedValue(
      Response.json([{ item_id: item.id, equipped: true, acquired_at: acquiredAt }]),
    )
    await expect(
      boutiqueFor(PLAYER, { kind: 'listBoutique', requestId: 'list' }, store),
    ).resolves.toEqual({
      kind: 'listed',
      catalogue: BOUTIQUE_CATALOGUE,
      owned: [{ itemId: item.id, equipped: true, acquiredAt }],
    })
    expect(request).toHaveBeenCalledWith(
      'https://river.supabase.co/rest/v1/rpc/list_boutique_items',
      expect.objectContaining({ body: JSON.stringify({ p_player_id: PLAYER }) }),
    )
  })

  it('sends a single server-priced purchase and accepts a balance of zero', async () => {
    const { request, store } = setup()
    request.mockResolvedValue(Response.json('0'))
    const forged = { ...buy, playerId: 'somebody-else', price: -1, slot: 'emote' }
    await expect(boutiqueFor(PLAYER, forged, store, true)).resolves.toEqual({
      kind: 'purchased',
      itemId: item.id,
      balance: 0,
    })
    expect(request).toHaveBeenCalledTimes(1)
    const [url, init] = request.mock.calls[0] ?? []
    expect(url).toBe('https://river.supabase.co/rest/v1/rpc/buy_boutique_item')
    expect(init).toMatchObject({
      method: 'POST',
      headers: { apikey: 'server-secret', authorization: 'Bearer server-secret' },
      signal: expect.any(AbortSignal),
    })
    expect(JSON.parse(String(init?.body))).toEqual({
      p_player_id: PLAYER,
      p_item_id: item.id,
      p_price: item.price,
      p_request_id: 'buy-1',
      p_keep: 0,
    })
  })

  it('ignores a floor or seat supplied with the purchase', async () => {
    const { request, store } = setup()
    request.mockResolvedValue(Response.json(50_000))
    const forged = { ...buy, p_keep: 0, isSeated: true }
    await boutiqueFor(PLAYER, forged, store)
    expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body)).p_keep).toBe(50_000)
  })

  it.each([wear, rest])('never calls the store for $kind on an emote', async (message) => {
    const { request, store } = setup()
    expect(await boutiqueFor(PLAYER, { ...message, itemId: 'emote-hat' }, store)).toEqual({
      kind: 'refused',
      reason: 'not-wearable',
    })
    expect(request).not.toHaveBeenCalled()
  })

  it('takes off an owned piece and checks the reply', async () => {
    const { request, store } = setup()
    request
      .mockResolvedValueOnce(Response.json(false))
      .mockResolvedValueOnce(Response.json(true))
      .mockResolvedValueOnce(Response.json('true'))
    expect(await boutiqueFor(PLAYER, rest, store)).toEqual({ kind: 'refused', reason: 'not-owned' })
    expect(await boutiqueFor(PLAYER, rest, store)).toEqual({ kind: 'rested', itemId: item.id })
    expect(request).toHaveBeenCalledWith(
      'https://river.supabase.co/rest/v1/rpc/rest_boutique_item',
      expect.objectContaining({
        body: JSON.stringify({ p_player_id: PLAYER, p_item_id: item.id }),
      }),
    )
    await expect(store.rest(PLAYER, item.id)).rejects.toThrow('rest')
  })

  it.each([buy, wear, rest])('refuses an unknown item before sending $kind', async (message) => {
    const { request, store } = setup()
    await expect(boutiqueFor(PLAYER, { ...message, itemId: 'unknown' }, store)).resolves.toEqual({
      kind: 'refused',
      reason: 'unknown-item',
    })
    expect(request).not.toHaveBeenCalled()
  })

  it.each([
    ['boutique keeps a seat', 'keeps-a-seat'],
    ['insufficient balance', 'insufficient-chips'],
    ['boutique item already owned', 'already-owned'],
    ['boutique request reused', 'request-reused'],
  ])('reports %s without a second write', async (message, reason) => {
    const { request, store } = setup()
    request.mockResolvedValue(Response.json({ message }, { status: 400 }))
    await expect(boutiqueFor(PLAYER, buy, store)).resolves.toEqual({ kind: 'refused', reason })
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('wears only an owned item and sends no chip amount', async () => {
    const { request, store } = setup()
    request.mockResolvedValueOnce(Response.json(false)).mockResolvedValueOnce(Response.json(true))
    await expect(boutiqueFor(PLAYER, wear, store)).resolves.toEqual({
      kind: 'refused',
      reason: 'not-owned',
    })
    await expect(boutiqueFor(PLAYER, wear, store)).resolves.toEqual({
      kind: 'worn',
      itemId: item.id,
    })
    expect(request).toHaveBeenCalledTimes(2)
    expect(request).toHaveBeenCalledWith(
      'https://river.supabase.co/rest/v1/rpc/wear_boutique_item',
      expect.objectContaining({
        body: JSON.stringify({ p_player_id: PLAYER, p_item_id: item.id }),
      }),
    )
  })

  it.each([0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])(
    'never sends an invalid price of %s',
    async (price) => {
      const { request, store } = setup()
      await expect(store.buy(PLAYER, { ...item, price }, 'bad')).rejects.toThrow('price')
      expect(request).not.toHaveBeenCalled()
    },
  )

  it.each([null, -1, 1.5, '', ' ', false, {}, Number.MAX_SAFE_INTEGER + 1])(
    'rejects an invalid balance of %j',
    async (value) => {
      const { request, store } = setup()
      request.mockResolvedValue(Response.json(value))
      await expect(boutiqueFor(PLAYER, buy, store)).rejects.toThrow('balance')
    },
  )

  it('refuses malformed ownership and wear replies', async () => {
    const { request, store } = setup()
    request
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json([{ item_id: item.id, equipped: 1 }]))
      .mockResolvedValueOnce(
        Response.json([{ item_id: item.id, equipped: true, acquired_at: 'never' }]),
      )
      .mockResolvedValueOnce(Response.json('true'))
    await expect(store.list(PLAYER)).rejects.toThrow('inventory')
    await expect(store.list(PLAYER)).rejects.toThrow('item')
    await expect(store.list(PLAYER)).rejects.toThrow('item')
    await expect(store.wear(PLAYER, item.id)).rejects.toThrow('wear')
  })

  it('leaves uncertain purchases for a safe retry', async () => {
    const { request, store } = setup()
    request.mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'))
    await expect(boutiqueFor(PLAYER, buy, store)).rejects.toThrow('250ms')
    expect(request).toHaveBeenCalledTimes(1)
  })
})
