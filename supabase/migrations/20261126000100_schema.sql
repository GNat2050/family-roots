-- =============================================================================
-- רבעיות השושלת — 01: Schema
-- Applied automatically by .github/workflows/deploy-db.yml (supabase db push).
-- =============================================================================

-- Single-row event configuration (id is pinned to 1)
create table public.event_settings (
  id                        smallint primary key default 1 check (id = 1),
  event_name                text        not null default 'כנס השורשים המשפחתי 2026',
  round_number              int         not null default 0,
  round_duration_min        int         not null default 8  check (round_duration_min between 1 and 60),
  round_active              boolean     not null default false,
  round_ends_at             timestamptz,
  max_per_branch_per_table  int         not null default 2  check (max_per_branch_per_table between 1 and 10),
  table_size                int         not null default 8  check (table_size between 2 and 20),
  min_age                   int         not null default 10,
  social_min_age            int         not null default 16, -- below this: no social links, preset-only chat
  updated_at                timestamptz not null default now()
);

create table public.branches (
  id     smallint primary key check (id between 1 and 8),
  name   text not null,
  short  text not null,
  color  text not null -- hex, used by exports
);

create table public.participants (
  id                   uuid primary key default gen_random_uuid(),
  auth_uid             uuid unique references auth.users(id) on delete set null, -- device binding
  first_name           text not null check (char_length(first_name) between 1 and 40),
  last_name            text not null default '' check (char_length(last_name) <= 40),
  age                  int  not null check (age between 1 and 120),
  branch_id            smallint not null references public.branches(id),
  generation           text not null default '' check (char_length(generation) <= 80),
  bio                  text not null default '' check (char_length(bio) <= 200),
  profession           text not null default '' check (char_length(profession) <= 80),
  army                 text not null default '' check (char_length(army) <= 80),
  hobbies              text[] not null default '{}',
  facts                text[] not null default '{}',
  instagram            text not null default '',
  facebook             text not null default '',
  avatar_path          text,                    -- storage path in bucket 'photos'
  sticker              text not null default 'none',
  score                int  not null default 0, -- written only by server functions
  quartets_won         int  not null default 0,
  role                 text not null default 'player' check (role in ('player','branch_lead','master')),
  parental_consent_at  timestamptz,
  created_at           timestamptz not null default now()
);
create index participants_branch_idx on public.participants(branch_id);

-- Personal one-time codes. kind='viewer' is for the hall TV screen (read-only).
create table public.invites (
  code            text primary key,
  kind            text not null default 'participant' check (kind in ('participant','viewer')),
  participant_id  uuid unique references public.participants(id) on delete cascade,
  label           text not null default '',
  used_at         timestamptz,
  created_at      timestamptz not null default now(),
  check ((kind = 'participant') = (participant_id is not null))
);

create table public.viewers (
  auth_uid    uuid primary key references auth.users(id) on delete cascade,
  label       text not null default '',
  created_at  timestamptz not null default now()
);

create table public.cards (
  id         uuid primary key default gen_random_uuid(),
  series     text not null check (char_length(series) between 1 and 60),
  title      text not null check (char_length(title) between 1 and 60),
  branch_id  smallint not null references public.branches(id),
  tag        text not null default '',
  hint       text not null default '',
  owner_id   uuid references public.participants(id) on delete set null,
  sort       int  not null default 0
);
create index cards_series_idx on public.cards(series);
create index cards_owner_idx  on public.cards(owner_id);

create table public.card_transfers (
  id            bigint generated always as identity primary key,
  card_id       uuid references public.cards(id) on delete cascade,
  from_id       uuid references public.participants(id) on delete set null,
  to_id         uuid references public.participants(id) on delete set null,
  reason        text not null,
  points        int  not null,
  round_number  int,
  created_at    timestamptz not null default now()
);

create table public.scans (
  scanner_id  uuid references public.participants(id) on delete cascade,
  target_id   uuid references public.participants(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (scanner_id, target_id),
  check (scanner_id <> target_id)
);

create table public.meetings (
  participant_id  uuid references public.participants(id) on delete cascade,
  other_id        uuid references public.participants(id) on delete cascade,
  created_at      timestamptz not null default now(),
  primary key (participant_id, other_id),
  check (participant_id <> other_id)
);

create table public.messages (
  id            bigint generated always as identity primary key,
  sender_id     uuid not null references public.participants(id) on delete cascade,
  recipient_id  uuid not null references public.participants(id) on delete cascade,
  body          text not null check (char_length(body) between 1 and 500),
  created_at    timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create index messages_sender_idx    on public.messages(sender_id, created_at);
create index messages_recipient_idx on public.messages(recipient_id, created_at);

create table public.snapshots (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('auto','guest')),
  caption       text not null check (char_length(caption) <= 200),
  image_path    text, -- null = caption-only moment
  author_id     uuid references public.participants(id) on delete set null,
  author_label  text not null default '',
  created_at    timestamptz not null default now()
);
create index snapshots_created_idx on public.snapshots(created_at desc);

-- Live ticker for phones + hall screen
create table public.feed (
  id          bigint generated always as identity primary key,
  message     text not null,
  created_at  timestamptz not null default now()
);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  actor       text not null,
  action      text not null,
  created_at  timestamptz not null default now()
);

-- Every point ever given. UNIQUE(award_key) per participant makes awards idempotent,
-- which is what blocks farming (re-adding a hobby, passing a card back and forth, etc.).
create table public.points_ledger (
  id              bigint generated always as identity primary key,
  participant_id  uuid not null references public.participants(id) on delete cascade,
  points          int  not null,
  award_key       text not null,
  reason          text not null default '',
  created_at      timestamptz not null default now(),
  unique (participant_id, award_key)
);

create table public.table_assignments (
  round_number    int  not null,
  participant_id  uuid not null references public.participants(id) on delete cascade,
  table_no        int  not null,
  primary key (round_number, participant_id)
);
