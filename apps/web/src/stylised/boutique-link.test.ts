import { BOUTIQUE_CATALOGUE as catalogue } from '@river/engine'
import type { ServerMessage } from '@river/server/wire'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RiverMessageListener, RiverSocket } from '@/lib/socket'
import {
  boughtLook,
  freeCuts,
  lastSeat,
  noAnswer,
  onRail,
  openBoutique,
  pieces,
  quote,
  refusals,
  setsAside,
  tableLook,
  tryOn,
} from './boutique-link'
import { OWN, readLook } from './wardrobe'

describe('the dressing rail', () => {
  it('maps just the twenty cuts, details, objects and manners', () => {
    expect(Object.keys(pieces)).toEqual(catalogue.map((item) => item.id))
    expect(freeCuts).toEqual(['dinner', 'silk', 'roll', 'waistcoat', 'mandarin', 'gown'])
    expect(catalogue.map((item) => pieces[item.id]?.part)).toEqual([
      ...Array(6).fill('outfit'),
      'wrist',
      'wrist',
      'ring',
      'neck',
      ...Array(5).fill('keepsake'),
      ...Array(5).fill('emote'),
    ])
  })

  it('leaves nothing on the rail that cannot be tried, and puts purchases first', () => {
    const stock = {
      kind: 'listed',
      catalogue,
      owned: [{ itemId: 'item-mirror', equipped: false, acquiredAt: '2026-12-24T01:00:00Z' }],
    } as const
    const rail = onRail({ ...stock, owned: [...stock.owned] }, { mirror: () => null })
    expect(rail[0]?.id).toBe('item-mirror')
    expect(rail.filter((item) => item.slot === 'table-item')).toHaveLength(1)
    for (const item of catalogue) {
      const piece = pieces[item.id]
      if (!piece || piece.part === 'emote' || piece.part === 'keepsake') continue
      expect(rail.includes(item)).toBe(
        // Named already, but not made yet: never sold.
        !['nocturne', 'stationmaster', 'moonphase', 'signet', 'silk'].includes(piece.value) &&
          Reflect.get(readLook({ [piece.part]: piece.value }), piece.part) === piece.value,
      )
      const next = tryOn(OWN.avery, piece)
      expect(tableLook(next, []).outfit).toBe(OWN.avery.outfit)
    }
  })

  it('lets a free cut chosen in the glass stand against the suit that was bought', () => {
    const owned = [
      { itemId: '', equipped: true },
      { itemId: 'item-mirror', equipped: true },
    ].map((row) => ({ ...row, acquiredAt: '2026-12-24T01:00:00Z' }))
    const suit = catalogue.find((item) => pieces[item.id]?.part === 'outfit')
    if (!suit || !owned[0]) throw new Error('no suit')
    owned[0].itemId = suit.id
    const worn = { ...OWN.quinn, outfit: 'gown' } as const
    // Sitting down later, what the server says is worn is worn.
    expect(tableLook(worn, owned).outfit).toBe(pieces[suit.id]?.value)
    expect(tableLook(worn, owned, true).outfit).toBe('gown')
    expect(setsAside(worn, owned)?.itemId).toBe(suit.id)
    expect(setsAside({ ...worn, outfit: tableLook(worn, owned).outfit }, owned)).toBeUndefined()
  })

  it('uses only equipped items and no emotes, even from an old list', () => {
    expect(
      boughtLook([
        { itemId: 'item-bourbon', equipped: true },
        { itemId: 'item-mirror', equipped: false },
        { itemId: 'emote-shrug', equipped: true },
        { itemId: 'retired', equipped: true },
      ]),
    ).toEqual({ keepsake: 'bourbon' })
    expect(boughtLook([])).toEqual({ keepsake: null })
  })

  it('has something to do with each of the five objects', () => {
    const objects = Object.values(pieces).filter((piece) => piece.part === 'keepsake')
    expect(objects.map((piece) => piece.value)).toEqual([
      'cigarette',
      'bourbon',
      'pocket-watch',
      'mirror',
      'pistol',
    ])
    for (const piece of objects) expect(piece.touches.length).toBeGreaterThan(0)
  })

  it('quotes the chip shortfall, floor and full seat exactly', () => {
    expect(quote(180_000, 162_000, true)).toMatchObject({ short: true, button: '18,000 more' })
    expect(quote(180_000, 212_400, false)).toEqual({
      short: true,
      button: '17,600 more',
      line: lastSeat,
    })
    expect(quote(180_000, 230_000, false)).toEqual({
      short: false,
      button: 'Buy for 180,000',
      line: 'Leaves 50,000. A full seat is 100,000.',
    })
    expect(quote(180_000, 240_000, true).line).toBe('Leaves 60,000. A full seat is 100,000.')
    expect(quote(180_000, 280_000, false).line).toBe('Leaves 100,000.')
    expect(quote(180_000, 180_000, true).short).toBe(false)
    expect(refusals['keeps-a-seat']).toBe('The cloakroom keeps your last seat.')
    expect(noAnswer).toBe('The cloakroom did not answer. Nothing was taken.')
  })
})

