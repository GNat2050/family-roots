-- Creates the master admin and the hall-screen code. Idempotent: does nothing
-- if a master already exists / the TV code is already there.
-- Run by .github/workflows/bootstrap-admin.yml via psql variables.
\set ON_ERROR_STOP on

with m as (
  insert into public.participants (first_name, last_name, age, branch_id, role)
  select :'first_name', :'last_name', (:'age')::int, (:'branch')::smallint, 'master'
  where not exists (select 1 from public.participants where role = 'master')
  returning id, first_name
)
insert into public.invites (code, participant_id, label)
select upper(:'master_code'), id, first_name || ' – מנהל ראשי' from m;

insert into public.invites (code, kind, label)
values (upper(:'tv_code'), 'viewer', 'מסך אולם')
on conflict (code) do nothing;

select (select count(*) from public.participants where role = 'master') as masters,
       (select count(*) from public.invites where kind = 'viewer')      as tv_codes;
