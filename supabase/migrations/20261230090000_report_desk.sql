-- Reports that somebody can work through: each is open until it is dealt with, and says how.
-- What was reported and what was said are still never rewritten.

alter table public.player_reports
  add column handled_at timestamptz,
  add column outcome text check (outcome in ('removed', 'name', 'nothing')),
  add constraint player_reports_handled_check check ((handled_at is null) = (outcome is null));

grant update (handled_at, outcome) on table public.player_reports to service_role;

create index player_reports_open_idx on public.player_reports (created_at) where handled_at is null;

-- A child at risk is a reason of its own, because it is the first one to be read.
alter table public.player_reports drop constraint player_reports_reason_check;
alter table public.player_reports add constraint player_reports_reason_check
  check (reason in ('abuse', 'threats', 'child', 'spam', 'cheating', 'other'));

-- Takes away a name nobody should have to read. The player gets one like a new player's, comes
-- off the leaderboard, which lists only chosen names, and may choose again.
create function public.take_player_name(p_player_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.players
  set display_name = private.generated_display_name(), name_claimed_at = null
  where id = p_player_id and erased_at is null;
$$;

revoke all on function public.take_player_name(uuid) from public, anon, authenticated;
grant execute on function public.take_player_name(uuid) to service_role;
