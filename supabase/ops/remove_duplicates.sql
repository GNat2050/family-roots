-- ONE-OFF data fix, run once by the TEMP workflow. PUBLIC logs: counts only.
-- For every group of participants with the same normalised name (_name_key), keep one record:
-- admin role first, then linked to a phone, then more points, then the oldest. The others are
-- deleted; their cards move to the kept record. Safety cap: aborts if more than 6 would go.
\set ON_ERROR_STOP on
\pset footer off
begin;

create temp table dup_plan on commit drop as
with r as (
  select id, _name_key(first_name, last_name) as k,
         row_number() over (partition by _name_key(first_name, last_name)
                            order by (role <> 'player') desc, (auth_uid is not null) desc, score desc, created_at) as rn,
         auth_uid is not null as linked, score
  from participants
)
select x.id as remove_id, k1.id as keep_id, x.linked, x.score
from r x join r k1 on k1.k = x.k and k1.rn = 1
where x.rn > 1;

\echo === plan
select count(*) as to_remove, count(*) filter (where linked) as linked_copies, count(*) filter (where score > 0) as copies_with_points
from dup_plan;

do $$ begin
  if (select count(*) from dup_plan) > 6 then
    raise exception 'ABORT: % duplicates found (expected about 3) - nothing changed; review in the admin panel', (select count(*) from dup_plan);
  end if;
end $$;

with moved as (
  update cards c set owner_id = d.keep_id from dup_plan d where c.owner_id = d.remove_id returning 1
)
select count(*) as cards_moved from moved;

insert into audit_log(actor, action)
select 'תחזוקה', 'הסרת כפילות: ' || p.first_name || ' ' || p.last_name
from participants p join dup_plan d on d.remove_id = p.id;

with gone as (delete from participants p using dup_plan d where p.id = d.remove_id returning 1)
select count(*) as removed from gone;

\echo === duplicate groups remaining
select count(*) as groups_left from (
  select _name_key(first_name, last_name) from participants group by 1 having count(*) > 1) g;

commit;
