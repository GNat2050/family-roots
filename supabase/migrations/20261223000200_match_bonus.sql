-- =============================================================================
-- רבעיות השושלת — 15: bonus for finding your match during a matching round
-- match_hint() now also awards +50 the first time a player scans a suggested person in a live
-- round (award_key per round + pair, so it can't be farmed). Requires the scan to exist.
-- Same signature as 14, so its grants are kept.
-- =============================================================================

create or replace function public.match_hint(p_other uuid) returns json
language plpgsql volatile security definer set search_path = public as $$
declare me participants; t participants; r match_rounds; v_cats text[]; v_points int := 0;
begin
  select * into me from participants where auth_uid = auth.uid();
  if not found then raise exception 'NOT_REGISTERED'; end if;
  select * into r from match_rounds where not ended and ends_at > now() order by id desc limit 1;
  if not found then return json_build_object('active', false); end if;

  select categories into v_cats from match_suggestions
   where round_id = r.id
     and ((participant_id = me.id and other_id = p_other) or (participant_id = p_other and other_id = me.id))
   order by participant_id = me.id desc
   limit 1;
  if v_cats is null then return json_build_object('active', true, 'suggested', false, 'categories', '{}'::text[]); end if;

  -- Bonus only after a real scan of that person (scan_participant runs first in the app)
  if exists (select 1 from scans where scanner_id = me.id and target_id = p_other)
     and _award(me.id, 50, 'match:' || r.id || ':' || p_other, 'מציאת התאמה בסבב שידוכים') then
    v_points := 50;
    select * into t from participants where id = p_other;
    insert into feed(message) values ('🧩 ' || me.first_name || ' מצא/ה את ההתאמה: ' || t.first_name || '! (+50 נק׳)');
  end if;

  return json_build_object('active', true, 'suggested', true, 'categories', v_cats, 'points', v_points);
end $$;
