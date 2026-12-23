import { sb } from '../supabase.js';
import { S, me, P, avatar, imgUrl, bname, bshort, fullName, scanCount, hasScanned, matchLive, matchSecret } from '../store.js';
import { esc, br, actions, toast, fail, openModal, closeModal, loadScript, safeHandle, linkedinUrl, MATCH_HINTS } from '../util.js';
import { APP_URL } from '../config.js';
import { drawQR } from '../qr.js';

const JSQR_URL = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js';
export const badgeUrl = (id) => `${APP_URL}#scan/${id}`;

export function renderQR() {
  const m = me();
  const scanned = S.scans.filter((s) => s.scanner_id === m.id).map((s) => P(s.target_id)).filter(Boolean);
  return `
    <div class="space-y-4">
      <div class="bg-white rounded-3xl p-5 card-shadow border-2 border-indigo-100 text-center">
        <div class="inline-block px-3 py-1 rounded-full text-[11px] font-black ${br(m.branch_id).light} border mb-2">🪪 תג השם הדיגיטלי שלי</div>
        <div class="flex items-center justify-center gap-3 my-2">
          <img src="${esc(avatar(m))}" alt="" class="w-16 h-16 rounded-2xl object-cover border-2 border-indigo-200 shadow" />
          <div class="text-right">
            <h2 class="text-xl font-black text-slate-900">${esc(fullName(m))}</h2>
            <p class="text-xs font-bold text-slate-500">${esc(bname(m.branch_id))}</p>
            <p class="text-[11px] text-indigo-600 font-bold mt-0.5">סרקתי ${scanCount(m.id)} • ⭐ ${m.score} נק׳</p>
          </div>
        </div>
        ${m.hobbies.length ? `
        <div class="flex flex-wrap justify-center gap-1.5 mt-2">${m.hobbies.map((h) => `<span class="bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold px-2 py-0.5 rounded-full">#${esc(h)}</span>`).join('')}</div>` : ''}
        ${m.facts.length ? `
          <details class="mt-3 text-right bg-amber-50 border border-amber-200 rounded-2xl px-3 py-2">
            <summary class="text-xs font-black text-amber-900 cursor-pointer">🤫 העובדה המפתיעה שלי – 👁️ הצג</summary>
            <ul class="space-y-1 text-xs text-slate-800 mt-2">${m.facts.map((f) => `<li>💡 ${esc(f)}</li>`).join('')}</ul>
            <p class="text-[11px] text-amber-800 mt-1.5">רק את/ה רואה אותה. מי שיסרוק אותך יצטרך לנחש אותה בשיחה – אל תגלו בקלות 😉</p>
          </details>` : `<a href="#profile" class="block mt-3 text-[11px] font-bold text-amber-800">💡 הוסיפו עובדה מפתיעה בפרופיל – מי שיסרוק אתכם ינסה לנחש אותה</a>`}
        <div class="my-4 flex justify-center">
          <div id="myQrCodeBox" class="p-3 bg-white rounded-2xl border-2 border-dashed border-indigo-300"></div>
        </div>
        <p class="text-xs text-slate-500">הראו את המסך לקרוב משפחה כדי שיסרוק אתכם</p>
      </div>

      <button data-act="openScanner" class="w-full bg-emerald-600 text-white font-black py-4 rounded-2xl text-base shadow pulse-glow">📷 סריקת תג של קרוב משפחה</button>

      <div class="bg-white rounded-3xl p-4 card-shadow border border-slate-100">
        <h3 class="font-black text-sm text-slate-900 mb-2">קרובים שסרקתי (${scanned.length})</h3>
        ${scanned.length === 0 ? '<p class="text-xs text-slate-500">עוד לא סרקתם אף אחד. סריקה של קרוב משבט אחר שווה +50 נק׳.</p>' : ''}
        <div class="space-y-2">
          ${scanned.map((u) => `
            <button data-act="showPerson" data-arg="${u.id}" class="w-full flex items-center justify-between p-2.5 rounded-2xl border bg-emerald-50/50 border-emerald-200 text-right">
              <span class="flex items-center gap-2.5">
                <img src="${esc(avatar(u))}" alt="" class="w-10 h-10 rounded-xl object-cover" />
                <span>
                  <span class="font-extrabold text-xs text-slate-900 block">${esc(fullName(u))}</span>
                  <span class="text-[11px] text-slate-500">${esc(bshort(u.branch_id))} • גיל ${u.age}</span>
                </span>
              </span>
              <span class="text-xs font-bold text-emerald-700">פרטים</span>
            </button>`).join('')}
        </div>
      </div>
    </div>`;
}

