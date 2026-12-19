-- READ-ONLY diagnostic. Output goes to PUBLIC Actions logs: counts, dates and yes/no only.
-- No names, ages, codes or ids are printed.
\pset footer off
begin read only;

\echo === participants
select count(*) as total,
       count(*) filter (where auth_uid is not null) as connected,
       count(*) filter (where created_at::date = current_date) as created_today
from participants;

\echo === duplicate name groups (same first+last name, ignoring spaces/case)
with g as (
  select lower(regexp_replace(first_name || last_name, '\s', '', 'g')) as k, *
  from participants
), d as (
  select k from g group by k having count(*) > 1
)
select row_number() over (order by min(g.created_at)) as grp,
       count(*) as records,
       string_agg(to_char(g.created_at at time zone 'Asia/Jerusalem', 'MM-DD HH24:MI')
                  || case when g.auth_uid is not null then ' connected' else ' not-connected' end
                  || case when g.score > 0 then ' has-points' else '' end,
                  ' | ' order by g.created_at) as records_by_creation,
       (count(distinct g.age) > 1) as ages_differ,
       (count(distinct g.branch_id) > 1) as tribes_differ
from g join d using (k)
group by g.k
order by grp;

\echo === admin actions today (type and count only)
select case when action like 'הוסיף/ה משתתף%' then 'participant ADDED'
            when action like 'עדכן/ה משתתף%' then 'participant UPDATED (admin edit)'
            when action like 'עדכן/ה גיל%'   then 'age changed by player'
            else 'other' end as action_type,
       count(*)
from audit_log
where created_at >= (now() at time zone 'Asia/Jerusalem')::date at time zone 'Asia/Jerusalem'
group by 1 order by 2 desc;

rollback;
