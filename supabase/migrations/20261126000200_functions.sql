-- =============================================================================
-- רבעיות השושלת — 02: Functions (all game rules live here, not in the phone)
-- All RPCs are SECURITY DEFINER with a pinned search_path and identify the caller
-- only through auth.uid() — the client never sends "who I am".
-- =============================================================================

-- ---------- identity helpers (also used by RLS policies) ----------
create or replace function public.me_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from participants where auth_uid = auth.uid()
$$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from participants where auth_uid = auth.uid()
$$;

create or replace function public.my_branch() returns smallint
language sql stable security definer set search_path = public as $$
  select branch_id from participants where auth_uid = auth.uid()
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from participants where auth_uid = auth.uid())
      or exists (select 1 from viewers      where auth_uid = auth.uid())
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('master','branch_lead') from participants where auth_uid = auth.uid()), false)
$$;

create or replace function public.is_master() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'master' from participants where auth_uid = auth.uid()), false)
$$;

create or replace function public._bshort(p_branch smallint) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select short from branches where id = p_branch), '')
$$;

create or replace function public.server_now() returns timestamptz
language sql stable as $$ select now() $$;

-- 6-char code, alphabet without I/O/0/1 (32 symbols → byte % 32 is unbiased).
-- Uses gen_random_uuid() bytes 0..5 (fully random in v4) so no pgcrypto dependency.
create or replace function public.gen_invite_code() returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  a constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea; c text; i int;
begin
  loop
    b := uuid_send(gen_random_uuid());
    c := '';
    for i in 0..5 loop
      c := c || substr(a, 1 + (get_byte(b, i) % 32), 1);
    end loop;
    exit when not exists (select 1 from invites where code = c);
  end loop;
  return c;
end $$;

-- ---------- points ----------
-- Ledger insert only (no score update). Returns true if the award is new.
-- p_cap_prefix/p_cap limit how many awards of one kind a player can collect.
create or replace function public._ledger_insert(
  p_pid uuid, p_points int, p_key text, p_reason text,
  p_cap_prefix text default null, p_cap int default null
) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_cap_prefix is not null then
    select count(*) into n from points_ledger
     where participant_id = p_pid and starts_with(award_key, p_cap_prefix);
    if n >= p_cap then return false; end if;
  end if;
  insert into points_ledger(participant_id, points, award_key, reason)
  values (p_pid, p_points, p_key, p_reason)
  on conflict (participant_id, award_key) do nothing;
  return found;
end $$;

create or replace function public._award(
  p_pid uuid, p_points int, p_key text, p_reason text,
  p_cap_prefix text default null, p_cap int default null
) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not _ledger_insert(p_pid, p_points, p_key, p_reason, p_cap_prefix, p_cap) then
    return false;
  end if;
  update participants set score = score + p_points where id = p_pid;
  return true;
end $$;

-- ---------- participants: sanitize + profile awards ----------
-- BEFORE trigger: modifies NEW directly (updating the same row from inside would fail).
create or replace function public._participants_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s event_settings;
  h text; f text;
begin
  select * into s from event_settings where id = 1;

  -- Normalize arrays: trim, drop empty, cap count and item length
  new.hobbies := array(select left(btrim(v), 40)  from unnest(new.hobbies) with ordinality t(v, o)
                       where btrim(v) <> '' order by o limit 10);
  new.facts   := array(select left(btrim(v), 160) from unnest(new.facts)   with ordinality t(v, o)
                       where btrim(v) <> '' order by o limit 8);

  -- Social handles: Instagram charset only; hidden entirely for minors
  new.instagram := left(regexp_replace(new.instagram, '[^A-Za-z0-9._]', '', 'g'), 30);
  new.facebook  := left(btrim(new.facebook), 60);
  if new.age < coalesce(s.social_min_age, 16) then
    new.instagram := '';
    new.facebook  := '';
  end if;

  if new.sticker not in ('none','sheep','root','founder','bridge','junior') then
    new.sticker := 'none';
  end if;

  -- Avatar must live in the participant's own storage folder
  if new.avatar_path is not null and not starts_with(new.avatar_path, new.id::text || '/') then
    raise exception 'BAD_PATH';
  end if;

  -- Awards only when the player edits their own profile (not admin edits / inserts)
  if tg_op = 'UPDATE' and auth.uid() is not null and new.auth_uid = auth.uid() then
    foreach h in array new.hobbies loop
      if not exists (select 1 from unnest(old.hobbies) x where lower(x) = lower(h)) then
        if _ledger_insert(new.id, 15, 'hobby:' || lower(h), 'תחביב חדש', 'hobby:', 5) then
          new.score := new.score + 15;
          insert into feed(message) values ('✨ ' || new.first_name || ' הוסיף/ה תחביב: #' || h || ' (+15 נק׳)');
        end if;
      end if;
    end loop;

    foreach f in array new.facts loop
      if not (f = any (old.facts)) then
        if _ledger_insert(new.id, 15, 'fact:' || md5(lower(f)), 'עובדה מפתיעה', 'fact:', 5) then
          new.score := new.score + 15;
          insert into feed(message) values ('💡 ' || new.first_name || ' הוסיף/ה עובדה מפתיעה לכרטיס האישי');
        end if;
      end if;
    end loop;

    if new.avatar_path is distinct from old.avatar_path and new.avatar_path is not null then
      if _ledger_insert(new.id, 20, 'selfie', 'סלפי ראשון') then
        new.score := new.score + 20;
      end if;
      insert into snapshots(kind, caption, image_path, author_id, author_label)
      values ('auto', '📸 ' || new.first_name || ' (' || _bshort(new.branch_id) || ') העלה/תה סלפי חדש לתג!',
              new.avatar_path, new.id, 'Snapshot אוטומטי');
    end if;
  end if;

  return new;
