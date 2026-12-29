-- How each player stands against River's two bots, Midas and Nyx, over the hands they
-- played heads-up. A hand record is trimmed to the newest 2,000 hands; this is a running
-- total, so it is added to as each hand is saved and nothing is taken off again.

create table public.house_records (
  player_id uuid not null references public.players (id) on delete cascade,
  bot text not null check (bot in ('midas', 'nyx')),
  hands integer not null check (hands > 0),
  -- In big blinds, each hand at its own stake, so tables of every size add up.
  net_big_blinds numeric not null,
  last_played_at timestamptz not null,
  primary key (player_id, bot)
);

create index house_records_board_idx on public.house_records (bot, net_big_blinds desc);

alter table public.house_records enable row level security;
revoke all on table public.house_records from public, anon, authenticated, service_role;
grant select on table public.house_records to authenticated, service_role;

create policy "a player reads their own standing"
  on public.house_records
  for select
  to authenticated
  using ((select auth.uid()) = player_id);

-- Which bot a saved hand was played against, or null when it was not one of the two alone.
create or replace function private.house_bot_of(p_record jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(p_record -> 'seats') is distinct from 'array' then null
    when jsonb_array_length(p_record -> 'seats') <> 2 then null
    when p_record -> 'seats' @> '[{"playerId": "bot:midas"}]' then 'midas'
    when p_record -> 'seats' @> '[{"playerId": "bot:nell"}]' then 'nyx'
  end
$$;

create or replace function private.count_house_hand()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bot text := private.house_bot_of(new.record);
begin
  if v_bot is null then
    return null;
  end if;
  insert into public.house_records as kept (player_id, bot, hands, net_big_blinds, last_played_at)
  values (new.player_id, v_bot, 1, new.net_chips::numeric / new.big_blind, new.played_at)
  on conflict (player_id, bot) do update
  set
    hands = kept.hands + 1,
    net_big_blinds = kept.net_big_blinds + excluded.net_big_blinds,
    last_played_at = greatest(kept.last_played_at, excluded.last_played_at);
  return null;
end;
$$;

revoke all on function private.house_bot_of(jsonb) from public, anon, authenticated;
revoke all on function private.count_house_hand() from public, anon, authenticated;

-- A hand sent twice is left out by its primary key, and a row left out fires no trigger.
create trigger player_hands_count_house
  after insert on public.player_hands
  for each row
  execute function private.count_house_hand();

-- The hands already saved.
insert into public.house_records (player_id, bot, hands, net_big_blinds, last_played_at)
select player_id, bot, count(*), sum(net_chips::numeric / big_blind), max(played_at)
from (
  select *, private.house_bot_of(record) as bot from public.player_hands
) as saved
where bot is not null
group by player_id, bot;

-- The public board: for each bot, how it stands against everybody, and the members who have
-- played it for long enough, best first. Only somebody who chose their name is named. A guest
-- counts towards the total and is never listed.
create or replace function public.house_board(p_least_hands integer, p_most_rows integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_agg(
    jsonb_build_object(
      'bot', bots.bot,
      'people', (select count(*) from public.house_records r where r.bot = bots.bot),
      'hands', (select coalesce(sum(r.hands), 0) from public.house_records r where r.bot = bots.bot),
      'net', (
        select coalesce(round(-sum(r.net_big_blinds), 1), 0)
        from public.house_records r
        where r.bot = bots.bot
      ),
      'rows', (
        select coalesce(jsonb_agg(
          jsonb_build_object('name', best.display_name, 'hands', best.hands, 'net', best.net)
          order by best.net desc, best.hands desc, best.display_name
        ), '[]'::jsonb)
        from (
          select p.display_name, r.hands, round(r.net_big_blinds, 1) as net
          from public.house_records r
          join public.players p on p.id = r.player_id
          where r.bot = bots.bot
            and r.hands >= p_least_hands
            and p.name_claimed_at is not null
            and p.erased_at is null
          order by r.net_big_blinds desc, r.hands desc, p.display_name
          limit p_most_rows
        ) as best
      )
    )
    order by bots.place
  )
  from (values ('midas', 1), ('nyx', 2)) as bots (bot, place)
$$;

revoke all on function public.house_board(integer, integer) from public, anon, authenticated;
grant execute on function public.house_board(integer, integer) to service_role;
