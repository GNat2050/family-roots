import { qrSvg } from './qr.js';
// Shared helpers: escaping, UI primitives, action registry, images.

// Every user-provided string goes through esc() before entering innerHTML.
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Tailwind classes per branch id (names come from the DB)
export const BR = {
  1: { bg: 'bg-indigo-600',  light: 'bg-indigo-50 text-indigo-700 border-indigo-200',  hex: '#4f46e5' },
  2: { bg: 'bg-emerald-600', light: 'bg-emerald-50 text-emerald-700 border-emerald-200', hex: '#059669' },
  3: { bg: 'bg-amber-600',   light: 'bg-amber-50 text-amber-800 border-amber-200',       hex: '#d97706' },
  4: { bg: 'bg-rose-600',    light: 'bg-rose-50 text-rose-700 border-rose-200',          hex: '#e11d48' },
};
export const br = (id) => BR[id] || BR[1];

export const STICKERS = [
  { id: 'none',    label: 'ללא מסגרת',                  badge: '' },
  { id: 'sheep',   label: '🐑 הכבשה השחורה המוצלחת',   badge: '🐑 הכבשה השחורה' },
  { id: 'root',    label: '🌳 שורש עמוק',              badge: '🌳 שורש עמוק' },
  { id: 'founder', label: '👑 דור המייסדים',           badge: '👑 דור המייסדים' },
  { id: 'bridge',  label: '🌉 שגריר השלום המשפחתי',    badge: '🌉 שגריר השלום' },
  { id: 'junior',  label: '⚡ הדור הבא (10+)',          badge: '⚡ הדור הבא' },
];

// ---------- action registry (event delegation; no inline JS in templates) ----------
export const actions = {};

let renderer = null, renderTimer = null;
export const setRenderer = (fn) => { renderer = fn; };
// Throttled, not debounced: at most one repaint per 120 ms, and never starved. (A debounce that
// restarts on every call never fires while realtime events keep arriving faster than 120 ms.)
export function requestRender() {
  if (renderTimer) return;
  renderTimer = setTimeout(() => { renderTimer = null; if (renderer) renderer(); }, 120);
}

// ---------- toast / modal ----------
export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add('hidden'), 3500);
}

let modalOnClose = null;
export function openModal(html, { onClose } = {}) {
  if (modalOnClose) { const f = modalOnClose; modalOnClose = null; f(); }
  document.getElementById('modalContent').innerHTML = html;
  document.getElementById('modalOverlay').classList.remove('hidden');
  modalOnClose = onClose || null;
}
export function closeModal() {
  document.getElementById('modalOverlay').classList.add('hidden');
  if (modalOnClose) { const f = modalOnClose; modalOnClose = null; f(); }
}
// In-app yes/no dialog. Used instead of window.confirm(), which some in-app browsers
// (links opened from social apps) block silently: the button then seems to do nothing.
export function confirmModal(message, { ok = 'אישור', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    actions._confirmYes = () => { finish(true); closeModal(); };
    openModal(`
      <p class="text-sm font-bold text-slate-800 leading-relaxed">${esc(message)}</p>
      <div class="grid grid-cols-2 gap-2 mt-4">
        <button data-act="_confirmYes" class="${danger ? 'bg-rose-600' : 'bg-indigo-600'} text-white font-extrabold py-3 rounded-xl text-sm">${esc(ok)}</button>
        <button data-act="closeModal" class="bg-slate-100 text-slate-700 font-bold py-3 rounded-xl text-sm">ביטול</button>
      </div>`, { onClose: () => finish(false) });
  });
}
export const modalIsOpen = () => !document.getElementById('modalOverlay').classList.contains('hidden');

