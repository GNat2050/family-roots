# Family Roots (רבעיות השושלת) – family reunion PWA

Mobile web app (iPhone + Android via link/QR) for a ~50-person family reunion:
profiles + selfies, QR badge scanning, matchmaking chat, live album, a "quartets"
card game with server-enforced scoring, and a hall TV screen.

## Stack and layout
- `web/` – static PWA, no build step. Vanilla ES modules, Tailwind play CDN, local QR encoder (`js/qr.js`), jsQR (lazy).
  - `js/app.js` boot, auth, hash routing, render loop, event delegation (`data-act`, `data-change`, `data-enter`)
  - `js/store.js` client cache of server state + Supabase realtime + signed photo URLs
  - `js/util.js` `esc()`, toast/modal, error map, image compression, action registry
  - `js/views/*.js` one module per screen; each exports `renderX()` and registers actions
  - `js/env.js` is generated on deploy from repo variables – don't hardcode keys elsewhere
- `supabase/migrations/` – schema, RPC functions (all game rules), RLS/grants, seed
- `supabase/bootstrap/admin.sql` – creates master admin + TV code (run by workflow, codes from secrets)
- `.github/workflows/` – `deploy-web.yml` (Pages), `deploy-db.yml` (`supabase db push`), `bootstrap-admin.yml`

## Rules
- Talk to me in Hebrew. All UI text is Hebrew, RTL.
- Never edit a migration that has already run. Add a new timestamped file in `supabase/migrations/`.
- Game and scoring logic stays server-side in SQL functions (`SECURITY DEFINER`, `search_path = public`,
  caller identified only via `auth.uid()`). The client only calls RPCs.
- Points go through `_award()` / `_ledger_insert()` with a unique `award_key` so awards can't be farmed.
- Every user-provided string goes through `esc()` before entering `innerHTML`.
- New RPCs must be added to the `grant execute ... to authenticated` list.
- Minors: under `social_min_age` (16) no social links and preset-only chat; under 18 needs parental consent.
  Enforced in SQL (`_participants_before_write`, `send_message`) – keep the client in sync with it.
- Secrets: never print, log or commit `MASTER_CODE`, `TV_CODE`, `SUPABASE_DB_URL`.
  When a secret is needed, give me the command and let me type the value myself.
- `SUPABASE_DB_URL` must be the Session pooler string (GitHub runners have no IPv6).

## Testing
- JS syntax: `node --experimental-default-type=module --check <file>`
- Manual: demo players via `supabase/manual/demo_optional.sql`, several browsers/incognito windows.

## Priorities
Event in about one month, ~50 participants, venue Wi-Fi. Prefer simple, reliable changes over new
features. Flag anything that could fail on event day (connectivity, rate limits, camera permissions).
