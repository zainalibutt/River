import { BOUTIQUE_CATALOGUE, type BoutiqueItem } from '@river/engine'
import { isInsufficientBalance } from './ledger.js'

export interface OwnedBoutiqueItem {
  itemId: string
  equipped: boolean
  acquiredAt: string
}

export interface BoutiqueStore {
  /** Everything there is, for the developer's own account. The database checks that it is one. */
  giveAll(playerId: string): Promise<void>
  list(playerId: string): Promise<OwnedBoutiqueItem[]>
  buy(playerId: string, item: BoutiqueItem, requestId: string, keep: 0 | 50_000): Promise<number>
  rest(playerId: string, itemId: string): Promise<boolean>
  wear(playerId: string, itemId: string): Promise<boolean>
}

export type BoutiqueRequest =
  | { kind: 'listBoutique'; requestId: string }
  | { kind: 'buyBoutiqueItem'; requestId: string; itemId: string }
  | { kind: 'restBoutiqueItem'; requestId: string; itemId: string }
  | { kind: 'wearBoutiqueItem'; requestId: string; itemId: string }

export type BoutiqueOutcome =
  | { kind: 'listed'; catalogue: readonly BoutiqueItem[]; owned: OwnedBoutiqueItem[] }
  | { kind: 'purchased'; itemId: string; balance: number }
  | { kind: 'rested'; itemId: string }
  | { kind: 'worn'; itemId: string }
  | {
      kind: 'refused'
      reason:
        | 'unknown-item'
        | 'already-owned'
        | 'request-reused'
        | 'insufficient-chips'
        | 'keeps-a-seat'
        | 'not-wearable'
        | 'not-owned'
    }

export async function boutiqueFor(
  playerId: string,
  message: BoutiqueRequest,
  store: BoutiqueStore,
  isSeated = false,
): Promise<BoutiqueOutcome> {
  if (message.kind === 'listBoutique') {
    return { kind: 'listed', catalogue: BOUTIQUE_CATALOGUE, owned: await store.list(playerId) }
  }

  const item = BOUTIQUE_CATALOGUE.find((entry) => entry.id === message.itemId)
  if (item === undefined) return { kind: 'refused', reason: 'unknown-item' }

  if (message.kind !== 'buyBoutiqueItem' && item.slot === 'emote') {
    return { kind: 'refused', reason: 'not-wearable' }
  }
  if (message.kind === 'restBoutiqueItem') {
    const rested = await store.rest(playerId, item.id)
    return rested ? { kind: 'rested', itemId: item.id } : { kind: 'refused', reason: 'not-owned' }
  }
  if (message.kind === 'wearBoutiqueItem') {
    const worn = await store.wear(playerId, item.id)
    return worn ? { kind: 'worn', itemId: item.id } : { kind: 'refused', reason: 'not-owned' }
  }

  try {
    const balance = await store.buy(playerId, item, message.requestId, isSeated ? 0 : 50_000)
    return { kind: 'purchased', itemId: item.id, balance }
  } catch (error) {
    if (error instanceof Error && error.message === 'boutique keeps a seat') {
      return { kind: 'refused', reason: 'keeps-a-seat' }
    }
    if (isInsufficientBalance(error)) return { kind: 'refused', reason: 'insufficient-chips' }
    if (error instanceof Error && error.message === 'boutique item already owned') {
      return { kind: 'refused', reason: 'already-owned' }
    }
    if (error instanceof Error && error.message === 'boutique request reused') {
      return { kind: 'refused', reason: 'request-reused' }
    }
    throw error
  }
}
