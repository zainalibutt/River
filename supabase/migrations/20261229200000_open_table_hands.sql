-- A hand may now have been played at an open table, where anybody may sit down.
alter table public.player_hands drop constraint player_hands_room_kind_check;
alter table public.player_hands
  add constraint player_hands_room_kind_check check (room_kind in ('bots', 'private', 'open'));
