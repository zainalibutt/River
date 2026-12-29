import type { BoutiqueItem } from '@river/engine'
import type { BoutiqueStore, OwnedBoutiqueItem } from './boutique-service.js'
import type { SupabaseLedgerOptions } from './ledger.js'
import { readBody, sendBounded, serviceHeaders } from './supabase-rest.js'

export class SupabaseBoutiqueStore implements BoutiqueStore {
  private readonly baseUrl: string
  private readonly options: SupabaseLedgerOptions

  constructor(options: SupabaseLedgerOptions) {
    this.baseUrl = options.supabaseUrl.replace(/\/$/, '')
    this.options = options
  }

  async giveAll(playerId: string): Promise<void> {
    await this.call('give_developer_boutique', { p_player_id: playerId })
  }

  async list(playerId: string): Promise<OwnedBoutiqueItem[]> {
    const rows = await this.call('list_boutique_items', { p_player_id: playerId })
    if (!Array.isArray(rows)) throw new Error('Invalid boutique inventory')
    return rows.map((row) => {
      if (
        typeof row?.item_id !== 'string' ||
        row.item_id.length === 0 ||
        typeof row.equipped !== 'boolean' ||
        typeof row.acquired_at !== 'string' ||
        !Number.isFinite(Date.parse(row.acquired_at))
      ) {
        throw new Error('Invalid boutique item')
      }
      return { itemId: row.item_id, equipped: row.equipped, acquiredAt: row.acquired_at }
    })
  }

  async buy(
    playerId: string,
    item: BoutiqueItem,
    requestId: string,
    keep: 0 | 50_000 = 50_000,
  ): Promise<number> {
    if (!Number.isSafeInteger(item.price) || item.price <= 0) {
      throw new Error('Invalid boutique price')
    }
    const body = await this.call('buy_boutique_item', {
      p_player_id: playerId,
      p_item_id: item.id,
      p_price: item.price,
      p_request_id: requestId,
      p_keep: keep,
    })
    const balance = typeof body === 'string' && /^\d+$/.test(body) ? Number(body) : body
    if (typeof balance !== 'number' || !Number.isSafeInteger(balance) || balance < 0) {
      throw new Error('Invalid boutique balance')
    }
    return balance
  }

  async rest(playerId: string, itemId: string): Promise<boolean> {
    const rested = await this.call('rest_boutique_item', {
      p_player_id: playerId,
      p_item_id: itemId,
    })
    if (typeof rested !== 'boolean') throw new Error('Invalid boutique rest response')
    return rested
  }

  async wear(playerId: string, itemId: string): Promise<boolean> {
    const worn = await this.call('wear_boutique_item', { p_player_id: playerId, p_item_id: itemId })
    if (typeof worn !== 'boolean') throw new Error('Invalid boutique wear response')
    return worn
  }

  private async call(name: string, args: Record<string, unknown>): Promise<unknown> {
    const response = await sendBounded(
      this.options.fetch ?? fetch,
      `${this.baseUrl}/rest/v1/rpc/${name}`,
      { method: 'POST', body: JSON.stringify(args) },
      serviceHeaders(this.options.serviceRoleKey),
      this.options.timeoutMs ?? 8_000,
    )
    return readBody(response)
  }
}
