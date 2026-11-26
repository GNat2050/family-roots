-- =============================================================================
-- רבעיות השושלת — 06: delete an album photo (author, or master for moderation)
-- =============================================================================

-- Deletes the snapshot row and revokes its photo award, so points only count for photos that
-- stay in the album (no upload-5-then-delete farming) and the 5-photo cap slot is freed.
-- Returns the storage path; the client removes the file (Supabase blocks deleting
-- storage.objects from SQL), allowed by the photos_delete_* policies below.
create or replace function public.delete_moment(p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me participants; s snapshots; v_points int;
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

  return json_build_object('image_path', s.image_path, 'points', coalesce(v_points, 0));
end $$;

revoke execute on function public.delete_moment(uuid) from public, anon;
grant  execute on function public.delete_moment(uuid) to authenticated;

-- Storage: a player deletes files in their own folder; the master may delete any album file.
create policy photos_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = public.me_id()::text);

create policy photos_delete_master on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and public.is_master());