// ---------- errors ----------
const ERRORS = {
  INVALID_CODE: 'הקוד לא נמצא. בדקו את 6 התווים ונסו שוב.',
  NOT_REGISTERED: 'המכשיר לא מחובר למשתתף. היכנסו מחדש עם הקוד האישי.',
  ROUND_CLOSED: 'הסבב סגור כרגע. חכו להזנקת הסבב הבא.',
  REASON_REQUIRED: 'כתבו או בחרו מכנה משותף לפני בקשת הקלף.',
  ALREADY_YOURS: 'הקלף הזה כבר אצלך.',
  CARD_NOT_FOUND: 'הקלף לא זמין יותר. רעננו את המסך.',
  PRESET_ONLY: 'בצ׳ט עם משתתפים צעירים אפשר לשלוח רק הודעות מוכנות.',
  SLOW_DOWN: 'יותר מדי הודעות ברצף. נסו שוב בעוד כמה שניות.',
  EMPTY_MESSAGE: 'ההודעה ריקה.',
  SELF_SCAN: 'זה התג שלך 🙂',
  UNKNOWN_PARTICIPANT: 'התג לא מזוהה. ודאו שסורקים תג מהאפליקציה של הכנס.',
  ADMIN_ONLY: 'הפעולה זמינה למנהלים בלבד.',
  MASTER_ONLY: 'הפעולה זמינה למנהל הראשי בלבד.',
  OTHER_BRANCH: 'אפשר לנהל רק משתתפים מהשבט שלך.',
  NAME_REQUIRED: 'נא למלא שם פרטי.',
  NO_PLAYERS: 'אין עדיין משתתפים מחוברים לחלוקת קלפים.',
  BAD_PATH: 'העלאת התמונה נכשלה. נסו שוב.',
  SELF_ROLE: 'אי אפשר לשנות את ההרשאה של עצמך.',
  BRANCH_NAME: 'שם השבט: שם מלא עד 60 תווים ושם קצר עד 12 תווים, שניהם חובה.',
  BRANCH_NOT_FOUND: 'השבט לא נמצא. רעננו את המסך.',
  MOMENT_NOT_FOUND: 'התמונה כבר נמחקה.',
  SCREEN_LIMIT: 'הגעתם ל-30 תמונות למסך. מחקו תמונה כדי להעלות חדשה.',
  NOT_YOURS: 'אפשר למחוק רק תמונות שהעליתם.',
  AGE_NEEDS_ADMIN: 'העלאת גיל למשתתפים מתחת ל-18 נעשית דרך מוביל/ת השבט.',
  BAD_AGE: 'גיל לא תקין (1–120).',
  BAD_ROUND_SETTINGS: 'משך הסבב 1–60 דקות, ועד 10 הצעות לשחקן.',
  NOT_DUPLICATE: 'שני המשתתפים לא באותו שם, ולכן זו לא כפילות.',
  DUP_ACTIVE: 'אי אפשר למחוק את הרשומה הזו: היא מחוברת לטלפון, צברה נקודות או שיש לה הרשאת ניהול.',
  NOT_FOUND: 'המשתתף לא נמצא. רעננו את המסך.',
};
// Storage/RLS refusal: in practice the device lost its binding (code used on another device)
const UNBOUND_MSG = 'הטלפון הזה כבר לא מחובר לפרופיל שלך (הקוד הוזן בטלפון או בדפדפן אחר, או שהונפק לך קוד חדש). היכנסו שוב עם הקוד האישי.';
export function errMsg(error) {
  const m = String(error?.message || error || '');
  const key = Object.keys(ERRORS).find((k) => m.includes(k));
  if (key) return ERRORS[key];
  if (/row-level security|row level security/i.test(m)) return UNBOUND_MSG;
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'אין חיבור לרשת. בדקו קליטה ונסו שוב.';
  return 'משהו השתבש: ' + m.slice(0, 80);
}
export function fail(error) { console.error(error); toast(errMsg(error)); }

// ---------- formatting ----------
export const hm = (iso) => {
  const d = new Date(iso);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};
