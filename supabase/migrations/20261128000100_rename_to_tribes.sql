-- =============================================================================
-- רבעיות השושלת — 08: terminology "פלג" → "שבט"
-- The three functions below are copied verbatim from 02_functions; only the user-facing
-- text changed (feed messages, chat preset, round banner). Logic and grants are unchanged.
-- The send_message preset must stay in sync with PRESETS in web/js/views/match.js.
-- =============================================================================

create or replace function public.scan_participant(p_target uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me participants; t participants; is_foreign boolean; pts int; is_new boolean;
begin
  select * into me from participants where auth_uid = auth.uid();
  if not found then raise exception 'NOT_REGISTERED'; end if;
  if p_target = me.id then raise exception 'SELF_SCAN'; end if;
  select * into t from participants where id = p_target;
  if not found then raise exception 'UNKNOWN_PARTICIPANT'; end if;

  is_foreign := t.branch_id <> me.branch_id;
  pts := case when is_foreign then 50 else 20 end;

  insert into scans(scanner_id, target_id) values (me.id, t.id) on conflict do nothing;
  is_new := found;

  if is_new then
    perform _award(me.id, pts, 'scan:' || t.id, 'סריקת QR');
    if is_foreign then
      insert into feed(message) values ('🌉 גשר בין-שבטי! ' || me.first_name || ' (' || _bshort(me.branch_id)
        || ') סרק/ה את ' || t.first_name || ' (' || _bshort(t.branch_id) || ') (+50 נק׳)');
    else
      insert into feed(message) values ('📲 ' || me.first_name || ' התחבר/ה עם ' || t.first_name || ' (+20 נק׳)');
    end if;
  end if;

  return json_build_object('is_new', is_new, 'is_foreign', is_foreign,
                           'points', case when is_new then pts else 0 end);
end $$;

create or replace function public.send_message(p_to uuid, p_body text default null, p_preset int default null)
returns json
language plpgsql security definer set search_path = public as $$
declare me participants; t participants; s event_settings; v_body text; n int;
begin
  select * into me from participants where auth_uid = auth.uid();
  if not found then raise exception 'NOT_REGISTERED'; end if;
  select * into t from participants where id = p_to;
  if not found or t.id = me.id then raise exception 'UNKNOWN_PARTICIPANT'; end if;
  select * into s from event_settings where id = 1;

  select count(*) into n from messages where sender_id = me.id and created_at > now() - interval '10 seconds';
  if n >= 5 then raise exception 'SLOW_DOWN'; end if;

  if p_preset is not null then
    v_body := case p_preset
      when 0 then 'היי ' || t.first_name || '! מה הסיפור הכי מצחיק שלך מהשבט שלכם?'
      when 1 then 'ראיתי שכתבת על ' || coalesce(t.hobbies[1], 'התחביבים שלך') || ' – ספר/י לי עוד!'
      when 2 then 'איפה נפגשים ליד שולחן הרבעיות?'
      when 3 then 'נשמח להיפגש בהפסקה! 🙂'
      else null end;
    if v_body is null then raise exception 'BAD_PRESET'; end if;
  else
    if me.age < s.social_min_age or t.age < s.social_min_age then raise exception 'PRESET_ONLY'; end if;
    v_body := left(btrim(coalesce(p_body, '')), 500);
    if v_body = '' then raise exception 'EMPTY_MESSAGE'; end if;
  end if;

  insert into messages(sender_id, recipient_id, body) values (me.id, t.id, v_body);
  perform _award(me.id, 5, 'chat:' || t.id, 'פתיחת שיחה');
  return json_build_object('ok', true);
end $$;

create or replace function public.admin_start_round(p_duration int, p_max_per_branch int, p_table_size int)
returns json
language plpgsql security definer set search_path = public as $$
declare me participants; s event_settings; n int; n_tables int; r record; v_table int;
begin
  select * into me from _require_master();

  update event_settings set
    round_number = round_number + 1,
    round_duration_min = p_duration,
    max_per_branch_per_table = p_max_per_branch,
    table_size = p_table_size,
    round_active = true,
    round_ends_at = now() + make_interval(mins => p_duration),
    updated_at = now()
  where id = 1
  returning * into s;

  select count(*) into n from participants where auth_uid is not null;
  n_tables := greatest(1, ceil(n::numeric / s.table_size)::int);

  for r in select id, branch_id from participants where auth_uid is not null order by random() loop
    select q.tno into v_table from (
      select g.tno,
             count(ta.participant_id) filter (where p.branch_id = r.branch_id) as same_branch,
             count(ta.participant_id) as total
        from generate_series(1, n_tables) as g(tno)
        left join table_assignments ta on ta.round_number = s.round_number and ta.table_no = g.tno
        left join participants p on p.id = ta.participant_id
       group by g.tno
    ) q
    order by (q.same_branch >= s.max_per_branch_per_table), q.total, random()
    limit 1;
    insert into table_assignments(round_number, participant_id, table_no) values (s.round_number, r.id, v_table);
  end loop;

  insert into feed(message) values ('🔔 סבב #' || s.round_number || ' הוזנק! ' || p_duration || ' דקות • '
                                    || n_tables || ' שולחנות • עד ' || p_max_per_branch || ' נציגים לשבט בשולחן');
  insert into audit_log(actor, action) values (me.first_name, 'הזניק/ה סבב #' || s.round_number);
  return json_build_object('round', s.round_number, 'tables', n_tables, 'players', n);
end $$;

-- Existing tribe names: swap the word only where it appears, so names already customised
-- in the admin screen are left as they are.
update public.branches set name = replace(name, 'פלג', 'שבט'), short = replace(short, 'פלג', 'שבט')
 where name like '%פלג%' or short like '%פלג%';
