-- Check the server's quote before taking any chips.
create table private.boutique_catalogue (
  item_id text primary key check (char_length(item_id) between 1 and 64),
  slot text not null check (slot in ('outfit', 'wrist', 'hand', 'neck', 'table-item', 'emote')),
  price bigint not null check (price > 0)
);

revoke all on table private.boutique_catalogue from public, anon, authenticated;

insert into private.boutique_catalogue (item_id, slot, price) values
  ('suit-lost-luggage', 'outfit', 5000),
  ('suit-commuter', 'outfit', 30000),
  ('suit-dining-car', 'outfit', 75000),
  ('suit-chairman', 'outfit', 180000),
  ('suit-last-word', 'outfit', 500000),
  ('dress-nocturne', 'outfit', 190000),
  ('wrist-stationmaster', 'wrist', 8000),
  ('wrist-moonphase', 'wrist', 160000),
  ('hand-signet', 'hand', 25000),
  ('neck-white-silk', 'neck', 65000),
  ('item-cigarette', 'table-item', 5000),
  ('item-bourbon', 'table-item', 10000),
  ('item-pocket-watch', 'table-item', 70000),
  ('item-mirror', 'table-item', 220000),
  ('item-pistol', 'table-item', 600000),
  ('emote-finger-guns', 'emote', 8000),
  ('emote-shrug', 'emote', 8000),
  ('emote-hat', 'emote', 22000),
  ('emote-applause', 'emote', 30000),
  ('emote-brush', 'emote', 65000);

-- Erasure keeps the player row for the ledger but deletes the sign-in account.
create table public.player_boutique_items (
  player_id uuid not null references public.players (id) on delete cascade,
  item_id text not null,
  slot text not null,
  equipped boolean not null default false check (not equipped or slot <> 'emote'),
  acquired_at timestamptz not null default now(),
  request_id text not null check (request_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  primary key (player_id, item_id),
  unique (player_id, request_id),
  foreign key (player_id) references auth.users (id) on delete cascade
);

create unique index player_boutique_items_slot_idx
  on public.player_boutique_items (player_id, slot) where equipped;

alter table public.player_boutique_items enable row level security;
revoke all on table public.player_boutique_items from public, anon, authenticated, service_role;
grant select on table public.player_boutique_items to authenticated, service_role;
create policy player_boutique_items_select_own on public.player_boutique_items
  for select to authenticated using ((select auth.uid()) = player_id);

create or replace function private.lock_boutique_player(p_player_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  erased timestamptz;
begin
  select erased_at into erased from public.players where id = p_player_id for update;
  if not found or erased is not null then
    raise exception 'boutique unavailable';
  end if;
  if exists (select 1 from public.player_bans where player_id = p_player_id) then
    raise exception 'boutique unavailable';
  end if;
end;
$$;

revoke all on function private.lock_boutique_player(uuid) from public, anon, authenticated;

create or replace function public.buy_boutique_item(
  p_player_id uuid,
  p_item_id text,
  p_price bigint,
  p_request_id text,
  p_keep bigint
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  item_slot text;
  previous_item text;
  new_balance bigint;
begin
  perform private.lock_boutique_player(p_player_id);

  if p_keep is null or p_keep not in (0, 50000) then
    raise exception 'invalid boutique floor';
  end if;

  select slot into item_slot from private.boutique_catalogue
  where item_id = p_item_id and price = p_price;
  if not found then
    raise exception 'invalid boutique quote';
  end if;

  select item_id into previous_item from public.player_boutique_items
  where player_id = p_player_id and request_id = p_request_id;
  if found then
    if previous_item <> p_item_id then
      raise exception 'boutique request reused';
    end if;
    -- A lost reply may be retried after other chips have moved.
    return (select balance from public.player_balances where player_id = p_player_id);
  end if;
  if exists (
    select 1 from public.player_boutique_items
    where player_id = p_player_id and item_id = p_item_id
  ) then
    raise exception 'boutique item already owned';
  end if;

  -- Buy-ins are already debited. Only the balance left in the ledger can be spent.
  new_balance := public.apply_ledger_entry(
    p_player_id, -p_price, 'boutique', 'boutique:' || p_player_id::text || ':' || p_item_id
  );
  if new_balance < p_keep then
    raise exception 'boutique keeps a seat';
  end if;
  insert into public.player_boutique_items (player_id, item_id, slot, request_id)
  values (p_player_id, p_item_id, item_slot, p_request_id);

  return new_balance;
end;
$$;

create or replace function public.wear_boutique_item(p_player_id uuid, p_item_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  item_slot text;
begin
  perform private.lock_boutique_player(p_player_id);

  select slot into item_slot from public.player_boutique_items
  where player_id = p_player_id and item_id = p_item_id;
  if not found or item_slot = 'emote' then
    return false;
  end if;

  update public.player_boutique_items set equipped = false
  where player_id = p_player_id and slot = item_slot and equipped and item_id <> p_item_id;
  update public.player_boutique_items set equipped = true
  where player_id = p_player_id and item_id = p_item_id;
  return true;
end;
$$;

create or replace function public.rest_boutique_item(p_player_id uuid, p_item_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.lock_boutique_player(p_player_id);
  update public.player_boutique_items set equipped = false
  where player_id = p_player_id and item_id = p_item_id and slot <> 'emote';
  return found;
end;
$$;

create or replace function public.list_boutique_items(p_player_id uuid)
returns table (item_id text, equipped boolean, acquired_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.lock_boutique_player(p_player_id);
  return query
    select i.item_id, i.equipped, i.acquired_at from public.player_boutique_items i
    where i.player_id = p_player_id order by i.item_id;
end;
$$;

revoke all on function public.buy_boutique_item(uuid, text, bigint, text, bigint) from public, anon, authenticated;
revoke all on function public.wear_boutique_item(uuid, text) from public, anon, authenticated;
revoke all on function public.rest_boutique_item(uuid, text) from public, anon, authenticated;
revoke all on function public.list_boutique_items(uuid) from public, anon, authenticated;
grant execute on function public.buy_boutique_item(uuid, text, bigint, text, bigint) to service_role;
grant execute on function public.wear_boutique_item(uuid, text) to service_role;
grant execute on function public.rest_boutique_item(uuid, text) to service_role;
grant execute on function public.list_boutique_items(uuid) to service_role;