export function mountQR() {
  const box = document.getElementById('myQrCodeBox');
  if (!box) return;
  const c = drawQR(document.createElement('canvas'), badgeUrl(S.meId), { size: 360, dark: '#000000' });
  c.style.cssText = 'width:200px;height:200px;image-rendering:pixelated';
  box.replaceChildren(c);
}

// ---------- person card after a scan ----------
export function showPerson(id, result = null, hint = null) {
  const m = me(), t = P(id);
  if (!t) return;
  const foreign = t.branch_id !== m.branch_id;
  // Live matching round + this person is my match: keep service/profession/hobbies for the conversation
  const secret = !!hint?.suggested || matchSecret(id);
  const shared = secret ? [] : m.hobbies.filter((h) => t.hobbies.some((x) => x.toLowerCase() === h.toLowerCase()));
  const opener = secret ? `היי ${t.first_name}! המערכת אומרת שיש לנו משהו משותף – בוא/י נגלה מה 🧩`
    : shared.length
    ? `היי ${t.first_name}! ראיתי שגם את/ה בעניין של ${shared[0]} – איך התחלת עם זה?`
    : t.facts.length ? `היי ${t.first_name}! שמעתי שיש עליך עובדה מפתיעה – מותר לי לנחש? 🤔` : `היי ${t.first_name}! מאיזה צד של המשפחה את/ה?`;
  const badge = result
    ? (result.is_new
        ? (foreign ? `🚨 קרוב משבט אחר! (+${result.points} נק׳)` : `✅ קרוב מאותו שבט (+${result.points} נק׳)`)
        : 'כבר סרקתם את התג הזה')
    : (foreign ? 'שבט אחר' : 'אותו שבט');
  const insta = safeHandle(t.instagram);
  const linkedin = linkedinUrl(t.linkedin);

  openModal(`
    <div class="text-center">
      <div class="inline-block px-3 py-1 rounded-full text-xs font-black mb-2 ${foreign ? 'bg-amber-400 text-slate-950' : 'bg-emerald-100 text-emerald-800'}">${badge}</div>
      ${imgUrl(t.avatar_path)
        ? `<img src="${esc(imgUrl(t.avatar_path))}" alt="${esc(fullName(t))}" class="w-full max-w-[18rem] aspect-square rounded-3xl object-cover mx-auto border-4 border-indigo-100 shadow-md bg-slate-200" />`
        : `<img src="${esc(avatar(t))}" alt="" class="w-20 h-20 rounded-2xl object-cover mx-auto border-4 border-indigo-100 shadow-md" />`}
      ${hint?.suggested ? `
        <div class="bg-gradient-to-l from-fuchsia-600 to-purple-700 text-white rounded-2xl p-3 mt-3 text-right shadow">
          <div class="font-black text-base">🧩 יש לכם משהו לפצח!</div>
          <ul class="text-sm font-bold mt-1 space-y-0.5">${hint.categories.map((c) => `<li>${MATCH_HINTS[c] || '✨ מכנה משותף'}</li>`).join('')}</ul>
          <p class="text-[11px] opacity-90 mt-1">גלו בשיחה מה בדיוק משותף לכם 😉</p>
          ${hint.points ? `<div class="mt-1.5 bg-white/20 rounded-xl px-2 py-1 text-sm font-black">🏆 +${hint.points} נק׳ על מציאת ההתאמה!</div>` : ''}
        </div>` : ''}
      <h3 class="text-xl font-black text-slate-900 mt-2">${esc(fullName(t))}</h3>
      <p class="text-xs font-bold text-indigo-700">${esc(bname(t.branch_id))}${t.generation ? ' • ' + esc(t.generation) : ''}</p>
      ${t.bio ? `<p class="text-xs text-slate-600 mt-1">${esc(t.bio)}</p>` : ''}
      ${secret ? `
        <div class="bg-slate-100 rounded-2xl p-3 mt-3 text-xs text-slate-600 font-bold">🔒 השירות, העיסוק והתחביבים מוסתרים בזמן סבב השידוכים – זה מה שצריך לפצח בשיחה. הם יופיעו שוב בסיום הסבב.</div>` : ''}
      ${!secret && (t.profession || t.army) ? `
        <div class="grid grid-cols-2 gap-2 mt-3 text-right text-xs">
          ${t.profession ? `<div class="bg-slate-50 p-2 rounded-xl border border-slate-100 ${t.army ? '' : 'col-span-2'}"><div class="text-[10px] text-slate-400 font-bold">💼 מקצוע / עיסוק</div><div class="font-bold text-slate-800">${esc(t.profession)}</div></div>` : ''}
          ${t.army ? `<div class="bg-slate-50 p-2 rounded-xl border border-slate-100 ${t.profession ? '' : 'col-span-2'}"><div class="text-[10px] text-slate-400 font-bold">🎖️ שירות / מסגרת</div><div class="font-bold text-slate-800">${esc(t.army)}</div></div>` : ''}
        </div>` : ''}
      ${!secret && t.hobbies.length ? `
        <div class="flex flex-wrap justify-center gap-1.5 mt-2">${t.hobbies.map((h) => `<span class="bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold px-2 py-0.5 rounded-full">#${esc(h)}</span>`).join('')}</div>` : ''}
      ${t.facts.length ? `
        <div class="bg-amber-50 rounded-2xl p-3 mt-3 text-right border border-amber-200">
          <div class="text-xs font-black text-amber-900">🤫 ל${esc(t.first_name)} יש ${t.facts.length === 1 ? 'עובדה מפתיעה' : t.facts.length + ' עובדות מפתיעות'}</div>
          <p class="text-[11px] text-amber-800 mt-0.5">היא לא מוצגת כאן – נסו לנחש אותה בשיחה!</p>
        </div>` : ''}
      <div class="bg-indigo-50 rounded-2xl p-3 mt-2.5 text-right border border-indigo-200">
        <div class="text-[11px] font-black text-indigo-800 mb-1">💬 משפט פתיחה</div>
        <p class="text-xs font-bold text-slate-800">${esc(opener)}</p>
      </div>
      ${linkedin ? `
        <a href="${esc(linkedin)}" target="_blank" rel="noopener" class="mt-3 flex items-center justify-center gap-2 bg-[#0a66c2] text-white text-sm font-extrabold py-2.5 rounded-xl">💼 הפרופיל של ${esc(t.first_name)} ב-LinkedIn</a>` : ''}
      ${(insta || t.facebook) ? `
        <div class="flex gap-2 mt-3">
          ${insta ? `<a href="https://instagram.com/${insta}" target="_blank" rel="noopener" class="flex-1 bg-pink-600 text-white text-xs font-bold py-2 rounded-xl" dir="ltr">📷 @${esc(insta)}</a>` : ''}
          ${t.facebook ? `<a href="https://www.facebook.com/search/top?q=${encodeURIComponent(t.facebook)}" target="_blank" rel="noopener" class="flex-1 bg-blue-600 text-white text-xs font-bold py-2 rounded-xl">📘 ${esc(t.facebook)}</a>` : ''}
        </div>` : ''}
      <div class="flex gap-2 mt-3">
        <button data-act="openChat" data-arg="${t.id}" class="flex-1 bg-emerald-600 text-white font-extrabold py-2.5 rounded-xl text-xs">💬 הודעה בצ׳ט</button>
        <button data-act="closeModal" class="px-4 py-2.5 bg-slate-200 text-slate-800 font-bold rounded-xl text-xs">סגירה</button>
      </div>
    </div>`);
}

