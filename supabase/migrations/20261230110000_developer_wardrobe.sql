-- The developer has everything the shop sells, given and not bought: no chips move, and the
-- pieces are worn and put away like anybody's.
create function public.give_developer_boutique(p_player_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The account itself is asked, not whoever is calling.
  if not exists (
    select 1 from auth.users
    where id = p_player_id
      and not coalesce(is_anonymous, false)
      and raw_app_meta_data ->> 'river_role' = 'developer'
  ) then
    raise exception 'not a developer';
  end if;
  perform private.lock_boutique_player(p_player_id);
  insert into public.player_boutique_items (player_id, item_id, slot, request_id)
  select p_player_id, item_id, slot, 'given-' || item_id from private.boutique_catalogue
  on conflict do nothing;
end;
$$;

revoke all on function public.give_developer_boutique(uuid) from public, anon, authenticated;
grant execute on function public.give_developer_boutique(uuid) to service_role;
