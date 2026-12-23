-- =============================================================================
-- רבעיות השושלת — 14: matching rounds ("סבב שידוכים")
-- The master starts a timed round (default 5 min). Each eligible player gets up to N suggested
-- people who share something on their player card: military service, hobby or profession.
-- Eligible = linked to a phone (present at the event) and age >= 16; a pair's age gap <= 15.
-- The suggestion list does NOT say what is shared. Scanning a suggested person's QR during the
-- round returns a hint with the category only ("you share something from the army") - the
-- exact detail is for them to crack in conversation.
-- =============================================================================

create table public.match_rounds (
  id          bigint generated always as identity primary key,
  started_at  timestamptz not null default now(),
  ends_at     timestamptz not null,
  per_player  int not null,
  ended       boolean not null default false,
  started_by  uuid references public.participants(id) on delete set null
);

create table public.match_suggestions (
  round_id        bigint not null references public.match_rounds(id) on delete cascade,
  participant_id  uuid not null references public.participants(id) on delete cascade,
  other_id        uuid not null references public.participants(id) on delete cascade,
  categories      text[] not null,          -- subset of {army, hobby, profession}
  score           int not null,
  primary key (round_id, participant_id, other_id)
);

alter table public.match_rounds      enable row level security;
alter table public.match_suggestions enable row level security;
create policy read_members on public.match_rounds for select to authenticated using (public.is_member());
-- A player sees only their own suggestions (admins see all, for support on the floor)
create policy read_own on public.match_suggestions for select to authenticated
  using (participant_id = public.me_id() or public.is_admin());
revoke insert, update, delete on public.match_rounds, public.match_suggestions from anon, authenticated;
revoke all on public.match_rounds, public.match_suggestions from anon;
grant select on public.match_rounds, public.match_suggestions to authenticated;
alter publication supabase_realtime add table public.match_rounds, public.match_suggestions;

-- Meaningful words of a free-text field, normalised so that spelling variants meet:
-- lower case, punctuation/geresh removed, doubled vav/yod collapsed, one Hebrew prefix letter
-- (ה ב ל ו מ ש כ) dropped from longer words, generic words dropped.
-- "חיל האוויר" and "חיל אויר" -> {אויר};  "חיל הים – שייטת 3" -> {הים, שיטת}
create or replace function public._match_words(p text) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(distinct w), '{}')
  from (
    select case when char_length(w) >= 5 and w ~ '^[הבלומשכ]' then substr(w, 2) else w end as w
    from (
      select replace(replace(t, 'וו', 'ו'), 'יי', 'י') as w
      from regexp_split_to_table(
             lower(regexp_replace(coalesce(p, ''), '[^[:alnum:][:space:]]', ' ', 'g')), '[[:space:]]+') as t
    ) a
  ) b
  where char_length(w) >= 3
    and w not in ('חיל', 'בסיס', 'שירות', 'שירתי', 'שרת', 'צבא', 'צהל', 'לפני', 'גיוס', 'אחרי', 'מילואים',
                  'של', 'עם', 'את', 'גם', 'ועוד', 'כמו', 'אורח', 'כבוד', 'כנס', 'בכנס', 'תלמיד', 'תלמידה',
                  'and', 'the', 'for', 'with')
$$;

create or replace function public.admin_start_match_round(p_minutes int default 5, p_per_player int default 3)
returns json
language plpgsql security definer set search_path = public as $$
declare me participants; v_round match_rounds; v_eligible int; v_players int; v_rows int;
begin
  select * into me from _require_master();
  if p_minutes not between 1 and 60 or p_per_player not between 1 and 10 then raise exception 'BAD_ROUND_SETTINGS'; end if;

  update match_rounds set ended = true, ends_at = least(ends_at, now()) where not ended;
  insert into match_rounds(ends_at, per_player, started_by)
  values (now() + make_interval(mins => p_minutes), p_per_player, me.id)
  returning * into v_round;

  with p as (
    select id, age, branch_id,
           _match_words(army) as army_w,
           _match_words(profession) as prof_w,
           _match_words(array_to_string(hobbies, ' ')) as hob_w
    from participants
    where auth_uid is not null and age >= 16
  ), pairs as (
    select a.id as pid, b.id as oid,
           (a.army_w && b.army_w) as army, (a.hob_w && b.hob_w) as hobby, (a.prof_w && b.prof_w) as prof,
           a.branch_id <> b.branch_id as cross_tribe
    from p a join p b on a.id <> b.id and abs(a.age - b.age) <= 15
  ), scored as (
    select pid, oid,
           array_remove(array[case when army then 'army' end, case when hobby then 'hobby' end,
                              case when prof then 'profession' end], null) as cats,
           3 * army::int + 3 * hobby::int + 2 * prof::int + cross_tribe::int as score
    from pairs
    where army or hobby or prof
  ), ranked as (
    select *, row_number() over (partition by pid order by score desc, random()) as rn from scored
  )
  insert into match_suggestions(round_id, participant_id, other_id, categories, score)
  select v_round.id, pid, oid, cats, score from ranked where rn <= p_per_player;
  get diagnostics v_rows = row_count;

  select count(*) into v_eligible from participants where auth_uid is not null and age >= 16;
  select count(distinct participant_id) into v_players from match_suggestions where round_id = v_round.id;

  insert into feed(message) values ('🧩 סבב שידוכים התחיל! ' || p_minutes || ' דקות למצוא את ההתאמות שלכם באולם ולסרוק אותן');
  insert into audit_log(actor, action) values (me.first_name || ' ' || me.last_name,
    'הפעיל/ה סבב שידוכים #' || v_round.id || ' (' || p_minutes || ' דק׳, ' || v_rows || ' הצעות ל-' || v_players || ' שחקנים)');

  return json_build_object('round', v_round.id, 'eligible', v_eligible, 'players_matched', v_players,
                           'players_without_match', v_eligible - v_players, 'suggestions', v_rows);
end $$;

create or replace function public.admin_end_match_round() returns void
language plpgsql security definer set search_path = public as $$
declare me participants;
begin
  select * into me from _require_master();
  update match_rounds set ended = true, ends_at = least(ends_at, now()) where not ended;
  insert into audit_log(actor, action) values (me.first_name || ' ' || me.last_name, 'סיים/ה סבב שידוכים');
end $$;

-- Called by the app right after a successful scan. During a live round, if the two were suggested
-- to each other (either direction), returns the shared categories - never the shared values.
create or replace function public.match_hint(p_other uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare me participants; r match_rounds; v_cats text[];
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
  return json_build_object('active', true, 'suggested', v_cats is not null, 'categories', coalesce(v_cats, '{}'));
end $$;

revoke execute on function public._match_words(text) from public, anon, authenticated;
revoke execute on function public.admin_start_match_round(int, int) from public, anon;
revoke execute on function public.admin_end_match_round()           from public, anon;
revoke execute on function public.match_hint(uuid)                   from public, anon;
grant  execute on function public.admin_start_match_round(int, int) to authenticated;
grant  execute on function public.admin_end_match_round()           to authenticated;
grant  execute on function public.match_hint(uuid)                   to authenticated;
