-- =============================================================================
-- רבעיות השושלת — 03: RLS, grants, realtime, storage
-- Model: clients READ through RLS and WRITE only through RPCs, with one exception:
-- a player may update a fixed set of their own profile columns.
-- =============================================================================

-- ---------- RLS on every table ----------
alter table public.event_settings     enable row level security;
alter table public.branches           enable row level security;
alter table public.participants       enable row level security;
alter table public.invites            enable row level security;
alter table public.viewers            enable row level security;
alter table public.cards              enable row level security;
alter table public.card_transfers     enable row level security;
alter table public.scans              enable row level security;
alter table public.meetings           enable row level security;
alter table public.messages           enable row level security;
alter table public.snapshots          enable row level security;
alter table public.feed               enable row level security;
alter table public.audit_log          enable row level security;
alter table public.points_ledger      enable row level security;
alter table public.table_assignments  enable row level security;

-- Members (players + hall screen) read shared game state
create policy read_members on public.event_settings    for select to authenticated using (public.is_member());
create policy read_members on public.branches          for select to authenticated using (public.is_member());
create policy read_members on public.participants      for select to authenticated using (public.is_member());
create policy read_members on public.cards             for select to authenticated using (public.is_member());
create policy read_members on public.card_transfers    for select to authenticated using (public.is_member());
create policy read_members on public.scans             for select to authenticated using (public.is_member());
create policy read_members on public.meetings          for select to authenticated using (public.is_member());
create policy read_members on public.snapshots         for select to authenticated using (public.is_member());
create policy read_members on public.feed              for select to authenticated using (public.is_member());
create policy read_members on public.table_assignments for select to authenticated using (public.is_member());

-- Private data
create policy read_own_chat on public.messages for select to authenticated
  using (sender_id = public.me_id() or recipient_id = public.me_id());

create policy read_own_points on public.points_ledger for select to authenticated
  using (participant_id = public.me_id() or public.is_admin());

create policy read_audit on public.audit_log for select to authenticated using (public.is_admin());

-- Branch leads see only their branch's codes
create policy read_invites on public.invites for select to authenticated
  using (
    public.is_master()
    or (public.my_role() = 'branch_lead'
        and participant_id in (select id from public.participants where branch_id = public.my_branch()))
  );

-- ---------- participant self-edit: row via RLS, columns via GRANT ----------
create policy update_own_profile on public.participants for update to authenticated
  using (auth_uid = auth.uid()) with check (auth_uid = auth.uid());

revoke insert, update, delete on all tables in schema public from anon, authenticated;
grant update (bio, profession, army, hobbies, facts, instagram, facebook, avatar_path, sticker)
  on public.participants to authenticated;
revoke all on all tables in schema public from anon;

-- ---------- functions: deny by default, allow the public API ----------
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.me_id(), public.my_role(), public.my_branch(),
  public.is_member(), public.is_admin(), public.is_master(),
  public.server_now(), public.whoami(), public.claim_invite(text), public.give_consent(),
  public.scan_participant(uuid), public.mark_met(uuid),
  public.send_message(uuid, text, int), public.add_moment(text, text),
  public.request_card(uuid, text),
  public.admin_upsert_participant(jsonb), public.admin_reset_invite(uuid),
  public.admin_set_role(uuid, text), public.admin_create_viewer_code(text),
  public.admin_start_round(int, int, int), public.admin_end_round(), public.admin_deal_cards(),
  public.admin_add_card(text, text, smallint, text, text),
  public.admin_adjust_score(uuid, int, text), public.admin_snapshot(text)
to authenticated;
-- Internal helpers (_award, _ledger_insert, _require_*, gen_invite_code, _bshort) stay unexposed.

-- ---------- realtime (RLS is applied to change events too) ----------
alter publication supabase_realtime add table
  public.participants, public.cards, public.snapshots, public.feed, public.event_settings,
  public.messages, public.table_assignments, public.scans, public.meetings;

-- ---------- storage: private bucket, each player writes only to /<participant_id>/ ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy photos_read_members on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.is_member());

create policy photos_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = public.me_id()::text);
