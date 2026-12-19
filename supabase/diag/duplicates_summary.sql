-- READ-ONLY diagnostic #2. PUBLIC logs: counts, dates and yes/no only. No names/ages/codes/ids.
\pset footer off
begin read only;

\echo === near-duplicates: same first name, last names equal / one empty / one contains the other
with p as (
  select id, created_at, auth_uid, score, age, branch_id,
         lower(regexp_replace(first_name, '[\s"׳''`-]', '', 'g')) as f,
         lower(regexp_replace(last_name,  '[\s"׳''`-]', '', 'g')) as l
  from participants
), pairs as (
  select a.id as a_id, b.id as b_id, a.created_at as a_at, b.created_at as b_at,
         a.auth_uid is not null as a_conn, b.auth_uid is not null as b_conn,
         a.age <> b.age as age_diff, a.branch_id <> b.branch_id as tribe_diff,
         (a.l = b.l) as same_last
  from p a join p b on a.f = b.f and a.id < b.id
   and (a.l = b.l or a.l = '' or b.l = '' or position(a.l in b.l) > 0 or position(b.l in a.l) > 0)
)
select count(*) as pairs,
       count(*) filter (where same_last) as exact_name,
       count(*) filter (where not same_last) as spelling_variant,
       count(*) filter (where a_at::date < current_date and b_at::date = current_date) as old_vs_today,
       count(*) filter (where (a_conn or b_conn) and not (a_conn and b_conn)) as one_connected,
       count(*) filter (where a_conn and b_conn) as both_connected,
       count(*) filter (where age_diff) as ages_differ,
       count(*) filter (where tribe_diff) as tribes_differ
from pairs;

\echo === participants edited by an admin today: how many records carry that name now
with e as (
  select distinct regexp_replace(action, '^עדכן/ה משתתף: (.*) \([^()]*\)$', '\1') as nm
  from audit_log
  where action like 'עדכן/ה משתתף:%'
    and created_at >= (now() at time zone 'Asia/Jerusalem')::date at time zone 'Asia/Jerusalem'
), m as (
  select e.nm,
         (select count(*) from participants p where btrim(p.first_name || ' ' || p.last_name) = btrim(e.nm)) as exact,
         (select count(*) from participants p where split_part(btrim(e.nm), ' ', 1) = p.first_name) as same_first
  from e
)
select count(*) as edited_people,
       count(*) filter (where exact = 1 and same_first = 1) as single_record,
       count(*) filter (where same_first > 1) as first_name_shared_by_more_records,
       count(*) filter (where exact = 0) as renamed_since
from m;

\echo === connected players: is their record the newest one carrying their first name?
with p as (select *, lower(regexp_replace(first_name, '\s', '', 'g')) as f from participants)
select count(*) filter (where c.auth_uid is not null) as connected,
       count(*) filter (where c.auth_uid is not null and exists (
         select 1 from p o where o.f = c.f and o.id <> c.id and o.created_at > c.created_at
           and o.auth_uid is null and o.created_at::date = current_date)) as connected_with_newer_unconnected_namesake_from_today
from p c;

\echo === other admin actions today (verb only)
select split_part(action, ' ', 1) as verb, count(*)
from audit_log
where created_at >= (now() at time zone 'Asia/Jerusalem')::date at time zone 'Asia/Jerusalem'
  and action not like 'הוסיף/ה משתתף%' and action not like 'עדכן/ה משתתף%'
group by 1 order by 2 desc;
rollback;
