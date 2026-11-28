-- =============================================================================
-- רבעיות השושלת — 09: photos for the hall screen (random slideshow pool)
-- Stored as snapshots kind='screen': same private bucket, RLS, realtime and delete_moment
-- as the album, but kept out of the album and worth no points (nothing to farm).
-- =============================================================================

alter table public.snapshots drop constraint if exists snapshots_kind_check;
alter table public.snapshots add constraint snapshots_kind_check check (kind in ('auto', 'guest', 'screen'));

create or replace function public.add_screen_photo(p_image_path text, p_caption text) returns json
language plpgsql security definer set search_path = public as $$
declare me participants; v_id uuid; n int;
begin
  select * into me from participants where auth_uid = auth.uid();
  if not found then raise exception 'NOT_REGISTERED'; end if;
  if p_image_path is null or not starts_with(p_image_path, me.id::text || '/') then raise exception 'BAD_PATH'; end if;

  -- Cap per person so one phone can't flood the projector
  select count(*) into n from snapshots where author_id = me.id and kind = 'screen';
  if n >= 30 then raise exception 'SCREEN_LIMIT'; end if;

  insert into snapshots(kind, caption, image_path, author_id, author_label)
  values ('screen', left(btrim(coalesce(p_caption, '')), 200), p_image_path, me.id,
          me.first_name || ' ' || me.last_name || ' (' || _bshort(me.branch_id) || ')')
  returning id into v_id;
  return json_build_object('id', v_id);
end $$;

revoke execute on function public.add_screen_photo(text, text) from public, anon;
grant  execute on function public.add_screen_photo(text, text) to authenticated;
