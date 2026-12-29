-- Reports one player makes of another at a table: who, about whom, where, why, and the last
-- few lines the reported player said there as the server heard them. The server writes a row
-- with the service role and nobody else can read one. A player cannot see the reports made
-- about them, or learn that there are any.

create table public.player_reports (
  id bigint generated always as identity primary key,
  -- Null once whoever made the report has been erased.
  reporter uuid references public.players (id) on delete set null,
  reported_player uuid references public.players (id) on delete cascade,
  -- One of the house's players, which has no account to point at.
  reported_bot text check (reported_bot ~ '^bot:.{1,60}$'),
  table_id text not null check (char_length(table_id) between 1 and 64),
  reason text not null check (reason in ('abuse', 'threats', 'spam', 'cheating', 'other')),
  note text check (char_length(note) between 1 and 300),
  lines jsonb not null default '[]'::jsonb
    check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) <= 10),
  created_at timestamptz not null default now(),
  check (num_nonnulls(reported_player, reported_bot) = 1),
  check (reporter <> reported_player)
);

create index player_reports_reported_idx
  on public.player_reports (reported_player, created_at desc);
create index player_reports_reporter_idx on public.player_reports (reporter);

alter table public.player_reports enable row level security;

-- A report is written, read and thrown away, and never rewritten.
revoke all on table public.player_reports from public, anon, authenticated, service_role;
grant select, insert, delete on table public.player_reports to service_role;

-- Erasure, as it was, and now the reports too. Those about the player go, with the words of
-- theirs they hold. Those they made stay, because they are about somebody else, without the
-- player's id or anything they wrote.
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
