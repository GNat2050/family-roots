-- =============================================================================
-- רבעיות השושלת — 07: delete profile photo; keep avatar files safe from album deletes
-- A selfie upload also posts an 'auto' album snapshot that points at the SAME storage file
-- (see _participants_before_write), so file deletion must respect both uses.
-- =============================================================================

-- Fix: deleting an album post must not delete a file that is still someone's profile photo.
-- Same behaviour as 06 otherwise (author or master; photo award revoked).
create or replace function public.delete_moment(p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me participants; s snapshots; v_points int; v_file text;
begin
  select * into me from participants where auth_uid = auth.uid();
  if not found then raise exception 'NOT_REGISTERED'; end if;

  select * into s from snapshots where id = p_id for update;
  if not found then raise exception 'MOMENT_NOT_FOUND'; end if;
  if s.author_id is distinct from me.id and me.role <> 'master' then raise exception 'NOT_YOURS'; end if;

  delete from points_ledger
   where participant_id = s.author_id and award_key = 'photo:' || s.id
  returning points into v_points;
  if v_points is not null then
    update participants set score = score - v_points where id = s.author_id;
  end if;

  delete from snapshots where id = s.id;

  if s.author_id is distinct from me.id then
    insert into audit_log(actor, action)
    values (me.first_name || ' ' || me.last_name, 'מחק/ה תמונה מהאלבום: ' || left(s.caption, 60) || ' (' || s.author_label || ')');
  end if;

  -- Only hand the file back for removal if nothing else still shows it
  v_file := s.image_path;
  if v_file is not null and (
       exists (select 1 from participants where avatar_path = v_file)
    or exists (select 1 from snapshots where image_path = v_file)) then
    v_file := null;
  end if;

  return json_build_object('image_path', v_file, 'points', coalesce(v_points, 0));
end $$;

-- Removes the caller's profile photo and the album post(s) that show the same file.
-- The one-time selfie award (20) is kept: it can't be earned twice, so nothing to farm.
create or replace function public.delete_avatar() returns json
language plpgsql security definer set search_path = public as $$
declare me participants; v_path text;
begin
  select * into me from participants where auth_uid = auth.uid() for update;
  if not found then raise exception 'NOT_REGISTERED'; end if;
  v_path := me.avatar_path;
  if v_path is null then return json_build_object('image_path', null); end if;

  update participants set avatar_path = null where id = me.id;
  delete from snapshots where image_path = v_path and author_id = me.id;

  return json_build_object('image_path', v_path);
end $$;

revoke execute on function public.delete_avatar() from public, anon;
grant  execute on function public.delete_avatar() to authenticated;
-- delete_moment keeps its 06 grants (create or replace preserves them)
