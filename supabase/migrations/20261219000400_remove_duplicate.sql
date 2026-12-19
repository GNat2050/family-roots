-- =============================================================================
-- רבעיות השושלת — 13: remove a duplicate participant (master only)
-- Only an idle copy can be removed: not linked to a phone, no points, and the same name as the
-- record that is kept. Cards held by the copy move to the kept record, so the deck stays whole.
-- Everything else of the copy (its invite code, table seat) goes with it (FK cascades).
-- =============================================================================

create or replace function public._name_key(p_first text, p_last text) returns text
language sql immutable set search_path = public as $$
  select lower(regexp_replace(coalesce(p_first, '') || coalesce(p_last, ''), '[[:space:]"׳''`-]', '', 'g'))
$$;

create or replace function public.admin_remove_duplicate(p_remove uuid, p_keep uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me participants; r participants; k participants; v_cards int;
begin
  select * into me from _require_master();
  if p_remove = p_keep then raise exception 'NOT_DUPLICATE'; end if;
  select * into r from participants where id = p_remove for update;
  select * into k from participants where id = p_keep for update;
  if r.id is null or k.id is null then raise exception 'NOT_FOUND'; end if;
  if _name_key(r.first_name, r.last_name) <> _name_key(k.first_name, k.last_name) then raise exception 'NOT_DUPLICATE'; end if;
  if r.auth_uid is not null or r.score <> 0 or r.role <> 'player' then raise exception 'DUP_ACTIVE'; end if;

  update cards set owner_id = k.id where owner_id = r.id;
  get diagnostics v_cards = row_count;
  delete from participants where id = r.id;

  insert into audit_log(actor, action)
  values (me.first_name || ' ' || me.last_name, 'הסיר/ה כפילות: ' || r.first_name || ' ' || r.last_name
          || case when v_cards > 0 then ' (' || v_cards || ' קלפים הועברו)' else '' end);
  return json_build_object('cards_moved', v_cards);
end $$;

revoke execute on function public._name_key(text, text) from public, anon, authenticated;
revoke execute on function public.admin_remove_duplicate(uuid, uuid) from public, anon;
grant  execute on function public.admin_remove_duplicate(uuid, uuid) to authenticated;
