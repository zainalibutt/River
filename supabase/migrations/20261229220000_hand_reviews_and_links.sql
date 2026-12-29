-- Going back over a hand, and showing one to somebody.

alter table public.player_hands
  -- The cards everybody at the table was shown at the end, by seat. Never a hand that was mucked.
  add column shown jsonb check (shown is null or jsonb_typeof(shown) = 'object'),
  -- What the solver would have done at each of this player's decisions, once they have asked.
  add column review jsonb check (review is null or jsonb_typeof(review) = 'object');

-- A hand is still never rewritten. Only the answer kept beside it is.
grant update (review) on table public.player_hands to service_role;

-- A hand somebody made a link to. It is a copy: the names as they were, the cards its owner
-- held and the cards that were shown, and nothing else about anybody. Whoever has the link can
-- read it, through the server, until its owner takes it down.
create table public.shared_hands (
  id text primary key
    default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20)
    check (id ~ '^[0-9a-f]{20}$'),
  owner uuid not null references public.players (id) on delete cascade,
  hand_id text not null check (char_length(hand_id) between 1 and 200),
  hand jsonb not null check (jsonb_typeof(hand) = 'object'),
  -- Everybody in it with an account, so that erasing any one of them takes it down.
  people uuid[] not null,
  created_at timestamptz not null default now(),
  unique (owner, hand_id)
);

create index shared_hands_people_idx on public.shared_hands using gin (people);

alter table public.shared_hands enable row level security;
revoke all on table public.shared_hands from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.shared_hands to service_role;
-- Enough for a player to see which of their own hands have a link, and nobody else's.
grant select (id, owner, hand_id, created_at) on table public.shared_hands to authenticated;

create policy "a player sees their own links"
  on public.shared_hands
  for select
  to authenticated
  using ((select auth.uid()) = owner);

-- Erasure, as it was, and now the standings against the house and the shared hands too.
create or replace function public.erase_player(p_player_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The same lock every ledger entry takes, so nothing lands mid-erasure.
  perform 1 from public.players where id = p_player_id for update;
  if not found then
    raise exception 'unknown player';
  end if;
  -- A seat still open holds chips a table has not paid back yet.
  if exists (
    select 1 from public.table_seatings where player_id = p_player_id and closed_at is null
  ) then
    raise exception 'the player still has an open seat; erase once it has settled';
  end if;

  delete from public.shared_hands where owner = p_player_id or people @> array[p_player_id];
  delete from public.house_records where player_id = p_player_id;
  delete from public.player_hands where player_id = p_player_id;
  delete from public.friend_requests where from_player = p_player_id or to_player = p_player_id;
  delete from public.friendships where player_a = p_player_id or player_b = p_player_id;
  delete from public.player_blocks where blocker = p_player_id or blocked = p_player_id;
  delete from public.table_invites where from_player = p_player_id or to_player = p_player_id;
  delete from public.player_reports where reported_player = p_player_id;
  update public.player_reports set reporter = null, note = null where reporter = p_player_id;
  -- The bot API's keys arrived in a later migration than some databases have.
  if to_regclass('public.bot_api_keys') is not null then
    execute 'delete from public.bot_api_keys where player_id = $1' using p_player_id;
  end if;
  delete from public.player_table_items where player_id = p_player_id;
  delete from public.player_cosmetics where player_id = p_player_id;
  delete from public.bot_opponent_observations where player_id = p_player_id;
  delete from public.bot_opponent_checkpoints where player_id = p_player_id;
  delete from public.table_seatings where player_id = p_player_id;

  -- A name of the shape every name has, and free, that says nothing.
  update public.players
  set
    display_name = 'Erased_' || substr(md5(gen_random_uuid()::text), 1, 12),
    name_claimed_at = null,
    erased_at = now()
  where id = p_player_id;

  delete from auth.users where id = p_player_id;
end;
$$;

revoke all on function public.erase_player(uuid) from public, anon, authenticated;
grant execute on function public.erase_player(uuid) to service_role;