end $$;

create trigger participants_before_write
before insert or update on public.participants
for each row execute function public._participants_before_write();

-- ---------- session ----------
create or replace function public.whoami() returns json
language plpgsql stable security definer set search_path = public as $$
declare p participants;
begin
  select * into p from participants where auth_uid = auth.uid();
  if found then
    return json_build_object('kind', 'participant', 'id', p.id,
      'needs_consent', p.age < 18 and p.parental_consent_at is null);
  end if;
  if exists (select 1 from viewers where auth_uid = auth.uid()) then
    return json_build_object('kind', 'viewer');
  end if;
  return json_build_object('kind', null);
end $$;

-- Binds the calling (anonymous) auth user to the invite's participant.
-- Re-claiming moves the binding to the new device (lost phone / cleared browser).
create or replace function public.claim_invite(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare inv invites; p participants;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;

  select * into inv from invites where code = upper(btrim(p_code)) for update;
  if not found then raise exception 'INVALID_CODE'; end if;

  if inv.kind = 'viewer' then
    insert into viewers(auth_uid, label) values (auth.uid(), inv.label)
    on conflict (auth_uid) do nothing;
    update invites set used_at = coalesce(used_at, now()) where code = inv.code;
    return json_build_object('kind', 'viewer');
  end if;

  update participants set auth_uid = null where auth_uid = auth.uid() and id <> inv.participant_id;
  update participants set auth_uid = auth.uid() where id = inv.participant_id returning * into p;
  update invites set used_at = now() where code = inv.code;
  insert into audit_log(actor, action) values (p.first_name || ' ' || p.last_name, 'התחבר/ה עם קוד אישי');

  return json_build_object('kind', 'participant', 'id', p.id,
    'needs_consent', p.age < 18 and p.parental_consent_at is null);
end $$;

create or replace function public.give_consent() returns void
language plpgsql security definer set search_path = public as $$
begin
  update participants set parental_consent_at = now()
   where auth_uid = auth.uid() and parental_consent_at is null;
end $$;

-- ---------- gameplay ----------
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
      insert into feed(message) values ('🌉 גשר בין-פלגי! ' || me.first_name || ' (' || _bshort(me.branch_id)
        || ') סרק/ה את ' || t.first_name || ' (' || _bshort(t.branch_id) || ') (+50 נק׳)');
    else
      insert into feed(message) values ('📲 ' || me.first_name || ' התחבר/ה עם ' || t.first_name || ' (+20 נק׳)');
    end if;
  end if;

  return json_build_object('is_new', is_new, 'is_foreign', is_foreign,
                           'points', case when is_new then pts else 0 end);
end $$;

create or replace function public.mark_met(p_other uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me participants; t participants; is_new boolean;
begin
  select * into me from participants where auth_uid = auth.uid();
  if not found then raise exception 'NOT_REGISTERED'; end if;
  select * into t from participants where id = p_other;
  if not found or t.id = me.id then raise exception 'UNKNOWN_PARTICIPANT'; end if;

  insert into meetings(participant_id, other_id) values (me.id, t.id) on conflict do nothing;
  is_new := found;
  if is_new then
    perform _award(me.id, 40, 'met:' || t.id, 'מפגש פנים אל פנים');
    insert into feed(message) values ('🤝 ' || me.first_name || ' ו-' || t.first_name || ' נפגשו פנים אל פנים (+40 נק׳)');
    insert into snapshots(kind, caption, image_path, author_id, author_label)
    values ('auto', '🤝 ' || me.first_name || ' (' || _bshort(me.branch_id) || ') ו-' || t.first_name
                    || ' (' || _bshort(t.branch_id) || ') נפגשו בכנס!', null, me.id, 'Snapshot אוטומטי');
  end if;
  return json_build_object('is_new', is_new, 'points', case when is_new then 40 else 0 end);
end $$;

-- Free text only between players who are both >= social_min_age; otherwise presets.
-- Preset text is built here so a client cannot smuggle free text as a "preset".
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
      when 0 then 'היי ' || t.first_name || '! מה הסיפור הכי מצחיק שלך מהפלג שלכם?'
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

create or replace function public.add_moment(p_image_path text, p_caption text) returns json
language plpgsql security definer set search_path = public as $$
declare me participants; v_caption text; v_id uuid; awarded boolean;
begin
  select * into me from participants where auth_uid = auth.uid();
  if not found then raise exception 'NOT_REGISTERED'; end if;
  if p_image_path is null or not starts_with(p_image_path, me.id::text || '/') then raise exception 'BAD_PATH'; end if;

  v_caption := left(coalesce(nullif(btrim(p_caption), ''), 'רגע בלתי נשכח מהכנס! 🎉'), 200);
  insert into snapshots(kind, caption, image_path, author_id, author_label)
  values ('guest', v_caption, p_image_path, me.id,
          me.first_name || ' ' || me.last_name || ' (' || _bshort(me.branch_id) || ')')
  returning id into v_id;

  awarded := _award(me.id, 25, 'photo:' || v_id, 'תמונה לאלבום', 'photo:', 5);
  insert into feed(message) values ('📸 ' || me.first_name || ' העלה/תה תמונה חדשה לאלבום');
  return json_build_object('id', v_id, 'points', case when awarded then 25 else 0 end);
end $$;

-- The core mechanic. Row lock on the card serializes concurrent requests for it.
-- Points are awarded once per (player, card) and once per (player, series quartet),
-- so passing a card back and forth earns nothing.
create or replace function public.request_card(p_card_id uuid, p_reason text) returns json
language plpgsql security definer set search_path = public as $$
declare
  me participants; prev participants; c cards; s event_settings;
  v_reason text; is_foreign boolean; pts int; got_pts boolean;
  series_total int; series_mine int; quartet boolean := false;
begin
  select * into me from participants where auth_uid = auth.uid();
  if not found then raise exception 'NOT_REGISTERED'; end if;

  v_reason := left(btrim(coalesce(p_reason, '')), 120);
  if char_length(v_reason) < 3 then raise exception 'REASON_REQUIRED'; end if;

  select * into s from event_settings where id = 1;
  if not s.round_active or s.round_ends_at is null or s.round_ends_at < now() then
    raise exception 'ROUND_CLOSED';
  end if;

  select * into c from cards where id = p_card_id for update;
  if not found then raise exception 'CARD_NOT_FOUND'; end if;
  if c.owner_id = me.id then raise exception 'ALREADY_YOURS'; end if;
  if c.owner_id is null then raise exception 'CARD_NOT_FOUND'; end if;

  select * into prev from participants where id = c.owner_id;
  is_foreign := prev.branch_id <> me.branch_id;
  pts := case when is_foreign then 70 else 40 end;

  update cards set owner_id = me.id where id = c.id;
  got_pts := _award(me.id, pts, 'card:' || c.id, 'קבלת קלף');
  insert into card_transfers(card_id, from_id, to_id, reason, points, round_number)
  values (c.id, prev.id, me.id, v_reason, case when got_pts then pts else 0 end, s.round_number);

  select count(*), count(*) filter (where owner_id = me.id)
    into series_total, series_mine
    from cards where series = c.series;

  if series_total >= 2 and series_total = series_mine then
    if _award(me.id, 150, 'quartet:' || c.series, 'רביעייה מלאה') then
      quartet := true;
      update participants set quartets_won = quartets_won + 1 where id = me.id;
      insert into snapshots(kind, caption, image_path, author_id, author_label)
      values ('auto', '🏆 רביעייה מלאה! ' || me.first_name || ' (' || _bshort(me.branch_id)
                      || ') השלים/ה את סדרת "' || c.series || '"', me.avatar_path, me.id, 'Snapshot אוטומטי');
    end if;
  end if;

  insert into feed(message) values ('🃏 ' || me.first_name || ' קיבל/ה את "' || c.title || '" מ-' || prev.first_name
    || ' בזכות: ' || v_reason || case when quartet then ' 🏆 ורביעייה מלאה!' else '' end);

  return json_build_object('points', case when got_pts then pts else 0 end + case when quartet then 150 else 0 end,
                           'quartet', quartet, 'series', c.series);
end $$;

-- ---------- admin ----------
create or replace function public._require_admin(p_branch smallint default null) returns participants
language plpgsql stable security definer set search_path = public as $$
declare me participants;
begin
  select * into me from participants where auth_uid = auth.uid();
  if not found or me.role not in ('master','branch_lead') then raise exception 'ADMIN_ONLY'; end if;
  if me.role = 'branch_lead' and p_branch is not null and p_branch <> me.branch_id then
    raise exception 'OTHER_BRANCH';
  end if;
  return me;
end $$;

create or replace function public._require_master() returns participants
language plpgsql stable security definer set search_path = public as $$
declare me participants;
begin
  select * into me from participants where auth_uid = auth.uid();
  if not found or me.role <> 'master' then raise exception 'MASTER_ONLY'; end if;
  return me;
end $$;

-- Insert (no id) or update (with id). Branch leads are pinned to their own branch.
create or replace function public.admin_upsert_participant(p jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare me participants; v_branch smallint; v_age int; v_id uuid; v_code text;
begin
  v_branch := coalesce((p->>'branch_id')::smallint, 1);
  select * into me from _require_admin(v_branch);
  if me.role = 'branch_lead' then v_branch := me.branch_id; end if;
  v_age := coalesce((p->>'age')::int, 30);

  if nullif(p->>'id', '') is not null then
    update participants set
      first_name = coalesce(nullif(btrim(p->>'first_name'), ''), first_name),
      last_name  = coalesce(btrim(p->>'last_name'), last_name),
      age        = v_age,
      branch_id  = v_branch,
      generation = coalesce(p->>'generation', generation),
      profession = coalesce(p->>'profession', profession),
      army       = coalesce(p->>'army', army)
    where id = (p->>'id')::uuid and (me.role = 'master' or branch_id = me.branch_id)
    returning id into v_id;
    if v_id is null then raise exception 'NOT_FOUND'; end if;
  else
    if nullif(btrim(p->>'first_name'), '') is null then raise exception 'NAME_REQUIRED'; end if;
    insert into participants(first_name, last_name, age, branch_id, generation, bio, profession, army,
                             hobbies, facts, sticker)
    values (btrim(p->>'first_name'), coalesce(btrim(p->>'last_name'), ''), v_age, v_branch,
            coalesce(p->>'generation', ''), coalesce(p->>'bio', ''),
            coalesce(p->>'profession', ''), coalesce(p->>'army', ''),
            array(select jsonb_array_elements_text(coalesce(p->'hobbies', '[]'::jsonb))),
            array(select jsonb_array_elements_text(coalesce(p->'facts',   '[]'::jsonb))),
            case when v_age <= 15 then 'junior' else 'none' end)
    returning id into v_id;
    v_code := gen_invite_code();
    insert into invites(code, participant_id, label)
    values (v_code, v_id, btrim(p->>'first_name') || ' ' || coalesce(btrim(p->>'last_name'), ''));
  end if;

  insert into audit_log(actor, action) values (me.first_name || ' ' || me.last_name,
    case when v_code is null then 'עדכן/ה משתתף: ' else 'הוסיף/ה משתתף: ' end
    || coalesce(p->>'first_name', '') || ' ' || coalesce(p->>'last_name', '') || ' (' || _bshort(v_branch) || ')');
  return json_build_object('id', v_id, 'code', v_code);
end $$;

create or replace function public.admin_reset_invite(p_participant uuid) returns text
language plpgsql security definer set search_path = public as $$
declare me participants; t participants; v_code text;
begin
  select * into t from participants where id = p_participant;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into me from _require_admin(t.branch_id);
  delete from invites where participant_id = t.id;
  v_code := gen_invite_code();
  insert into invites(code, participant_id, label) values (v_code, t.id, t.first_name || ' ' || t.last_name);
  update participants set auth_uid = null where id = t.id; -- old device is logged out of this profile
  insert into audit_log(actor, action) values (me.first_name, 'הנפיק/ה קוד חדש ל-' || t.first_name || ' ' || t.last_name);
  return v_code;
end $$;

create or replace function public.admin_set_role(p_participant uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare me participants;
begin
  select * into me from _require_master();
  if p_participant = me.id then raise exception 'SELF_ROLE'; end if; -- avoid locking yourself out
  update participants set role = p_role where id = p_participant;
  insert into audit_log(actor, action) values (me.first_name, 'שינה/תה הרשאה ל-' || p_role);
end $$;

create or replace function public.admin_create_viewer_code(p_label text) returns text
language plpgsql security definer set search_path = public as $$
declare me participants; v_code text;
begin
  select * into me from _require_master();
  v_code := gen_invite_code();
  insert into invites(code, kind, label) values (v_code, 'viewer', coalesce(nullif(btrim(p_label), ''), 'מסך אולם'));
  return v_code;
end $$;

-- Starts a round and seats checked-in players: a table is preferred if it is under
-- the per-branch limit for this player's branch, then by fewest players.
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
                                    || n_tables || ' שולחנות • עד ' || p_max_per_branch || ' נציגים לפלג בשולחן');
  insert into audit_log(actor, action) values (me.first_name, 'הזניק/ה סבב #' || s.round_number);
  return json_build_object('round', s.round_number, 'tables', n_tables, 'players', n);
end $$;

create or replace function public.admin_end_round() returns void
language plpgsql security definer set search_path = public as $$
declare me participants;
begin
  select * into me from _require_master();
  update event_settings set round_active = false, updated_at = now() where id = 1;
  insert into feed(message) values ('⏹️ הסבב הסתיים');
  insert into audit_log(actor, action) values (me.first_name, 'סיים/ה סבב');
end $$;

-- Deals every card round-robin over checked-in players in random order.
create or replace function public.admin_deal_cards() returns int
language plpgsql security definer set search_path = public as $$
declare me participants; n int;
begin
  select * into me from _require_master();
  select count(*) into n from participants where auth_uid is not null;
  if n = 0 then raise exception 'NO_PLAYERS'; end if;

  with pl as (
    select id, row_number() over (order by random()) - 1 as rn from participants where auth_uid is not null
  ), cd as (
    select id, row_number() over (order by random()) - 1 as rn from cards
  )
  update cards set owner_id = pl.id
    from cd join pl on pl.rn = cd.rn % n
   where cards.id = cd.id;

  insert into audit_log(actor, action) values (me.first_name, 'חילק/ה קלפים ל-' || n || ' שחקנים');
  insert into feed(message) values ('🃏 הקלפים חולקו! בדקו מה יש לכם ביד');
  return n;
end $$;

create or replace function public.admin_add_card(p_series text, p_title text, p_branch smallint, p_tag text, p_hint text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare me participants; v_id uuid;
begin
  select * into me from _require_master();
  insert into cards(series, title, branch_id, tag, hint, sort)
  values (btrim(p_series), btrim(p_title), p_branch, coalesce(btrim(p_tag), ''), coalesce(btrim(p_hint), ''),
          (select coalesce(max(sort), 0) + 1 from cards))
  returning id into v_id;
  return v_id;
end $$;

-- Manual correction on event day. Leaves a ledger + audit trail.
create or replace function public.admin_adjust_score(p_participant uuid, p_delta int, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me participants; t participants;
begin
  select * into t from participants where id = p_participant;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into me from _require_admin(t.branch_id);
  insert into points_ledger(participant_id, points, award_key, reason)
  values (t.id, p_delta, 'manual:' || gen_random_uuid(), coalesce(p_reason, 'תיקון ידני'));
  update participants set score = score + p_delta where id = t.id;
  insert into audit_log(actor, action)
  values (me.first_name, 'תיקון ניקוד ' || p_delta || ' ל-' || t.first_name || ': ' || coalesce(p_reason, ''));
end $$;

create or replace function public.admin_snapshot(p_caption text) returns void
language plpgsql security definer set search_path = public as $$
declare me participants;
begin
  select * into me from _require_admin();
  insert into snapshots(kind, caption, image_path, author_id, author_label)
  values ('auto', left(coalesce(nullif(btrim(p_caption), ''), '📸 רגע מהבמה המרכזית'), 200), null, me.id, 'הבמה המרכזית');
end $$;
