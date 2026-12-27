import type { BoutiqueItem } from '@river/engine'
import type { ServerMessage } from '@river/server/wire'
import type { ComponentType } from 'react'
import type { RiverSocket } from '@/lib/socket'
import { ACTS } from './emotes'
import { TOUCHES } from './keepsake-acts'
import { JACKETS, OUTFITS, OWN, readLook, type Wardrobe } from './wardrobe'

type Request = Parameters<RiverSocket['boutique']>[0]
type Outcome = Extract<ServerMessage, { kind: 'boutique' }>['outcome']
export type Stock = Extract<Outcome, { kind: 'listed' }>
export type Owned = Stock['owned'][number]
export type Refusal = Extract<Outcome, { kind: 'refused' }>['reason']
export type KeepsakeId = 'cigarette' | 'bourbon' | 'pocket-watch' | 'mirror' | 'pistol'
export type Touch = 0 | 1 | 2
export type Objects = Partial<
  Record<KeepsakeId, ComponentType<{ touch: Touch | null; serial: number }>>
>
type Piece =
  | { part: 'outfit'; value: string; colour: string; weave?: Wardrobe['weave'] }
  | { part: 'wrist' | 'ring' | 'neck'; value: string }
  | { part: 'keepsake'; value: KeepsakeId; touches: readonly string[] }
  | { part: 'emote'; value: string }

export const pieces: Readonly<Record<string, Piece>> = {
  'suit-lost-luggage': { part: 'outfit', value: 'luggage', colour: '#574734' },
  'suit-commuter': { part: 'outfit', value: 'commuter', colour: '#3b4454' },
  'suit-dining-car': { part: 'outfit', value: 'dining', colour: '#4a0f1c', weave: 'velvet' },
  'suit-chairman': { part: 'outfit', value: 'chairman', colour: '#17233f', weave: 'pinstripe' },
  'suit-last-word': { part: 'outfit', value: 'lastword', colour: '#d8ccb4' },
  'dress-nocturne': { part: 'outfit', value: 'nocturne', colour: '#0e2a2c' },
  'wrist-stationmaster': { part: 'wrist', value: 'stationmaster' },
  'wrist-moonphase': { part: 'wrist', value: 'moonphase' },
  'hand-signet': { part: 'ring', value: 'signet' },
  'neck-white-silk': { part: 'neck', value: 'silk' },
  'item-cigarette': { part: 'keepsake', value: 'cigarette', touches: ['Tap', 'Draw', 'Roll'] },
  'item-bourbon': { part: 'keepsake', value: 'bourbon', touches: TOUCHES.bourbon },
  'item-pocket-watch': {
    part: 'keepsake',
    value: 'pocket-watch',
    touches: TOUCHES['pocket-watch'],
  },
  'item-mirror': {
    part: 'keepsake',
    value: 'mirror',
    touches: TOUCHES.mirror,
  },
  'item-pistol': { part: 'keepsake', value: 'pistol', touches: TOUCHES.pistol },
  'emote-finger-guns': { part: 'emote', value: 'fingerGuns' },
  'emote-shrug': { part: 'emote', value: 'shrug' },
  'emote-hat': { part: 'emote', value: 'hatTip' },
  'emote-applause': { part: 'emote', value: 'applause' },
  'emote-brush': { part: 'emote', value: 'brush' },
}

export const freeCuts = OUTFITS.slice(0, 6)

/** Known by name, with nothing yet to show for it. Never put on the rail. */
const UNMADE: readonly string[] = ['nocturne', 'stationmaster', 'moonphase', 'signet', 'silk']

function fits(piece: Piece) {
  if (UNMADE.includes(piece.value)) return false
  const look = readLook({ [piece.part]: piece.value })
  return Reflect.get(look, piece.part) === piece.value
}

export function onRail(stock: Stock, objects: Objects): BoutiqueItem[] {
  const yours = new Set(stock.owned.map((row) => row.itemId))
  return stock.catalogue
    .filter((item) => {
      const piece = pieces[item.id]
      if (!piece) return false
      if (piece.part === 'keepsake') return objects[piece.value] !== undefined
      if (piece.part === 'emote') return Object.hasOwn(ACTS, piece.value)
      return fits(piece)
    })
    .sort((a, b) => Number(yours.has(b.id)) - Number(yours.has(a.id)))
}

export function boughtLook(
  owned: readonly Pick<Owned, 'equipped' | 'itemId'>[],
): Partial<Wardrobe> & { keepsake: KeepsakeId | null } {
  const look: Partial<Wardrobe> & { keepsake: KeepsakeId | null } = { keepsake: null }
  for (const { itemId, equipped } of owned) {
    const piece = pieces[itemId]
    if (!equipped || !piece || piece.part === 'emote') continue
    if (piece.part === 'keepsake') look.keepsake = piece.value
    else if (fits(piece)) Object.assign(look, { [piece.part]: piece.value })
  }
  return look
}

