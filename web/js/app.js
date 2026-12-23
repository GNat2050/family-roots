import { sb } from './supabase.js';
import { S, me, isAdmin, loadAll, subscribe, roundLive, serverNow, fullName, ensureBound, resyncSoon, matchLive } from './store.js';
import { actions, setRenderer, requestRender, toast, fail, closeModal, modalIsOpen, mmss } from './util.js';
import { renderLogin, renderConsent } from './views/login.js';
import { renderHub } from './views/hub.js';
import { renderProfile } from './views/profile.js';
import { renderQR, mountQR } from './views/qr.js';
import { renderMatch, refreshChat } from './views/match.js';
import { renderAlbum } from './views/album.js';
import { renderGame } from './views/game.js';
import { paintTV, advanceSpotlight } from './views/tv.js';
import { renderAdmin } from './views/admin.js';
import { renderScreen } from './views/screen.js';

const main = document.getElementById('appContainer');
const ROUTES = {
  hub: renderHub, profile: renderProfile, qr: renderQR, match: renderMatch, album: renderAlbum,
  game: renderGame, screen: renderScreen, admin: () => renderAdmin('setup'), export: () => renderAdmin('export'),
};
const MOUNTS = { qr: mountQR };

const parseHash = () => {
  const [name, arg] = location.hash.replace(/^#/, '').split('/');
  return { name: name || 'hub', arg: arg ? decodeURIComponent(arg) : '' };
};

// ---------- chrome ----------
function showChrome(on) {
  document.getElementById('appHeader').classList.toggle('hidden', !on);
  document.getElementById('bottomNav').classList.toggle('hidden', !on);
}

function paintChrome(route) {
  const m = me();
  const tv = route === 'tv';
  document.body.classList.toggle('tv-mode', tv);
  document.body.classList.toggle('tv-kiosk', S.kind === 'viewer');
  if (S.kind !== 'participant') return;
  showChrome(true);
  document.getElementById('meChip').textContent = `${fullName(m)} • ⭐ ${m.score}`;
  document.getElementById('headerSubtitle').textContent = S.settings.event_name;
  const banner = document.getElementById('liveRoundBanner');
  const live = roundLive() && route !== 'game' && !tv;
  banner.classList.toggle('hidden', !live);
  if (live) document.getElementById('bannerRoundText').textContent = `סבב #${S.settings.round_number} פעיל`;
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === route));
}

// ---------- render loop ----------
let deferred = false;

function render() {
  if (!S.loaded) return;
  // Don't wipe what the user is typing; repaint once the field loses focus
  const a = document.activeElement;
  if (a && main.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) { deferred = true; refreshChat(); return; }
  // A repaint between finger-down and finger-up replaces the button and the tap is lost
  if (pointerDownAt && Date.now() - pointerDownAt < 1500) { deferred = true; return; }
  deferred = false;

  let { name } = parseHash();
  if (S.kind === 'viewer') name = 'tv';
  if ((name === 'admin' || name === 'export') && !isAdmin()) name = 'hub';
  if (name === 'scan' || name === 'join') name = 'qr';

  if (name === 'tv') paintTV(main);
  else main.innerHTML = (ROUTES[name] || renderHub)();
  MOUNTS[name]?.();
  paintChrome(name);
  refreshChat();
  tickTimers();
}

document.addEventListener('focusout', () => { if (deferred) setTimeout(requestRender, 60); });
let pointerDownAt = 0;
document.addEventListener('pointerdown', () => { pointerDownAt = Date.now(); }, true);
const pointerRelease = () => { pointerDownAt = 0; if (deferred) setTimeout(requestRender, 60); }; // after the click has fired
document.addEventListener('pointerup', pointerRelease, true);
document.addEventListener('pointercancel', pointerRelease, true);

// ---------- round timer (server-clock based) ----------
function tickTimers() {
  const s = S.settings;
  let text = '--:--';
  if (s?.round_active && s.round_ends_at) text = mmss(new Date(s.round_ends_at).getTime() - serverNow());
  document.querySelectorAll('[data-timer]').forEach((el) => { el.textContent = text; });
  const mr = S.matchRound;
  const mtext = mr && !mr.ended ? mmss(new Date(mr.ends_at).getTime() - serverNow()) : '00:00';
  document.querySelectorAll('[data-match-timer]').forEach((el) => { el.textContent = mtext; });
  // the round just ran out: repaint once so the suggestion panel closes everywhere
  const live = matchLive();
  if (live !== lastMatchLive) { lastMatchLive = live; requestRender(); }
}
let lastMatchLive = false;
setInterval(tickTimers, 1000);
setInterval(() => { if (S.loaded && (parseHash().name === 'tv' || S.kind === 'viewer')) { advanceSpotlight(); requestRender(); } }, 10000);