function visit() {
  let say: RiverMessageListener = () => {}
  const stop = vi.fn()
  const send = vi.fn<RiverSocket['boutique']>((request) => request.requestId)
  const receive = vi.fn()
  const link = openBoutique(
    {
      subscribe(fn) {
        say = fn
        return stop
      },
      boutique: send,
    },
    receive,
  )
  return { link, send, stop, receive, say: (message: ServerMessage) => say(message) }
}
describe('asking the cloakroom', () => {
  afterEach(() => vi.useRealTimers())
  it('waits six seconds and uses the same number again only for that purchase', async () => {
    vi.useFakeTimers()
    const { link, send, say, receive } = visit()
    const waiting = link.ask('buyBoutiqueItem', 'item-mirror')
    const requestId = send.mock.calls[0]?.[0].requestId ?? ''
    expect(requestId).toMatch(/^[A-Za-z0-9_-]{1,64}$/)
    say({ kind: 'error', requestId: 'elsewhere', code: 'error', message: 'wrong' })
    await vi.advanceTimersByTimeAsync(5999)
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(await waiting).toBeNull()
    const other = link.ask('buyBoutiqueItem', 'item-bourbon')
    expect(send.mock.calls[1]?.[0].requestId).not.toBe(requestId)
    await vi.advanceTimersByTimeAsync(6000)
    await other
    const retry = link.ask('buyBoutiqueItem', 'item-mirror')
    expect(send.mock.calls[2]).toEqual(send.mock.calls[0])
    const reply = { kind: 'purchased', itemId: 'item-mirror', balance: 12_000 } as const
    say({ kind: 'boutique', requestId, outcome: reply })
    say({ kind: 'boutique', requestId, outcome: reply })
    expect(await retry).toEqual(reply)
    expect(receive).toHaveBeenCalledExactlyOnceWith(reply)
    expect(vi.getTimerCount()).toBe(0)
    link.close()
  })
  it('reconciles a late purchase and drops pending work on disconnect', async () => {
    vi.useFakeTimers()
    const { link, send, stop, say, receive } = visit()
    const wait = link.ask('buyBoutiqueItem', 'item-mirror')
    await vi.advanceTimersByTimeAsync(6000)
    expect(await wait).toBeNull()
    say({
      kind: 'boutique',
      requestId: send.mock.calls[0]?.[0].requestId ?? '',
      outcome: { kind: 'purchased', itemId: 'item-mirror', balance: 50_000 },
    })
    expect(receive).toHaveBeenCalledTimes(1)
    const rest = link.ask('restBoutiqueItem', 'item-mirror')
    link.close()
    expect(await rest).toBeNull()
    expect(stop).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })
})
