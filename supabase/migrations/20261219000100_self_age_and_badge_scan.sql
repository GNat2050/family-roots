-- =============================================================================
-- רבעיות השושלת — 10: players change their own age; printed badges count as scans
-- =============================================================================

-- A player corrects their own age. Minor protections (consent < 18, preset-only chat and
-- no social links < social_min_age) hang on age, so the safe direction is always allowed:
--   * adults (18+) may set any age;
--   * anyone may LOWER their age (more protection);
--   * a minor may not RAISE their age – that goes through a tribe lead / the master
--     (admin_upsert_participant), so a child can't switch off their own protections.
-- Crossing below 18 clears parental consent, so the consent screen shows on next load.
-- Social links are cleared below social_min_age by _participants_before_write as before.
create or replace function public.set_my_age(p_age int) returns json
language plpgsql security definer set search_path = public as $$
declare me participants; v_old int;
begin
  select * into me from participants where auth_uid = auth.uid() for update;
  if not found then raise exception 'NOT_REGISTERED'; end if;
  if p_age is null or p_age not between 1 and 120 then raise exception 'BAD_AGE'; end if;

  v_old := me.age;
  if p_age = v_old then
    return json_build_object('age', v_old, 'needs_consent', v_old < 18 and me.parental_consent_at is null);
  end if;
  if v_old < 18 and p_age > v_old then raise exception 'AGE_NEEDS_ADMIN'; end if;

  update participants
     set age = p_age,
         parental_consent_at = case when p_age < 18 and v_old >= 18 then null else parental_consent_at end
   where id = me.id
  returning * into me;

  insert into audit_log(actor, action)
  values (me.first_name || ' ' || me.last_name, 'עדכן/ה גיל: ' || v_old || ' → ' || p_age);

  return json_build_object('age', me.age, 'needs_consent', me.age < 18 and me.parental_consent_at is null);
end $$;

-- Printed badges carry a #join/<code> QR (so a fresh phone can log in with one scan).
-- When an already logged-in player scans someone's badge, treat it as a normal scan of the
-- badge owner instead of switching this phone to that person's profile.
create or replace function public.scan_by_code(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare me participants; v_target uuid; r json;
begin
  select * into me from participants where auth_uid = auth.uid();
  if not found then raise exception 'NOT_REGISTERED'; end if;

  select participant_id into v_target from invites
   where code = upper(btrim(coalesce(p_code, ''))) and kind = 'participant';
  if v_target is null then raise exception 'UNKNOWN_PARTICIPANT'; end if;
  if v_target = me.id then return json_build_object('self', true, 'target_id', v_target); end if;

  r := scan_participant(v_target);
  return (r::jsonb || jsonb_build_object('self', false, 'target_id', v_target))::json;
end $$;

revoke execute on function public.set_my_age(int)     from public, anon;
revoke execute on function public.scan_by_code(text)  from public, anon;
grant  execute on function public.set_my_age(int)     to authenticated;
grant  execute on function public.scan_by_code(text)  to authenticated;