// ---------- event delegation ----------
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  fn(el.dataset.arg, el, e);
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (el) actions[el.dataset.change]?.(el.dataset.arg, el, e);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const el = e.target.closest('[data-enter]');
  if (!el) return;
  e.preventDefault();
  actions[el.dataset.enter]?.(el.dataset.arg, el, e);
});
document.getElementById('modalOverlay').addEventListener('click', (e) => { if (e.target.id === 'modalOverlay') closeModal(); });
actions.closeModal = closeModal;

// ---------- routing side-effects ----------
async function handleDeepLinks() {
  const { name, arg } = parseHash();
  if (name === 'scan' && arg && S.kind === 'participant') {
    history.replaceState(null, '', '#qr');
    await actions.scan(arg);
  }
  if (name === 'join') {
    history.replaceState(null, '', S.kind === 'participant' && arg ? '#qr' : '#hub');
    // A printed badge scanned with the phone camera while already logged in: count it as a scan
    if (S.kind === 'participant' && arg) await actions.scanCode(arg);
  }
}

window.addEventListener('hashchange', async () => {
  const { name, arg } = parseHash();
  // A join link opened while already signed in is treated as scanning that badge (handleDeepLinks).
  // To switch this phone to another person: Profile → log out, then enter their code.
  if (modalIsOpen()) closeModal();
  render();
  window.scrollTo({ top: 0 });
  handleDeepLinks();
});

// ---------- auth ----------
async function claim(code) {
  code = String(code || '').trim().toUpperCase();
  if (code.length !== 6) { toast('הקוד בן 6 תווים'); return; }
  const btn = document.getElementById('loginBtn');
  if (btn) btn.disabled = true;
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
      const { error } = await sb.auth.signInAnonymously();
      if (error) throw error;
    }
    const { error } = await sb.rpc('claim_invite', { p_code: code });
    if (error) throw error;
    if (parseHash().name === 'join') history.replaceState(null, '', '#hub');
    location.reload(); // clean start with the new identity
  } catch (e) {
    fail(e);
    if (btn) btn.disabled = false;
  }
}

actions.login = () => claim(document.getElementById('inviteCode')?.value);
actions.consent = async () => {
  if (!document.getElementById('consentBox')?.checked) { toast('יש לסמן את תיבת האישור'); return; }
  try {
    const { error } = await sb.rpc('give_consent');
    if (error) throw error;
    await start();
  } catch (e) { fail(e); }
};

function showLogin() {
  showChrome(false);
  const { name, arg } = parseHash();
  // A name badge (#scan/<id>) never logs anyone in: the scanner enters with THEIR OWN code first,
  // and the scan completes after login (the hash survives the reload in claim()).
  const scanNote = name === 'scan' && arg
    ? 'סרקתם תג שם של משתתף. כדי לראות את כרטיס השחקן שלו, היכנסו קודם עם הקוד האישי <b>שלכם</b> (מכרטיס הכניסה).<br/>'
      + 'האפליקציה פתוחה אצלכם באייקון במסך הבית? חזרו אליה וסרקו עם כפתור הסריקה שבתוכה.'
    : '';
  main.innerHTML = renderLogin(name === 'join' ? arg : '', scanNote);
  if (name === 'join' && arg) claim(arg); // personal entry card: one tap to enter
}

async function start() {
  main.innerHTML = '<div class="text-center text-slate-400 text-sm py-20">טוען את הכנס…</div>';
  await loadAll();
  subscribe();
  setRenderer(render);
  render();
  handleDeepLinks();
}

async function boot() {
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return showLogin();
    const { data: who, error } = await sb.rpc('whoami');
    if (error) throw error;
    if (!who?.kind) return showLogin();
    S.kind = who.kind;
    S.meId = who.id || null;
    if (who.needs_consent) {
      const { data: p } = await sb.from('participants').select('first_name,last_name').eq('id', who.id).single();
      showChrome(false);
      main.innerHTML = renderConsent(p ? `${p.first_name} ${p.last_name}` : 'המשתתף/ת');
      return;
    }
    await start();
  } catch (e) {
    fail(e);
    main.innerHTML = `<div class="text-center py-20 space-y-3"><p class="text-sm text-slate-600">לא הצלחנו להתחבר לשרת.</p>
      <button onclick="location.reload()" class="bg-indigo-600 text-white font-bold px-5 py-2.5 rounded-xl text-sm">ניסיון חוזר</button></div>`;
  }
}

// Safety net: even with realtime working, reread everything every 3 minutes while the app is on screen
setInterval(() => { if (S.loaded && !document.hidden) resyncSoon(0); }, 3 * 60 * 1000);

// Phones suspend tabs; realtime events missed while asleep are recovered by a full reload
let hiddenAt = 0;
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (S.loaded && Date.now() - hiddenAt > 20000) {
    try { if (!(await ensureBound())) return; await loadAll(); subscribe(); render(); } catch (e) { console.warn(e); }
  }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