// During a live matching round: the shared categories with this person, if they were suggested.
// Best effort - a failure here must never block the scan itself.
async function matchHint(id) {
  if (!matchLive()) return null;
  try {
    const { data, error } = await sb.rpc('match_hint', { p_other: id });
    return error ? null : data;
  } catch { return null; }
}

// ---------- in-app camera scanner ----------
let stream = null;
const parseScan = (text) => (String(text).match(/#scan\/([0-9a-f-]{36})/i) || [])[1] || null;
// Printed name badges carry #join/<code> (so a fresh phone can log in with one scan)
const parseBadge = (text) => (String(text).match(/#join\/([A-Z2-9]{6})\b/i) || [])[1] || null;

function stopScanner() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
}

Object.assign(actions, {
  showPerson: (id) => showPerson(id),

  async scan(id) {
    if (id === S.meId) { toast('זה התג שלך 🙂'); return; }
    try {
      const { data, error } = await sb.rpc('scan_participant', { p_target: id });
      if (error) throw error;
      showPerson(id, data, await matchHint(id));
    } catch (e) { fail(e); }
  },

  // Scan of a printed badge by a logged-in player: counts as a scan of its owner,
  // never switches this phone to the owner's profile.
  async scanCode(code) {
    try {
      const { data, error } = await sb.rpc('scan_by_code', { p_code: code });
      if (error) throw error;
      if (data.self) { toast('זה התג שלך 🙂'); return; }
      showPerson(data.target_id, data, await matchHint(data.target_id));
    } catch (e) { fail(e); }
  },

  async openScanner() {
    openModal(`
      <div class="space-y-3 text-center">
        <h3 class="font-black text-base text-slate-900">כוונו את המצלמה לתג ה-QR</h3>
        <video id="scanVideo" playsinline muted class="w-full aspect-square object-cover rounded-2xl bg-slate-900"></video>
        <p class="text-[11px] text-slate-500">אפשר גם לסרוק עם אפליקציית המצלמה הרגילה של הטלפון</p>
        <button data-act="closeModal" class="w-full bg-slate-200 text-slate-800 font-bold py-2.5 rounded-xl text-xs">סגירה</button>
      </div>`, { onClose: stopScanner });

    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch {
      toast('אין גישה למצלמה. אשרו הרשאת מצלמה בהגדרות הדפדפן, או סרקו עם אפליקציית המצלמה.');
      return;
    }
    const video = document.getElementById('scanVideo');
    if (!video) { stopScanner(); return; }
    video.srcObject = stream;
    await video.play().catch(() => {});

    // Native detector on Chrome/Android; jsQR fallback for iOS Safari
    const detector = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
    if (!detector) await loadScript(JSQR_URL).catch(() => {});
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const tick = async () => {
      if (!stream) return;
      let text = null;
      if (video.readyState >= 2) {
        if (detector) {
          const codes = await detector.detect(video).catch(() => []);
          text = codes[0]?.rawValue;
        } else if (window.jsQR) {
          const s = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight)); // cap CPU on old phones
          canvas.width = Math.round(video.videoWidth * s);
          canvas.height = Math.round(video.videoHeight * s);
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          text = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data;
        }
      }
      const id = text && parseScan(text);
      const code = text && !id && parseBadge(text);
      if (id || code) {
        if (navigator.vibrate) navigator.vibrate(60);
        closeModal(); // also stops the camera via onClose
        if (id) actions.scan(id); else actions.scanCode(code);
        return;
      }
      if (text) toast('זה לא תג של הכנס');
      setTimeout(tick, 200); // ~5 fps is plenty and saves battery
    };
    tick();
  },
});