export const mmss = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};
export const safeHandle = (h) => String(h || '').replace(/[^A-Za-z0-9._]/g, '');
// Category of a matching-round hint -> what the player is told (never the shared value itself)
export const MATCH_HINTS = {
  army: '🎖️ משהו משותף מהשירות הצבאי',
  hobby: '🎯 תחביב משותף',
  profession: '💼 עיסוק או מקצוע דומה',
};

// LinkedIn: the server stores only the profile slug; mirror its filter and always build the real URL
export const linkedinUrl = (slug) => {
  const s = String(slug || '').replace(/[^\p{L}\p{N}_%-]/gu, '');
  return s ? `https://www.linkedin.com/in/${s}/` : '';
};

// Initials avatar (no external image hosts)
export function initialsAvatar(p) {
  const txt = ((p?.first_name || '?')[0] + (p?.last_name || ' ')[0]).trim();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${br(p?.branch_id).hex}"/>`
    + `<text x="50" y="62" font-size="38" font-family="Arial" font-weight="700" fill="#fff" text-anchor="middle">${esc(txt)}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// ---------- images: shrink on the phone before upload (venue bandwidth) ----------
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('IMAGE_DECODE')); };
    img.src = url;
  });
}
const toJpeg = (canvas, q) => new Promise((res) => canvas.toBlob(res, 'image/jpeg', q));

export async function compressImage(file, maxDim = 1280, quality = 0.78) {
  const img = await loadImage(file);
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return toJpeg(c, quality);
}

export async function squareImage(file, size = 512, quality = 0.82) {
  const img = await loadImage(file);
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
  return toJpeg(c, quality);
}

export function download(filename, content, mime) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// Printable pages (badges, entry cards, certificates, keepsake book) open in a NEW WINDOW with a
// print / save-as-PDF bar, instead of downloading an .html file: a blob download does nothing in
// an iPhone home-screen app and is hard to open from a phone's downloads folder.
// Call openPrintWindow() synchronously inside the click (browsers block pop-ups opened later,
// e.g. after an await), then showPrintable() when the page is ready.
const PRINT_BAR = `<div class="pbar" style="position:sticky;top:0;z-index:9;display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;padding:10px;background:#1e1b4b;color:#fff;font:700 14px Arial,sans-serif" dir="rtl">
  <button onclick="window.print()" style="font:900 16px Arial,sans-serif;padding:10px 18px;border:0;border-radius:12px;background:#fbbf24;color:#1e1b4b;cursor:pointer">🖨️ הדפסה / שמירה כ-PDF</button>
  <span>בהדפסה: גודל בפועל / Scale 100% • לשמירת קובץ: יעד ההדפסה „שמירה כ-PDF”</span>
</div><style>@media print { .pbar { display: none !important; } }</style>`;

export function openPrintWindow() {
  const w = window.open('', '_blank');
  if (w) {
    try { w.document.write('<!DOCTYPE html><meta charset="UTF-8"><title>מכין…</title><body dir="rtl" style="font:700 18px Arial,sans-serif;padding:40px;text-align:center">⏳ מכין את הקובץ להדפסה…</body>'); w.document.close(); } catch { /* cross-origin quirk: ignore */ }
  }
  return w;
}

export function showPrintable(w, filename, html) {
  const page = html.replace(/<body([^>]*)>/i, (m) => m + PRINT_BAR);
  const blob = new Blob([page], { type: 'text/html' });
  if (w && !w.closed) {
    const url = URL.createObjectURL(blob);
    w.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000); // keep alive while the window is in use
    toast('נפתח בחלון חדש – משם מדפיסים או שומרים כ-PDF');
  } else {
    download(filename, blob); // pop-up blocked: fall back to a file download
    toast('החלון נחסם בדפדפן – הקובץ הורד במקום. פתחו אותו מתיקיית ההורדות.');
  }
}

export function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = Object.assign(document.createElement('script'), { src, onload: resolve, onerror: reject });
    document.head.appendChild(s);
  });
}

// QR as a vector SVG data URL (local encoder, sharp at any print size)
export function qrDataUrl(text) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(qrSvg(text, { dark: '#000000' }));
}
