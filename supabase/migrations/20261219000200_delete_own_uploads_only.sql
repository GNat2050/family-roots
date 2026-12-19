-- =============================================================================
-- רבעיות השושלת — 11: players delete only photos they uploaded
-- Same as 07's delete_moment, plus: a non-master may delete only their own uploads
-- (kind 'guest' = album, 'screen' = hall screen). Automatic game moments ('auto') are
-- removed by the master only; a player removes their selfie post via delete_avatar().
-- =============================================================================

create or replace function public.delete_moment(p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me participants; s snapshots; v_points int; v_file text;
begin
  select * into me from participants where auth_uid = auth.uid();
  if not found then raise exception 'NOT_REGISTERED'; end if;

  select * into s from snapshots where id = p_id for update;
  if not found then raise exception 'MOMENT_NOT_FOUND'; end if;
  if me.role <> 'master' and (s.author_id is distinct from me.id or s.kind not in ('guest', 'screen')) then
    raise exception 'NOT_YOURS';
  end if;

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
-- create or replace keeps the existing grants (authenticated only)
