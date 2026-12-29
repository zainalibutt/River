-- A player whose seat was given up partway through a hand, after their connection dropped,
-- was recorded as losing every chip they had with them. The chips themselves were always
-- paid back; only the record of the hand was wrong.
--
-- What a hand's players win and lose comes to nothing, so where it does not, and one seat is
-- down everything it sat down with, that seat's true result is what balances the others.

create temporary table hands_put_right on commit drop as
select
  hands.player_id,
  hands.hand_id,
  hands.big_blind,
  hands.net_chips as was,
  mine.place,
  private.house_bot_of(hands.record) as bot,
  (hands.net_chips - totals.total)::bigint as net_chips
from public.player_hands as hands
cross join lateral (
  select sum((entry ->> 'delta')::bigint) as total
  from jsonb_array_elements(hands.record -> 'results') as entry
) as totals
cross join lateral (
  select entry.place - 1 as place
  from jsonb_array_elements(hands.record -> 'seats') as seat
  join jsonb_array_elements(hands.record -> 'results') with ordinality as entry (result, place)
    on entry.result -> 'seat' = seat -> 'seat'
  where seat ->> 'playerId' = hands.player_id::text
    and (entry.result ->> 'delta')::bigint = -(seat ->> 'startingStack')::bigint
) as mine
where totals.total < 0
  -- Two people gone from the same hand leave nothing to tell their results apart by.
  and (
    select count(*)
    from jsonb_array_elements(hands.record -> 'seats') as seat
    where seat ->> 'playerId' not like 'bot:%'
  ) = 1;

update public.player_hands as hands
set
  net_chips = fixed.net_chips,
  record = jsonb_set(
    hands.record,
    array['results', fixed.place::text, 'delta'],
    to_jsonb(fixed.net_chips)
  )
from hands_put_right as fixed
where hands.player_id = fixed.player_id and hands.hand_id = fixed.hand_id;

update public.house_records as standing
set net_big_blinds = standing.net_big_blinds + fixed.owed
from (
  select player_id, bot, sum((net_chips - was)::numeric / big_blind) as owed
  from hands_put_right
  where bot is not null
  group by player_id, bot
) as fixed
where standing.player_id = fixed.player_id and standing.bot = fixed.bot;
