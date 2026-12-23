// Client-side mirror of the server state. Server is the source of truth;
// this cache is filled by loadAll() and patched by realtime change events.
import { sb } from './supabase.js';
import { requestRender, initialsAvatar, toast } from './util.js';

export const S = {
  kind: null,            // 'participant' | 'viewer'
  meId: null,
  loaded: false,
  settings: null,
  branches: new Map(),
  participants: new Map(),
  cards: new Map(),
  snapshots: [],
  feed: [],
  scans: [],
  meetings: [],
  messages: [],
  matchRound: null,      // latest matching round (סבב שידוכים)
  matchSuggestions: [],  // my suggestions in that round (RLS: own rows only)
  tables: [],
  invites: [],
  audit: [],
  serverOffset: 0,       // ms to add to Date.now() to get server time
  urls: new Map(),       // storage path -> signed URL
  urlsAt: 0,
  openChatWith: null,    // participant id of the open chat modal
};

export const me = () => S.participants.get(S.meId);
export const P = (id) => S.participants.get(id);
export const isAdmin = () => ['master', 'branch_lead'].includes(me()?.role);
export const isMaster = () => me()?.role === 'master';
export const serverNow = () => Date.now() + S.serverOffset;
export const bname = (id) => S.branches.get(id)?.name || `שבט ${id}`;
export const bshort = (id) => S.branches.get(id)?.short || `שבט ${id}`;
export const fullName = (p) => p ? `${p.first_name} ${p.last_name}`.trim() : '—';
export const scanCount = (pid) => S.scans.filter((s) => s.scanner_id === pid).length;
export const hasScanned = (a, b) => S.scans.some((s) => s.scanner_id === a && s.target_id === b);
export const hasMet = (a, b) => S.meetings.some((m) => m.participant_id === a && m.other_id === b);
export const myTable = () => S.tables.find((t) => t.participant_id === S.meId)?.table_no;
export const matchLive = () => !!(S.matchRound && !S.matchRound.ended
  && new Date(S.matchRound.ends_at).getTime() > serverNow());
export const myMatches = () => (S.matchRound
  ? S.matchSuggestions.filter((m) => m.round_id === S.matchRound.id && m.participant_id === S.meId)
      .sort((a, b) => b.score - a.score)
  : []);
// Did I scan this person during the current matching round?
// During a live round, the card of someone suggested to me hides service/profession/hobbies:
// that is the "secret" the hint asks us to crack in conversation.
export const matchSecret = (otherId) => matchLive() && myMatches().some((m) => m.other_id === otherId);
export const foundInRound = (otherId) => !!S.matchRound && S.scans.some((s) => s.scanner_id === S.meId
  && s.target_id === otherId && new Date(s.created_at) >= new Date(S.matchRound.started_at));
export const roundLive = () => !!(S.settings?.round_active && S.settings.round_ends_at
  && new Date(S.settings.round_ends_at).getTime() > serverNow());

export const imgUrl = (path) => (path ? S.urls.get(path) || null : null);
export const avatar = (p) => imgUrl(p?.avatar_path) || initialsAvatar(p);

async function q(builder) {
  const { data, error } = await builder;
  if (error) throw error;
  return data;
}

export async function syncClock() {
  const t0 = Date.now();
  const iso = await q(sb.rpc('server_now'));
  const t1 = Date.now();
  S.serverOffset = new Date(iso).getTime() - (t0 + t1) / 2; // assume symmetric latency
}

export async function loadAll() {
  if (Date.now() - S.urlsAt > 6 * 3600e3) { S.urls.clear(); S.urlsAt = Date.now(); } // signed URLs live 12h

  const [settings, branches, participants, cards, snapshots, feed, scans, meetings] = await Promise.all([
    q(sb.from('event_settings').select('*').eq('id', 1).single()),
    q(sb.from('branches').select('*').order('id')),
    q(sb.from('participants').select('*')),
    q(sb.from('cards').select('*').order('sort')),
    q(sb.from('snapshots').select('*').order('created_at', { ascending: false }).limit(300)),
    q(sb.from('feed').select('*').order('created_at', { ascending: false }).limit(40)),
    q(sb.from('scans').select('*')),
    q(sb.from('meetings').select('*')),
  ]);
  S.settings = settings;
  S.branches = new Map(branches.map((b) => [b.id, b]));
  S.participants = new Map(participants.map((p) => [p.id, p]));
  S.cards = new Map(cards.map((c) => [c.id, c]));
  S.snapshots = snapshots;
  S.feed = feed;
  S.scans = scans;
  S.meetings = meetings;
  S.messages = S.kind === 'participant'
    ? await q(sb.from('messages').select('*').order('created_at').limit(1000)) : [];
  await loadTables();
  await loadMatches();
  if (isAdmin()) await loadAdmin();
  await syncClock();
  S.loaded = true;
  collectUrls();
}

export async function loadTables() {
  S.tables = await q(sb.from('table_assignments').select('*').eq('round_number', S.settings.round_number));
}

export async function loadMatches() {
  const [round] = await q(sb.from('match_rounds').select('*').order('id', { ascending: false }).limit(1));
  S.matchRound = round || null;
  S.matchSuggestions = round && S.kind === 'participant'
    ? await q(sb.from('match_suggestions').select('*').eq('round_id', round.id).eq('participant_id', S.meId)) : [];
}

export async function loadAdmin() {
  S.invites = await q(sb.from('invites').select('*'));
  S.audit = await q(sb.from('audit_log').select('*').order('created_at', { ascending: false }).limit(100));
}

