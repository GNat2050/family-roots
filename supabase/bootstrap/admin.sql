-- Creates the master admin and the hall-screen code, and keeps both codes in sync with the
-- MASTER_CODE / TV_CODE GitHub secrets. Safe to re-run: re-running after changing a secret
-- rotates that code (e.g. if a code leaked or was lost).
-- Run by .github/workflows/bootstrap-admin.yml via psql variables.
\set ON_ERROR_STOP on

begin;

-- 1) Master participant: created once. Name/age/branch inputs are ignored if a master exists.
with m as (
  insert into public.participants (first_name, last_name, age, branch_id, role)
  select :'first_name', :'last_name', (:'age')::int, (:'branch')::smallint, 'master'
  where not exists (select 1 from public.participants where role = 'master')
  returning id, first_name
)
insert into public.invites (code, participant_id, label)
select upper(:'master_code'), id, first_name || ' – מנהל ראשי' from m;

-- 2) Master code = current secret. invites.code is the PK, so an existing row is re-keyed in place;
--    the device binding lives on participants.auth_uid, so a logged-in admin stays logged in.
update public.invites i
   set code = upper(:'master_code')
  from public.participants p
 where i.participant_id = p.id
   and p.role = 'master'
   and i.code <> upper(:'master_code');

-- 3) TV code = current secret. Drops only stale, never-used bootstrap TV codes; viewer codes made in
--    Admin (admin_create_viewer_code) or already claimed are kept. Connected screens stay in public.viewers.
delete from public.invites
 where kind = 'viewer' and label = 'מסך אולם' and used_at is null
   and code <> upper(:'tv_code');
insert into public.invites (code, kind, label)
values (upper(:'tv_code'), 'viewer', 'מסך אולם')
on conflict (code) do nothing;

commit;

-- Sanity check (no codes printed): expect masters=1, master_code_ok=t, tv_code_ok=t
select (select count(*) from public.participants where role = 'master')                        as masters,
       exists (select 1 from public.invites i join public.participants p on p.id = i.participant_id
               where p.role = 'master' and i.code = upper(:'master_code'))                     as master_code_ok,
       exists (select 1 from public.invites where kind = 'viewer' and code = upper(:'tv_code')) as tv_code_ok,
       (select count(*) from public.invites where kind = 'viewer')                             as viewer_codes;