/** Something out of everybody's trunk put on over a bought suit that is still down as worn. */
export const setsAside = (worn: Wardrobe, owned: readonly Owned[]) =>
  freeCuts.includes(worn.outfit)
    ? owned.find(({ itemId, equipped }) => equipped && pieces[itemId]?.part === 'outfit')
    : undefined

// Only a server-confirmed piece may leave the glass. `chosen` is for somebody in front of it, whose
// own choice of a free cut stands against the suit they came in with.
export function tableLook(worn: Wardrobe, owned: readonly Owned[], chosen = false): Wardrobe {
  const defaults = OWN[worn.build]
  const free = freeCuts.includes(worn.outfit)
  const aside = chosen ? setsAside(worn, owned) : undefined
  return readLook({
    ...worn,
    outfit: free ? worn.outfit : defaults.outfit,
    wrist: 'plain',
    ring: 'none',
    neck: 'none',
    ...boughtLook(owned.filter((row) => row !== aside)),
  })
}

export function tryOn(worn: Wardrobe, piece: Piece): Wardrobe {
  if (piece.part === 'emote' || piece.part === 'keepsake') return worn
  const look = readLook({ ...worn, [piece.part]: piece.value })
  if (piece.part === 'outfit') {
    const jacket = JACKETS.findIndex((row) => row.jacket.toLowerCase() === piece.colour)
    if (jacket >= 0) look.jacket = jacket
    look.weave = piece.weave ?? 'plain'
  }
  return look
}

export const figures = (amount: number) => amount.toLocaleString('en-GB')
export const lastSeat = 'The cloakroom keeps your last seat.'
export const noAnswer = 'The cloakroom did not answer. Nothing was taken.'
export const refusals: Record<Refusal, string> = {
  'keeps-a-seat': lastSeat,
  'insufficient-chips': 'There are not enough chips in your purse.',
  'already-owned': 'This is already yours.',
  'request-reused': 'That request was for something else.',
  'unknown-item': 'That is no longer on the rail.',
  'not-owned': 'That is not yours yet.',
  'not-wearable': 'Manners are yours to use at the table.',
}

export function quote(price: number, balance: number, seated: boolean) {
  const left = balance - price
  const keep = seated ? 0 : 50_000
  const short = left < keep
  const line =
    left < 0
      ? refusals['insufficient-chips']
      : short
        ? lastSeat
        : `Leaves ${figures(left)}.${left < 100_000 ? ' A full seat is 100,000.' : ''}`
  return {
    short,
    line,
    button: short ? `${figures(keep - left)} more` : `Buy for ${figures(price)}`,
  }
}

type Operation = Request['kind']
export type Link = ReturnType<typeof openBoutique>

// A timed-out purchase keeps its number even if the drawer is shut and opened again.
export function openBoutique(
  socket: Pick<RiverSocket, 'subscribe' | 'boutique'>,
  receive: (outcome: Outcome) => void,
) {
  const purchases = new Map<string, string>()
  const pending = new Map<
    string,
    { resolve: (reply: Outcome | null) => void; timer: ReturnType<typeof setTimeout> }
  >()
  function finish(id: string, reply: Outcome | null) {
    const wait = pending.get(id)
    if (!wait) return
    clearTimeout(wait.timer)
    pending.delete(id)
    wait.resolve(reply)
  }
  const stop = socket.subscribe((message) => {
    if (message.kind !== 'boutique' && message.kind !== 'error') return
    const id = message.requestId
    if (!id) return
    if (message.kind === 'error') {
      finish(id, null)
      return
    }
    const { outcome } = message
    const purchase = Array.from(purchases.entries()).find(([, number]) => number === id)
    if (!pending.has(id) && !purchase) return
    if (purchase) purchases.delete(purchase[0])
    finish(id, outcome)
    receive(outcome)
  })
  let closed = false
  function ask(kind: Operation, itemId = ''): Promise<Outcome | null> {
    if (closed || pending.size > 0) return Promise.resolve(null)
    const buy = kind === 'buyBoutiqueItem'
    const requestId = (buy ? purchases.get(itemId) : undefined) ?? `trunk-${crypto.randomUUID()}`
    if (buy) purchases.set(itemId, requestId)
    return new Promise((resolve) => {
      pending.set(requestId, { resolve, timer: setTimeout(() => finish(requestId, null), 6000) })
      try {
        socket.boutique(kind === 'listBoutique' ? { kind, requestId } : { kind, requestId, itemId })
      } catch {
        finish(requestId, null)
      }
    })
  }
  return {
    ask,
    close() {
      closed = true
      stop()
      for (const id of pending.keys()) finish(id, null)
      purchases.clear()
    },
  }
}