// ---------- realtime ----------
const LIVE_TABLES = ['participants', 'cards', 'snapshots', 'feed', 'event_settings',
                     'messages', 'table_assignments', 'scans', 'meetings', 'branches',
                     'match_rounds', 'match_suggestions'];
let channel = null;

export function subscribe() {
  if (channel) sb.removeChannel(channel);
  const ch = sb.channel('live');
  channel = ch;
  for (const table of LIVE_TABLES) {
    ch.on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => apply(table, payload));
  }
  // Live updates can be dropped (connection blips, or the free plan's message limit during a burst
  // such as a 58-row import). A screen that missed them would keep showing old data, so whenever the
  // channel errors out or comes back, reload everything from the server.
  let wasDown = false;
  ch.subscribe((status) => {
    if (ch !== channel) return; // status of a channel we already replaced
    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') { wasDown = true; resyncSoon(); }
    else if (status === 'SUBSCRIBED' && wasDown) { wasDown = false; resyncSoon(); }
  });
}

let resyncTimer = null;
export function resyncSoon(delay = 3000) {
  if (resyncTimer) return;
  resyncTimer = setTimeout(async () => {
    resyncTimer = null;
    try { await loadAll(); requestRender(); } catch (e) { console.warn('resync failed', e); }
  }, delay);
}

// Admin: reread the participant list right after a change, without waiting for realtime
export async function loadParticipants() {
  const rows = await q(sb.from('participants').select('*'));
  S.participants = new Map(rows.map((p) => [p.id, p]));
  collectUrls();
}

function upsertById(list, row) {
  const i = list.findIndex((x) => x.id === row.id);
  if (i >= 0) list[i] = row; else list.unshift(row);
}

function apply(table, { eventType, new: n, old: o }) {
  const del = eventType === 'DELETE';
  switch (table) {
    case 'participants': del ? S.participants.delete(o.id) : S.participants.set(n.id, n); break;
    case 'cards':        del ? S.cards.delete(o.id) : S.cards.set(n.id, n); break;
    case 'branches':     if (!del) S.branches.set(n.id, n); break;
    case 'snapshots':    del ? (S.snapshots = S.snapshots.filter((s) => s.id !== o.id)) : upsertById(S.snapshots, n); break;
    case 'feed':         if (!del) { S.feed.unshift(n); S.feed.length = Math.min(S.feed.length, 40); } break;
    case 'messages':     if (!del) S.messages.push(n); break;
    case 'scans':        del ? (S.scans = S.scans.filter((s) => !(s.scanner_id === o.scanner_id && s.target_id === o.target_id)))
                             : S.scans.push(n); break;
    case 'meetings':     del ? (S.meetings = S.meetings.filter((m) => !(m.participant_id === o.participant_id && m.other_id === o.other_id)))
                             : S.meetings.push(n); break;
    case 'table_assignments':
      if (!del && n.round_number === S.settings.round_number) S.tables.push(n);
      break;
    case 'match_rounds':
      if (del) { if (S.matchRound && o.id === S.matchRound.id) { S.matchRound = null; S.matchSuggestions = []; } break; }
      // a new round's suggestions are written in the same transaction: reread them in one go
      if (!del && (!S.matchRound || n.id > S.matchRound.id)) { S.matchRound = n; loadMatches().then(requestRender); }
      else if (!del && S.matchRound && n.id === S.matchRound.id) S.matchRound = n;
      break;
    case 'match_suggestions':
      if (!del && n.participant_id === S.meId && S.matchRound && n.round_id === S.matchRound.id
          && !S.matchSuggestions.some((m) => m.other_id === n.other_id && m.round_id === n.round_id)) S.matchSuggestions.push(n);
      break;
    case 'event_settings': {
      const prevRound = S.settings?.round_number;
      S.settings = n;
      if (n.round_number !== prevRound) loadTables().then(requestRender);
      break;
    }
  }
  collectUrls();
  requestRender();
}

// ---------- private photos: batch signed URLs ----------
const pending = new Set();
let urlTimer = null;

export function collectUrls() {
  for (const p of S.participants.values()) if (p.avatar_path && !S.urls.has(p.avatar_path)) pending.add(p.avatar_path);
  for (const s of S.snapshots) if (s.image_path && !S.urls.has(s.image_path)) pending.add(s.image_path);
  if (pending.size && !urlTimer) urlTimer = setTimeout(flushUrls, 150);
}

async function flushUrls() {
  const paths = [...pending];
  pending.clear();
  urlTimer = null;
  const { data, error } = await sb.storage.from('photos').createSignedUrls(paths, 12 * 3600);
  if (error) { console.warn('signed urls', error); return; }
  for (const d of data) if (d.signedUrl) S.urls.set(d.path, d.signedUrl);
  requestRender();
}

// ---------- device binding ----------
// A personal code binds ONE device at a time: entering it elsewhere (another phone, or the iPhone
// home-screen icon, which has its own storage) unbinds this one. Writes from an unbound device are
// refused by RLS (storage shows "new row violates row-level security policy"), so check first and
// send the person back to the login screen with a clear message instead.
export async function ensureBound() {
  const { data: who, error } = await sb.rpc('whoami');
  if (error) throw error;
  if (who?.kind === S.kind && (who.kind !== 'participant' || who.id === S.meId)) return true;
  toast('הטלפון הזה כבר לא מחובר לפרופיל שלך (הקוד הוזן בטלפון או בדפדפן אחר, או שהונפק לך קוד חדש). היכנסו שוב עם הקוד האישי.');
  setTimeout(async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); }, 3500);
  return false;
}
