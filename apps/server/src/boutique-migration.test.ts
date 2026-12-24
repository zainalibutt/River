import { readFileSync } from 'node:fs'
import { BOUTIQUE_CATALOGUE } from '@river/engine'
import { describe, expect, it } from 'vitest'

function migration(name: string): string {
  return readFileSync(new URL(`../../../supabase/migrations/${name}.sql`, import.meta.url), 'utf8')
    .replace(/--[^\n]*/g, '')
    .replace(/\s+/g, ' ')
}

const sql = migration('20261224001227_boutique')

function body(name: string): string {
  const start = sql.indexOf(`function ${name}(`)
  expect(start).toBeGreaterThan(-1)
  return sql.slice(start, sql.indexOf('$$;', start))
}

describe('boutique migration', () => {
  it('opens and closes every function body with a whole quote', () => {
    expect(sql).not.toMatch(/ \$[ ;]/)
    expect(sql.split('$$').length % 2).toBe(1)
  })

  it('agrees with the shared catalogue on every id, slot and price', () => {
    const rows = [...sql.matchAll(/\('([a-z0-9-]+)', '([a-z-]+)', (\d+)\)/g)]
    const quotes = rows.map(([, id, slot, price]) => ({ id, slot, price: Number(price) }))
    expect(quotes).toHaveLength(BOUTIQUE_CATALOGUE.length)
    for (const item of BOUTIQUE_CATALOGUE) {
      const slot = item.slot
      expect(quotes).toContainEqual({ id: item.id, slot, price: item.price })
    }
  })

  it('restricts reads to the owner and exposes the calls only to the service role', () => {
    expect(sql).toContain('alter table public.player_boutique_items enable row level security')
    expect(sql).toContain(
      'revoke all on table public.player_boutique_items from public, anon, authenticated, service_role',
    )
    expect(sql).toContain('for select to authenticated using ((select auth.uid()) = player_id)')
    for (const signature of [
      'buy_boutique_item(uuid, text, bigint, text, bigint)',
      'wear_boutique_item(uuid, text)',
      'rest_boutique_item(uuid, text)',
      'list_boutique_items(uuid)',
    ]) {
      expect(sql).toContain(
        `revoke all on function public.${signature} from public, anon, authenticated`,
      )
      expect(sql).toContain(`grant execute on function public.${signature} to service_role`)
      const fn = body(`public.${signature.split('(')[0]}`)
      expect(fn).toContain("security definer set search_path = ''")
      expect(fn).toContain('begin perform private.lock_boutique_player(p_player_id)')
    }
  })

  it('checks the locked player and removes their wardrobe with the account', () => {
    const guard = body('private.lock_boutique_player')
    expect(guard).toContain(
      'select erased_at into erased from public.players where id = p_player_id for update',
    )
    expect(guard).toContain('if not found or erased is not null then raise exception')
    expect(guard).toContain(
      'from public.player_bans where player_id = p_player_id) then raise exception',
    )
    expect(sql).toContain('references auth.users (id) on delete cascade')
    expect(migration('20261110130000_player_erasure')).toContain(
      'delete from auth.users where id = p_player_id',
    )
  })

  it('checks ownership and retries before a single ledger debit in the same transaction', () => {
    const buy = body('public.buy_boutique_item')
    expect(sql).toContain('primary key (player_id, item_id)')
    expect(sql).toContain('unique (player_id, request_id)')
    expect(sql).toContain('price bigint not null check (price > 0)')
    const steps = [
      'perform private.lock_boutique_player',
      'where item_id = p_item_id and price = p_price',
      'if not found then raise exception',
      'where player_id = p_player_id and request_id = p_request_id',
      'if previous_item <> p_item_id then raise exception',
      'return (select balance from public.player_balances where player_id = p_player_id)',
      'where player_id = p_player_id and item_id = p_item_id',
      "raise exception 'boutique item already owned'",
      "public.apply_ledger_entry( p_player_id, -p_price, 'boutique', 'boutique:' || p_player_id::text || ':' || p_item_id",
      "if new_balance < p_keep then raise exception 'boutique keeps a seat'",
      'insert into public.player_boutique_items',
      'return new_balance',
    ]
    let last = -1
    for (const step of steps) {
      const position = buy.indexOf(step)
      expect(position, step).toBeGreaterThan(last)
      last = position
    }
    expect(sql.match(/public\.apply_ledger_entry\(/g)).toHaveLength(1)
    expect(sql).not.toMatch(
      /on conflict|exception when|table_seatings|insert into public\.chip_ledger/i,
    )
    expect(migration('20261110150000_erased_players_hold_no_chips')).toContain(
      "if current_balance + p_delta < 0 then raise exception 'insufficient balance'",
    )
  })

  it('checks ownership before changing only the matching slot', () => {
    expect(body('public.buy_boutique_item')).toContain(
      'if p_keep is null or p_keep not in (0, 50000)',
    )
    expect(body('public.list_boutique_items')).toContain(
      'select i.item_id, i.equipped, i.acquired_at',
    )
    expect(sql).toContain("check (not equipped or slot <> 'emote')")
    expect(body('public.rest_boutique_item')).toContain(
      "set equipped = false where player_id = p_player_id and item_id = p_item_id and slot <> 'emote'; return found;",
    )
    const wear = body('public.wear_boutique_item')
    expect(sql).toContain('on public.player_boutique_items (player_id, slot) where equipped')
    expect(wear).toContain(
      "where player_id = p_player_id and item_id = p_item_id; if not found or item_slot = 'emote' then return false",
    )
    expect(wear).toContain(
      'set equipped = false where player_id = p_player_id and slot = item_slot',
    )
    expect(wear).toContain(
      'set equipped = true where player_id = p_player_id and item_id = p_item_id',
    )
  })
})
