import { sb } from '../supabase.js';
import { S, me, isMaster, loadAll, loadAdmin, loadParticipants, loadMatches, matchLive, bshort, bname, fullName, scanCount, imgUrl, avatar } from '../store.js';
import { esc, actions, toast, fail, openModal, closeModal, download, hm, qrDataUrl, requestRender, confirmModal, openPrintWindow, showPrintable } from '../util.js';
import { APP_URL } from '../config.js';
import { badgeUrl } from './qr.js';

const box = (inner) => `<div class="bg-white rounded-3xl p-4 card-shadow border border-slate-100 space-y-3">${inner}</div>`;
const inp = (id, ph, extra = '') => `<input id="${id}" placeholder="${ph}" ${extra} class="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm" />`;

async function rpc(name, args) {
  const { data, error } = await sb.rpc(name, args);
  if (error) throw error;
  return data;
}
// Unsaved branch-name edits survive a realtime repaint (render is deferred only while a field has focus)
const branchDrafts = {};
const draftOf = (b, field) => branchDrafts[`${field}${b.id}`] ?? b[field];

// After any admin change reread participants too: don't rely on realtime for what the admin just did
const refreshAdmin = async () => { await Promise.all([loadAdmin(), loadParticipants()]); requestRender(); };

// Same normalisation as _name_key() on the server: ignore spaces, quotes, geresh, hyphens, case
export const nameKey = (first, last) => `${first || ''}${last || ''}`.replace(/[\s"׳'`-]/g, '').toLowerCase();
const duplicateGroups = () => {
  const by = new Map();
  for (const p of S.participants.values()) {
    const k = nameKey(p.first_name, p.last_name);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(p);
  }
  // Keep-first order: linked to a phone, then more points, then older
  return [...by.values()].filter((g) => g.length > 1).map((g) => g.sort((a, b) =>
    (!!b.auth_uid - !!a.auth_uid) || (b.score - a.score) || String(a.created_at).localeCompare(String(b.created_at))));
};

export function renderAdmin(mode) {
  const m = me();
  const master = isMaster();
  return `
    <div class="space-y-4">
      <div class="bg-slate-900 text-white rounded-3xl p-4 shadow-md">
        <span class="bg-amber-400 text-slate-950 text-[10px] font-black px-2 py-0.5 rounded-full">
          ${master ? '👑 מנהל ראשי' : `🛡️ מוביל/ת ${esc(bshort(m.branch_id))}`}
        </span>
        <h2 class="font-black text-base mt-1">${esc(fullName(m))}</h2>
      </div>
      <div class="grid grid-cols-2 gap-2 bg-slate-200 p-1 rounded-2xl">
        <a href="#admin"  class="py-2 rounded-xl text-xs font-black text-center ${mode === 'setup' ? 'bg-white text-slate-900 shadow' : 'text-slate-600'}">⚙️ הקמה וסבבים</a>
        <a href="#export" class="py-2 rounded-xl text-xs font-black text-center ${mode === 'export' ? 'bg-white text-slate-900 shadow' : 'text-slate-600'}">🎁 תשורות והורדות</a>
      </div>
      ${mode === 'setup' ? renderSetup(master, m) : renderExport()}
    </div>`;
}

function renderDuplicates() {
  const groups = duplicateGroups();
  if (!groups.length) return '';
  const codeOf = (id) => S.invites.find((i) => i.participant_id === id)?.code || '—';
  const day = (iso) => (iso ? new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' }) + ' ' + hm(iso) : '');
  return box(`
    <h3 class="font-black text-sm text-slate-900">🧑‍🤝‍🧑 שמות כפולים (${groups.length})</h3>
    <p class="text-[11px] text-slate-500">אותו שם מופיע יותר מפעם אחת. הרשומה הראשונה בכל קבוצה היא זו שכדאי להשאיר (מחוברת לטלפון / עם נקודות / הוותיקה).
      מחיקת כפיל מעבירה את הקלפים שלו לרשומה שנשארת. הקוד של הכפיל יפסיק לעבוד, אז אם כבר מסרתם אותו לאדם – תנו לו את הקוד של הרשומה שנשארת.
      אם אלה שני אנשים שונים באותו שם – אל תמחקו, ועדיף להוסיף לאחד מהם סימן מבדיל בשם.</p>
    ${groups.map((g) => `
      <div class="border border-amber-200 bg-amber-50/60 rounded-2xl p-2 space-y-1.5">
        ${g.map((p, i) => `
          <div class="bg-white rounded-xl border border-slate-100 p-2 text-xs">
            <div class="flex items-center justify-between gap-2">
              <span class="font-extrabold">${i === 0 ? '✅ ' : ''}${esc(fullName(p))}</span>
              <span class="font-mono font-black tracking-widest" dir="ltr">${esc(codeOf(p.id))}</span>
            </div>
            <div class="text-[11px] text-slate-500 mt-0.5">גיל ${p.age} • ${esc(bshort(p.branch_id))} • ${p.score} נק׳ •
              ${p.auth_uid ? '<span class="text-emerald-700 font-bold">● מחובר</span>' : '○ לא התחבר'} • נוצר ${day(p.created_at)}
              ${p.generation ? ' • ' + esc(p.generation) : ''}</div>
            <div class="flex gap-1.5 mt-1.5">
              <button data-act="editParticipant" data-arg="${p.id}" class="bg-white border border-slate-200 px-2 py-1 rounded-lg font-bold">✏️ עריכה</button>
              ${i > 0 && !p.auth_uid && p.score === 0 && p.role === 'player'
                ? `<button data-act="removeDuplicate" data-arg="${p.id}|${g[0].id}" class="bg-rose-600 text-white px-2 py-1 rounded-lg font-bold">🗑️ מחיקת הכפיל</button>`
                : i > 0 ? '<span class="text-[11px] text-slate-400 self-center">מחובר/פעיל – לא נמחק אוטומטית</span>' : ''}
            </div>
          </div>`).join('')}
      </div>`).join('')}
  `);
}

function renderSetup(master, m) {
  const s = S.settings;
  const roster = [...S.participants.values()]
    .filter((p) => master || p.branch_id === m.branch_id)
    .sort((a, b) => a.branch_id - b.branch_id || a.first_name.localeCompare(b.first_name, 'he'));
  const codeOf = (id) => S.invites.find((i) => i.participant_id === id)?.code || '—';
  const connected = roster.filter((p) => p.auth_uid).length;
  const viewerCodes = S.invites.filter((i) => i.kind === 'viewer');

  return `
    ${master ? box(`
      <h3 class="font-black text-sm text-slate-900">⏱️ סבבים ושולחנות</h3>
      <div class="grid grid-cols-3 gap-2 text-xs">
        <label class="block"><span class="font-bold text-slate-500 block mb-1">דקות לסבב</span>
          <input id="cfgDuration" type="number" min="1" max="60" value="${s.round_duration_min}" class="w-full border border-slate-200 rounded-xl px-2 py-2 font-bold" /></label>
        <label class="block"><span class="font-bold text-slate-500 block mb-1">מקס׳ לשבט בשולחן</span>
          <input id="cfgMaxBranch" type="number" min="1" max="10" value="${s.max_per_branch_per_table}" class="w-full border border-slate-200 rounded-xl px-2 py-2 font-bold" /></label>
        <label class="block"><span class="font-bold text-slate-500 block mb-1">אנשים בשולחן</span>
          <input id="cfgTableSize" type="number" min="2" max="20" value="${s.table_size}" class="w-full border border-slate-200 rounded-xl px-2 py-2 font-bold" /></label>
      </div>
      <button data-act="startRound" class="w-full bg-emerald-600 text-white font-extrabold py-3 rounded-xl text-sm shadow">🚀 הזנקת סבב #${s.round_number + 1} והגרלת שולחנות</button>
      <div class="grid grid-cols-3 gap-2">
        <button data-act="endRound" class="bg-slate-200 text-slate-800 font-bold py-2 rounded-xl text-xs">⏹️ סיום סבב</button>
        <button data-act="dealCards" class="bg-amber-500 text-slate-950 font-extrabold py-2 rounded-xl text-xs">🃏 חלוקת קלפים</button>
        <button data-act="stageSnapshot" class="bg-rose-600 text-white font-extrabold py-2 rounded-xl text-xs">📸 רגע מהבמה</button>
      </div>
      <p class="text-[11px] text-slate-500">ההגרלה וחלוקת הקלפים כוללות רק משתתפים שהתחברו (${[...S.participants.values()].filter((p) => p.auth_uid).length}). קלפים במערכת: ${S.cards.size}.</p>
    `) : ''}

    ${master ? box(`
      <h3 class="font-black text-sm text-slate-900">🔄 איפוס ניקוד לפני תחילת המשחק</h3>
      <p class="text-[11px] text-slate-500">מאפס את הנקודות והרביעיות של כולם, ומוחק את היסטוריית הסריקות, המפגשים וסבבי השידוכים – כדי שאפשר יהיה לצבור הכול מחדש.
        לא נוגע בפרופילים, תמונות, אלבום, צ׳טים וקלפים. מומלץ להוריד קודם גיבוי (תשורות והורדות ← גיבוי JSON).</p>
      <button data-act="resetScores" class="w-full bg-white border-2 border-rose-300 text-rose-700 font-extrabold py-2.5 rounded-xl text-sm">🔄 איפוס הניקוד של כולם</button>
    `) : ''}

    ${master ? box(`
      <h3 class="font-black text-sm text-slate-900">🧩 סבב שידוכים</h3>
      <p class="text-[11px] text-slate-500">כל שחקן מגיל 16 שמחובר לאפליקציה מקבל הצעות לאנשים שיש לו איתם מכנה משותף – שירות צבאי, תחביב או מקצוע – בהפרש גילאים של עד 15 שנה.
        ההצעות לא מגלות מה משותף. סריקת ה-QR של התאמה במהלך הסבב נותנת רמז לפצח בשיחה.</p>
      ${matchLive() ? `<div class="bg-fuchsia-50 border border-fuchsia-200 text-fuchsia-900 rounded-xl px-3 py-2 text-sm font-black flex justify-between"><span>סבב #${S.matchRound.id} פעיל</span><span data-match-timer>--:--</span></div>` : ''}
      <div class="grid grid-cols-2 gap-2 text-xs">
        <label class="block"><span class="font-bold text-slate-500 block mb-1">דקות לסבב</span>
          <input id="mrMinutes" type="number" min="1" max="60" value="5" class="w-full border border-slate-200 rounded-xl px-2 py-2 font-bold" /></label>
        <label class="block"><span class="font-bold text-slate-500 block mb-1">הצעות לכל שחקן</span>
          <input id="mrPer" type="number" min="1" max="10" value="3" class="w-full border border-slate-200 rounded-xl px-2 py-2 font-bold" /></label>
      </div>
      <div class="grid grid-cols-3 gap-2">
        <button data-act="startMatchRound" class="col-span-2 bg-fuchsia-600 text-white font-extrabold py-3 rounded-xl text-sm shadow">🧩 הפעלת סבב שידוכים</button>
        <button data-act="endMatchRound" ${matchLive() ? '' : 'disabled'} class="bg-slate-200 text-slate-800 font-bold py-3 rounded-xl text-xs">⏹️ סיום</button>
      </div>
    `) : ''}

    ${master ? box(`
      <h3 class="font-black text-sm text-slate-900">🌳 שמות השבטים</h3>
      <p class="text-[11px] text-slate-500">שם מלא מופיע ברשימות, בכרטיסי ההזמנה ובתעודות. שם קצר (עד 12 תווים) מופיע בתגים, בשולחנות ובמסך האולם.</p>
      ${[...S.branches.values()].sort((a, b) => a.id - b.id).map((b) => `
        <div class="flex items-center gap-2">
          <span class="w-3 h-3 rounded-full shrink-0" style="background:${esc(b.color)}"></span>
          <input id="bName${b.id}" value="${esc(draftOf(b, 'name'))}" data-change="branchDraft" data-arg="${b.id}" maxlength="60" placeholder="שם מלא" class="flex-1 min-w-0 border border-slate-200 rounded-xl px-2 py-2 text-xs" />
          <input id="bShort${b.id}" value="${esc(draftOf(b, 'short'))}" data-change="branchDraft" data-arg="${b.id}" maxlength="12" placeholder="שם קצר" class="w-24 border border-slate-200 rounded-xl px-2 py-2 text-xs font-bold" />
          <button data-act="renameBranch" data-arg="${b.id}" class="bg-slate-800 text-white font-bold px-3 py-2 rounded-xl text-xs shrink-0">שמירה</button>
        </div>`).join('')}
    `) : ''}

    ${box(`
      <h3 class="font-black text-sm text-slate-900">➕ הוספת משתתף</h3>
      <div class="grid grid-cols-2 gap-2">
        ${inp('nFirst', 'שם פרטי')}${inp('nLast', 'שם משפחה')}
        ${inp('nAge', 'גיל', 'type="number" min="1" max="120"')}
        <select id="nBranch" ${master ? '' : 'disabled'} class="border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold">
          ${[...S.branches.values()].map((b) => `<option value="${b.id}" ${b.id === m.branch_id ? 'selected' : ''}>${esc(b.short)}</option>`).join('')}
        </select>
      </div>
      ${inp('nGen', 'מיקום בעץ (למשל: דור 3 • נכד לסבא אברהם)')}
      ${inp('nProf', 'מקצוע / עיסוק')}
      ${inp('nHobbies', 'תחביבים, מופרדים בפסיק')}
      ${inp('nFact', 'עובדה מפתיעה ראשונה')}
      <button data-act="addParticipant" class="w-full bg-indigo-600 text-white font-extrabold py-2.5 rounded-xl text-sm">שמירה והנפקת קוד</button>
    `)}

    ${box(`
      <h3 class="font-black text-sm text-slate-900">📥 ייבוא משתתפים (העתק-הדבק מאקסל)</h3>
      <p class="text-[11px] text-slate-500">שורה לכל משתתף, עמודות מופרדות בפסיק או בטאב:<br/>
        <code class="bg-slate-100 px-1 rounded">שם פרטי, שם משפחה, גיל, שבט (1-4), מקצוע, תחביבים מופרדים ב-;</code></p>
      <textarea id="csvPeople" rows="4" dir="rtl" placeholder="יעל, מזרחי, 14, 2, תלמידה, ריקוד;שחייה" class="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-mono"></textarea>
      <button data-act="importPeople" class="w-full bg-slate-800 text-white font-extrabold py-2 rounded-xl text-xs">ייבוא</button>
    `)}

    ${master ? box(`
      <h3 class="font-black text-sm text-slate-900">🃏 ייבוא קלפים</h3>
      <p class="text-[11px] text-slate-500">כל סדרה = 4 קלפים עם אותו שם סדרה. לכ-50 משתתפים צריך 35–40 סדרות.<br/>
        <code class="bg-slate-100 px-1 rounded">סדרה, כותרת הקלף, שבט (1-4), תגית, רמז</code></p>
      <textarea id="csvCards" rows="4" dir="rtl" placeholder="חתונות במשפחה, החופה בצפת, 1, חגיגות, 1972 – החתונה הראשונה בצפון" class="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-mono"></textarea>
      <button data-act="importCards" class="w-full bg-slate-800 text-white font-extrabold py-2 rounded-xl text-xs">ייבוא קלפים</button>
    `) : ''}

    ${master ? renderDuplicates() : ''}

    ${box(`
      <div class="flex items-center justify-between">
        <h3 class="font-black text-sm text-slate-900">📋 משתתפים (${roster.length})</h3>
        <span class="text-[11px] font-bold text-emerald-700">מחוברים: ${connected}</span>
      </div>
      ${master ? `<p class="text-[11px] text-slate-500">🔗 <strong>שליחת לינק</strong> פותח וואטסאפ / שיתוף עם לינק אישי שמכניס ישר לאפליקציה.
        למינוי עורכים: בחרו <strong>מנהל ראשי</strong> (כל ההרשאות) או <strong>מוביל שבט</strong> (ניהול השבט שלו בלבד) בתפריט שליד השם.</p>` : ''}
      <div class="space-y-1.5 max-h-[28rem] overflow-y-auto">
        ${roster.map((p) => `
          <div class="text-xs bg-slate-50 p-2 rounded-xl border border-slate-100">
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <span class="font-extrabold">${esc(fullName(p))}</span>
                <span class="text-slate-400"> • ${p.age} • ${esc(bshort(p.branch_id))}</span>
                ${p.role !== 'player' ? `<span class="text-[10px] bg-amber-100 text-amber-800 px-1.5 rounded font-black">${p.role === 'master' ? 'מנהל' : 'מוביל שבט'}</span>` : ''}
              </div>
              <span class="font-bold text-indigo-600 shrink-0">${p.score} נק׳</span>
            </div>
            <div class="flex items-center justify-between gap-2 mt-1.5">
              <span class="font-mono font-black tracking-widest" dir="ltr">${esc(codeOf(p.id))}</span>
              <span class="${p.auth_uid ? 'text-emerald-600' : 'text-slate-400'} font-bold">${p.auth_uid ? '● מחובר' : '○ לא התחבר'}</span>
              <span class="flex flex-wrap justify-end gap-1">
                ${codeOf(p.id) !== '—' ? `<button data-act="shareInvite" data-arg="${p.id}" class="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-1 rounded-lg font-bold">🔗 שליחת לינק</button>` : ''}
                <button data-act="editParticipant" data-arg="${p.id}" class="bg-white border border-slate-200 px-2 py-1 rounded-lg font-bold">✏️ עריכה</button>
                <button data-act="adjustScore" data-arg="${p.id}" class="bg-white border border-slate-200 px-2 py-1 rounded-lg font-bold">± נק׳</button>
                <button data-act="resetCode" data-arg="${p.id}" class="bg-white border border-slate-200 px-2 py-1 rounded-lg font-bold">קוד חדש</button>
                ${master && p.id !== m.id ? `
                  <select data-change="setRole" data-arg="${p.id}" class="bg-white border border-slate-200 px-1 py-1 rounded-lg font-bold">
                    <option value="player" ${p.role === 'player' ? 'selected' : ''}>שחקן</option>
                    <option value="branch_lead" ${p.role === 'branch_lead' ? 'selected' : ''}>מוביל שבט</option>
                    <option value="master" ${p.role === 'master' ? 'selected' : ''}>מנהל ראשי</option>
                  </select>` : ''}
              </span>
            </div>
          </div>`).join('')}
      </div>
    `)}

    ${master ? box(`
      <h3 class="font-black text-sm text-slate-900">📺 קוד למסך האולם</h3>
      <p class="text-[11px] text-slate-500">פותחים את האפליקציה בלפטופ שמחובר למקרן ונכנסים עם הקוד. המסך רואה הכול ולא יכול לשנות כלום.</p>
      ${viewerCodes.map((v) => `<div class="text-sm"><span class="font-mono font-black tracking-widest" dir="ltr">${esc(v.code)}</span> • ${esc(v.label)}</div>`).join('')}
      <button data-act="newViewerCode" class="w-full bg-cyan-800 text-white font-extrabold py-2 rounded-xl text-xs">קוד מסך נוסף</button>
    `) : ''}`;
}

function renderExport() {
  return `
    ${box(`
      <h3 class="font-black text-base text-slate-900">🎁 הורדות</h3>
      ${[
        ['exportBadges', '🏷️ תגי שם לענידה – הדפסה (90×55 מ״מ)', 'שם גדול + QR לצפייה בכרטיס השחקן בלבד • 10 לדף A4', 'from-indigo-600 to-purple-700 text-white'],
        ['exportEntryCards', '🔑 כרטיסי כניסה אישיים – הדפסה (90×55 מ״מ)', 'QR וקוד שמכניסים לאפליקציה • לחלוקה בכניסה, לא לענידה', 'from-rose-600 to-rose-800 text-white'],
        ['exportBook', '📖 ספר זיכרונות (HTML)', 'גביעים, טבלת משתתפים וכל תמונות האלבום', 'from-pink-600 to-rose-700 text-white'],
        ['exportCerts', '🏅 תעודות הוקרה להדפסה', 'תעודה לכל משתתף עם התמונה וההישגים', 'from-amber-500 to-orange-600 text-slate-950'],
        ['exportJson', '💾 גיבוי נתונים מלא (JSON)', 'לשמירה לפני מחיקת הנתונים מהשרת', 'from-slate-700 to-slate-900 text-white'],
      ].map(([act, t, d, c]) => `
        <button data-act="${act}" class="w-full bg-gradient-to-l ${c} font-extrabold py-3.5 px-4 rounded-2xl text-xs shadow-md text-right">
          <div>${t}</div><div class="text-[10px] opacity-80 font-normal mt-0.5">${d}</div>
        </button>`).join('')}
      <p class="text-[11px] text-slate-500">התמונות מוטמעות בקובץ, כך שהספר והתעודות נשארים תקינים גם אחרי מחיקת הנתונים מהשרת.</p>
    `)}
    ${box(`
      <h3 class="font-black text-sm text-slate-900">📜 יומן פעולות</h3>
      <div class="space-y-1.5 text-[11px] text-slate-600 max-h-80 overflow-y-auto">
        ${S.audit.map((l) => `<div class="bg-slate-50 p-2 rounded-xl border border-slate-100"><span class="font-mono text-slate-400">[${hm(l.created_at)}]</span> <strong>${esc(l.actor)}:</strong> ${esc(l.action)}</div>`).join('') || 'אין עדיין פעולות'}
      </div>
    `)}`;
}

// ---------- CSV helpers ----------
const splitRow = (line) => line.split(line.includes('\t') ? '\t' : ',').map((x) => x.trim());
const lines = (id) => document.getElementById(id).value.split('\n').map((l) => l.trim()).filter(Boolean);

function showCodes(rows) {
  openModal(`
    <h3 class="font-black text-base text-slate-900 mb-2">✅ קודים שהונפקו</h3>
    <div class="space-y-1 max-h-[50vh] overflow-y-auto text-sm">
      ${rows.map((r) => `<div class="flex justify-between border-b border-slate-100 py-1"><span>${esc(r.name)}</span><span class="font-mono font-black tracking-widest" dir="ltr">${esc(r.code || r.error || '')}</span></div>`).join('')}
    </div>
    <p class="text-[11px] text-slate-500 mt-2">כרטיסי כניסה ותגי שם להדפסה: לשונית "תשורות והורדות".</p>
    <button data-act="closeModal" class="w-full mt-3 bg-indigo-600 text-white font-extrabold py-2.5 rounded-xl text-xs">סגירה</button>`);
}

// ---------- image embedding for offline keepsakes ----------
async function toDataUrl(url) {
  if (!url || url.startsWith('data:')) return url;
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
  } catch { return ''; }
}
const docHead = (title, css) => `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;margin:0;padding:24px}${css}</style></head><body>`;

// ---------- printable 90×55 mm cards (name badges / entry cards) ----------
const sortedPeople = () => [...S.participants.values()]
  .sort((a, b) => a.branch_id - b.branch_id || a.first_name.localeCompare(b.first_name, 'he'));

function printCards(filename, title, cards, w = openPrintWindow()) {
  const sheets = [];
  for (let i = 0; i < cards.length; i += 10) sheets.push(`<section class="s">${cards.slice(i, i + 10).join('')}</section>`);
  showPrintable(w, filename, `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="UTF-8">
<title>${esc(title)}</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; background: #fff;
               -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  /* A4 = 210×297 mm; 2×90 mm columns, 5×55 mm rows, centred. Print at 100% / actual size. */
  .s { width: 210mm; height: 297mm; padding: 11mm 15mm; display: grid;
       grid-template-columns: repeat(2, 90mm); grid-template-rows: repeat(5, 55mm);
       page-break-after: always; break-after: page; }
  .s:last-child { page-break-after: auto; break-after: auto; }
  .b { width: 90mm; height: 55mm; border: 0.2mm dashed #94a3b8; /* cut line */
       display: grid; grid-template-columns: 1fr 30mm; column-gap: 3mm; padding: 3mm 4mm 0 4mm; overflow: hidden; }
  .badge { grid-template-rows: 1fr 9mm; }
  .entry { grid-template-rows: 7mm 1fr 8mm; }
  .n { grid-column: 1; display: flex; flex-direction: column; justify-content: center; text-align: right; overflow: hidden; }
  .badge .n, .badge .qc { grid-row: 1; }
  .entry .n, .entry .qc { grid-row: 2; }
  .fn { font-size: 42px; font-weight: 900; line-height: 1.1; white-space: nowrap; } /* name enlarged */
  .ln { font-size: 32px; font-weight: 700; line-height: 1.15; white-space: nowrap; }
  .en { font-size: 22px; font-weight: 900; line-height: 1.15; }
  .hint { font-size: 8.5pt; color: #475569; margin-top: 1.5mm; line-height: 1.3; }
  .qc { grid-column: 2; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .q { width: 28mm; height: 28mm; display: block; } /* includes the QR quiet zone */
  .c { font-size: 8.5pt; color: #334155; margin-top: 0.3mm; white-space: nowrap; }
  .c b { font-family: 'Courier New', monospace; font-size: 11pt; letter-spacing: 0.6mm; color: #0f172a; direction: ltr; unicode-bidi: isolate; }
  .h { grid-column: 1 / span 2; grid-row: 1; background: #9f1239; color: #fff; font-size: 10pt; font-weight: 700;
       display: flex; align-items: center; justify-content: center; margin: -3mm -4mm 0; }
  .t { grid-column: 1 / span 2; border-top: 0.3mm solid #4f46e5; display: flex;
       align-items: center; justify-content: center; font-size: 11pt; font-weight: 700; color: #1e1b4b; }
  .badge .t { grid-row: 2; }
  .entry .t { grid-row: 3; }
  .warn { border-top-color: #9f1239; color: #9f1239; font-size: 9pt; }
  @media screen { body { background: #e2e8f0; } .s { background: #fff; margin: 8mm auto; box-shadow: 0 2px 12px rgba(0,0,0,.15); } }
</style></head><body>${sheets.join('')}
<script>
  // Very long names: shrink that line only, so it stays inside the card
  document.querySelectorAll('.fn, .ln, .en').forEach((el) => {
    let px = parseFloat(getComputedStyle(el).fontSize);
    while ((el.scrollWidth > el.parentElement.clientWidth || el.scrollHeight > el.clientHeight + 2 && el.classList.contains('en')) && px > 12)
      el.style.fontSize = (--px) + 'px';
  });
</script></body></html>`);
}

Object.assign(actions, {
  async startRound() {
    const v = (id) => parseInt(document.getElementById(id).value, 10);
    try {
      const r = await rpc('admin_start_round', { p_duration: v('cfgDuration') || 8, p_max_per_branch: v('cfgMaxBranch') || 2, p_table_size: v('cfgTableSize') || 8 });
      toast(`סבב #${r.round} הוזנק: ${r.players} שחקנים ב-${r.tables} שולחנות`);
    } catch (e) { fail(e); }
  },
  async resetScores() {
    const n = [...S.participants.values()].filter((p) => p.score > 0).length;
    if (!(await confirmModal(`לאפס את הניקוד של כל המשתתפים (${n} עם נקודות כרגע)? גם הסריקות, המפגשים וסבבי השידוכים יימחקו. אי אפשר לבטל את הפעולה.`, { ok: '🔄 איפוס לכולם', danger: true }))) return;
    try {
      const r = await rpc('admin_reset_scores');
      await loadAll(); requestRender();
      toast(`הניקוד אופס (${r.players} שחקנים, ${r.scans} סריקות נמחקו)`);
    } catch (e) { fail(e); }
  },

  async startMatchRound() {
    const v = (id) => parseInt(document.getElementById(id).value, 10);
    const minutes = v('mrMinutes') || 5, per = v('mrPer') || 3;
    if (matchLive() && !(await confirmModal('יש סבב שידוכים פעיל. לסיים אותו ולהתחיל סבב חדש עם התאמות חדשות?', { ok: 'סבב חדש' }))) return;
    try {
      const r = await rpc('admin_start_match_round', { p_minutes: minutes, p_per_player: per });
      await loadMatches(); requestRender();
      openModal(`
        <h3 class="font-black text-base text-slate-900 mb-2">🧩 סבב שידוכים #${r.round} התחיל (${minutes} דק׳)</h3>
        <ul class="text-sm space-y-1 text-slate-700">
          <li>שחקנים מגיל 16 שמחוברים: <b>${r.eligible}</b></li>
          <li>קיבלו התאמות: <b>${r.players_matched}</b> (סה״כ ${r.suggestions} הצעות)</li>
          <li>בלי התאמה בסבב הזה: <b>${r.players_without_match}</b>${r.players_without_match ? ' – בדרך כלל כי חסרים להם תחביבים / מקצוע / שירות בפרופיל' : ''}</li>
        </ul>
        <button data-act="closeModal" class="w-full mt-3 bg-fuchsia-600 text-white font-extrabold py-2.5 rounded-xl text-xs">סגירה</button>`);
    } catch (e) { fail(e); }
  },
  async endMatchRound() {
    try { await rpc('admin_end_match_round'); await loadMatches(); requestRender(); toast('סבב השידוכים הסתיים'); } catch (e) { fail(e); }
  },

  async endRound() { try { await rpc('admin_end_round'); toast('הסבב הסתיים'); } catch (e) { fail(e); } },
  async dealCards() {
    if (!confirm('לחלק מחדש את כל הקלפים בין המשתתפים המחוברים? חלוקה קיימת תוחלף.')) return;
    try { toast(`הקלפים חולקו ל-${await rpc('admin_deal_cards')} שחקנים`); } catch (e) { fail(e); }
  },
  async stageSnapshot() {
    const c = prompt('כיתוב לרגע מהבמה:', '📸 רגע מהבמה המרכזית');
    if (c === null) return;
    try { await rpc('admin_snapshot', { p_caption: c }); toast('הרגע נוסף לאלבום ולמסך'); } catch (e) { fail(e); }
  },

  async addParticipant() {
    const v = (id) => document.getElementById(id).value.trim();
    if (!v('nFirst')) { toast('נא למלא שם פרטי'); return; }
    const dup = [...S.participants.values()].find((p) => nameKey(p.first_name, p.last_name) === nameKey(v('nFirst'), v('nLast')));
    if (dup && !(await confirmModal(`${fullName(dup)} כבר קיים/ת ברשימה (גיל ${dup.age}, ${bshort(dup.branch_id)}). להוסיף בכל זאת משתתף חדש באותו שם?`, { ok: 'להוסיף בכל זאת' }))) return;
    try {
      const r = await rpc('admin_upsert_participant', { p: {
        first_name: v('nFirst'), last_name: v('nLast'), age: parseInt(v('nAge'), 10) || 30,
        branch_id: parseInt(v('nBranch'), 10), generation: v('nGen'), profession: v('nProf'),
        hobbies: v('nHobbies').split(',').map((x) => x.trim()).filter(Boolean),
        facts: v('nFact') ? [v('nFact')] : [],
      } });
      await refreshAdmin();
      showCodes([{ name: `${v('nFirst')} ${v('nLast')}`, code: r.code }]);
    } catch (e) { fail(e); }
  },

  async importPeople() {
    const rows = lines('csvPeople');
    if (!rows.length) return;
    const out = [];
    await loadParticipants(); // compare against the current server list, not a stale screen
    const existing = new Set([...S.participants.values()].map((p) => nameKey(p.first_name, p.last_name)));
    for (const line of rows) { // sequential: ~50 rows, keeps codes in input order
      const [first, last, age, branch, prof, hobbies] = splitRow(line);
      const key = nameKey(first, last);
      if (existing.has(key)) { out.push({ name: `${first} ${last || ''}`, error: 'דולג – כבר קיים' }); continue; }
      existing.add(key); // also catches the same name twice inside one paste
      try {
        const r = await rpc('admin_upsert_participant', { p: {
          first_name: first, last_name: last || '', age: parseInt(age, 10) || 30,
          branch_id: parseInt(branch, 10) || me().branch_id, profession: prof || '',
          hobbies: (hobbies || '').split(';').map((x) => x.trim()).filter(Boolean),
        } });
        out.push({ name: `${first} ${last || ''}`, code: r.code });
      } catch (e) { out.push({ name: `${first} ${last || ''}`, error: '⚠️ ' + (e.message || 'שגיאה').slice(0, 30) }); }
    }
    document.getElementById('csvPeople').value = '';
    await refreshAdmin();
    showCodes(out);
  },

  async importCards() {
    const rows = lines('csvCards');
    let ok = 0, bad = 0;
    for (const line of rows) {
      const [series, title, branch, tag, hint] = splitRow(line);
      try {
        if (!series || !title) throw new Error('missing');
        await rpc('admin_add_card', { p_series: series, p_title: title, p_branch: parseInt(branch, 10) || 1, p_tag: tag || '', p_hint: hint || '' });
        ok++;
      } catch { bad++; }
    }
    document.getElementById('csvCards').value = '';
    toast(`יובאו ${ok} קלפים${bad ? `, ${bad} שורות נכשלו` : ''}. זכרו לחלק קלפים מחדש.`);
  },

  async removeDuplicate(arg) {
    const [removeId, keepId] = String(arg).split('|');
    const r = S.participants.get(removeId), k = S.participants.get(keepId);
    if (!r || !k) return;
    const rc = S.invites.find((i) => i.participant_id === removeId)?.code || '—';
    const kc = S.invites.find((i) => i.participant_id === keepId)?.code || '—';
    if (!(await confirmModal(`למחוק את הכפיל של ${fullName(r)} (קוד ${rc})? נשארת הרשומה עם הקוד ${kc}. הקלפים של הכפיל יעברו אליה.`, { ok: '🗑️ מחיקת הכפיל', danger: true }))) return;
    try {
      const res = await rpc('admin_remove_duplicate', { p_remove: removeId, p_keep: keepId });
      S.participants.delete(removeId);
      await refreshAdmin();
      toast('הכפיל נמחק' + (res.cards_moved ? ` (${res.cards_moved} קלפים הועברו)` : ''));
    } catch (e) { fail(e); }
  },

  async resetCode(id) {
    const p = S.participants.get(id);
    if (!confirm(`להנפיק קוד חדש ל${fullName(p)}? הטלפון הנוכחי שלו/ה יתנתק.`)) return;
    try { const code = await rpc('admin_reset_invite', { p_participant: id }); await refreshAdmin(); showCodes([{ name: fullName(p), code }]); }
    catch (e) { fail(e); }
  },

  // The link carries the personal code (#join/CODE logs straight in), so it goes only to that person
  async shareInvite(id) {
    const p = S.participants.get(id);
    const code = S.invites.find((i) => i.participant_id === id)?.code;
    if (!p || !code) return;
    const url = `${APP_URL}#join/${code}`;
    const text = `היי ${p.first_name}! זה הלינק האישי שלך ל${S.settings.event_name}. הוא מכניס ישר לאפליקציה, אל תעבירו אותו הלאה 🙂`;
    try {
      if (navigator.share) { await navigator.share({ title: S.settings.event_name, text, url }); return; }
      await navigator.clipboard.writeText(`${text}\n${url}`);
      toast('הלינק הועתק. הדביקו אותו בוואטסאפ');
    } catch (e) {
      if (e?.name === 'AbortError') return; // user closed the share sheet
      prompt('העתיקו את הלינק:', url); // clipboard blocked (e.g. no HTTPS permission)
    }
  },

  // Name/age/branch are admin-only on purpose: age drives the minor protections
  // (preset-only chat <16, parental consent <18), so players can't edit their own age.
  editParticipant(id) {
    const p = S.participants.get(id);
    if (!p) return;
    const master = isMaster();
    const lbl = (t, el) => `<label class="block"><span class="text-[11px] font-bold text-slate-500 block mb-1">${t}</span>${el}</label>`;
    const field = (fid, val, extra = '') => `<input id="${fid}" value="${esc(val ?? '')}" ${extra} class="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm" />`;
    openModal(`
      <h3 class="font-black text-base text-slate-900 mb-3">✏️ עריכת ${esc(fullName(p))}</h3>
      <div class="space-y-2">
        <div class="grid grid-cols-2 gap-2">
          ${lbl('שם פרטי', field('eFirst', p.first_name, 'maxlength="40"'))}
          ${lbl('שם משפחה', field('eLast', p.last_name, 'maxlength="40"'))}
          ${lbl('גיל', field('eAge', p.age, 'type="number" min="1" max="120"'))}
          ${lbl('שבט', `<select id="eBranch" ${master ? '' : 'disabled'} class="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold">
            ${[...S.branches.values()].sort((a, b) => a.id - b.id).map((b) => `<option value="${b.id}" ${b.id === p.branch_id ? 'selected' : ''}>${esc(b.short)}</option>`).join('')}
          </select>`)}
        </div>
        ${lbl('מיקום בעץ', field('eGen', p.generation, 'maxlength="80"'))}
        ${lbl('מקצוע / עיסוק', field('eProf', p.profession, 'maxlength="80"'))}
        ${lbl('שירות / מסגרת', field('eArmy', p.army, 'maxlength="80"'))}
        <p class="text-[11px] text-slate-500">שינוי גיל משנה מיד את ההגבלות: מתחת ל-16 צ׳ט בהודעות מוכנות בלבד וללא רשתות חברתיות, ומתחת ל-18 נדרש אישור הורה.</p>
        <div class="grid grid-cols-2 gap-2 pt-1">
          <button data-act="saveParticipant" data-arg="${p.id}" class="bg-indigo-600 text-white font-extrabold py-2.5 rounded-xl text-xs">שמירה</button>
          <button data-act="closeModal" class="bg-slate-200 text-slate-800 font-bold py-2.5 rounded-xl text-xs">ביטול</button>
        </div>
      </div>`);
  },

  async saveParticipant(id) {
    const v = (fid) => document.getElementById(fid).value.trim();
    const age = parseInt(v('eAge'), 10);
    if (!v('eFirst')) { toast('נא למלא שם פרטי'); return; }
    if (!(age >= 1 && age <= 120)) { toast('גיל לא תקין (1–120)'); return; }
    try {
      // Send every field: the RPC overwrites age/branch with defaults when they're missing
      await rpc('admin_upsert_participant', { p: {
        id, first_name: v('eFirst'), last_name: v('eLast'), age,
        branch_id: parseInt(document.getElementById('eBranch').value, 10),
        generation: v('eGen'), profession: v('eProf'), army: v('eArmy'),
      } });
      closeModal();
      await refreshAdmin();
      toast('הפרטים עודכנו');
    } catch (e) { fail(e); }
  },

  async adjustScore(id) {
    const p = S.participants.get(id);
    const delta = parseInt(prompt(`תיקון ניקוד ל${fullName(p)} (למשל 50 או -30):`, ''), 10);
    if (!delta) return;
    const reason = prompt('סיבה (תירשם ביומן):', '') || 'תיקון ידני';
    try { await rpc('admin_adjust_score', { p_participant: id, p_delta: delta, p_reason: reason }); toast('הניקוד עודכן'); }
    catch (e) { fail(e); }
  },

  async setRole(id, el) {
    try { await rpc('admin_set_role', { p_participant: id, p_role: el.value }); toast('ההרשאה עודכנה'); }
    catch (e) { fail(e); requestRender(); }
  },

  branchDraft(id, el) { branchDrafts[`${el.id.startsWith('bName') ? 'name' : 'short'}${id}`] = el.value; },

  async renameBranch(id) {
    const name = document.getElementById(`bName${id}`).value.trim();
    const short = document.getElementById(`bShort${id}`).value.trim();
    try {
      await rpc('admin_rename_branch', { p_branch: parseInt(id, 10), p_name: name, p_short: short });
      // realtime also delivers this, but update locally so the admin sees it even if the socket is down
      const b = S.branches.get(parseInt(id, 10));
      if (b) Object.assign(b, { name, short });
      delete branchDrafts[`name${id}`]; delete branchDrafts[`short${id}`];
      toast('שם השבט עודכן');
      requestRender();
    } catch (e) { fail(e); }
  },

  async newViewerCode() {
    try { await rpc('admin_create_viewer_code', { p_label: 'מסך אולם' }); await refreshAdmin(); } catch (e) { fail(e); }
  },

  // ---------- exports ----------
  // Two different cards, both 90×55 mm, 10 per A4 sheet with cut lines:
  //  * name badge (worn): big name + READ-ONLY QR (#scan/<id>). Scanning it shows the player card
  //    and records a scan; it can never log anyone in.
  //  * personal entry card (handed over at the entrance, not worn): QR #join/<code> + the code,
  //    logs that person into the app. Anyone holding it can enter as them.
  exportBadges() {
    const cards = sortedPeople().map((p) => `<div class="b badge">
        <div class="n"><div class="fn">${esc(p.first_name)}</div><div class="ln">${esc(p.last_name)}</div></div>
        <div class="qc"><img class="q" src="${qrDataUrl(badgeUrl(p.id))}" alt=""/><div class="c">סרקו להיכרות</div></div>
        <div class="t">כנס משפחת זכרביץ 2026</div>
      </div>`);
    printCards('name-badges.html', 'תגי שם – כנס משפחת זכרביץ 2026', cards);
  },

  exportEntryCards() {
    const cards = sortedPeople().map((p) => {
      const code = S.invites.find((i) => i.participant_id === p.id)?.code;
      if (!code) return '';
      return `<div class="b entry">
        <div class="h">🔑 כרטיס כניסה אישי</div>
        <div class="n"><div class="en">${esc(fullName(p))}</div>
          <div class="hint">סרקו בכניסה כדי להיכנס לאפליקציה ולעדכן את הפרטים</div></div>
        <div class="qc"><img class="q" src="${qrDataUrl(`${APP_URL}#join/${code}`)}" alt=""/><div class="c">קוד: <b>${esc(code)}</b></div></div>
        <div class="t warn">אישי – לא לענוד ולא למסור לאחרים</div>
      </div>`;
    }).filter(Boolean);
    printCards('entry-cards.html', 'כרטיסי כניסה אישיים – כנס משפחת זכרביץ 2026', cards);
  },

  async exportBook() {
    const w = openPrintWindow(); // before any await, or the browser blocks the window
    toast('מכין את הספר… (התמונות מוטמעות, זה לוקח כמה שניות)');
    const people = [...S.participants.values()].sort((a, b) => b.score - a.score);
    const avatars = await Promise.all(people.map((p) => toDataUrl(avatar(p))));
    const shots = await Promise.all(S.snapshots.map(async (s) => ({ ...s, data: await toDataUrl(imgUrl(s.image_path)) })));
    const html = docHead(`ספר זיכרונות – ${S.settings.event_name}`,
      `body{max-width:860px;margin:auto;background:#f8fafc}.card{background:#fff;border-radius:16px;padding:16px;margin-bottom:14px;box-shadow:0 4px 12px rgba(0,0,0,.06)}
       img.shot{width:100%;max-height:420px;object-fit:cover;border-radius:12px}.row{display:flex;gap:12px;align-items:center}
       .row img{width:56px;height:56px;border-radius:12px;object-fit:cover}h1{color:#1e1b4b}`)
      + `<h1>🌳 ${esc(S.settings.event_name)}</h1>
      <h2>🏆 המשתתפים</h2>
      ${people.map((p, i) => `<div class="card row"><img src="${avatars[i]}"/><div><strong>${esc(fullName(p))}</strong> (${esc(bshort(p.branch_id))}) — ${p.score} נק׳ • ${scanCount(p.id)} היכרויות • ${p.quartets_won} רביעיות<br/><small>${esc(p.hobbies.join(' • '))}</small></div></div>`).join('')}
      <h2>📸 רגעים מהכנס</h2>
      ${shots.map((s) => `<div class="card">${s.data ? `<img class="shot" src="${s.data}"/>` : ''}<p><strong>${esc(s.caption)}</strong></p><small>${esc(s.author_label)} • ${hm(s.created_at)}</small></div>`).join('')}
      </body></html>`;
    showPrintable(w, 'family-keepsake-book.html', html);
  },

  async exportCerts() {
    const w = openPrintWindow();
    toast('מכין תעודות…');
    const people = [...S.participants.values()].sort((a, b) => a.branch_id - b.branch_id);
    const avatars = await Promise.all(people.map((p) => toDataUrl(avatar(p))));
    const html = docHead(`תעודות – ${S.settings.event_name}`,
      `.cert{border:4px double #4f46e5;border-radius:20px;padding:28px;margin-bottom:24px;page-break-inside:avoid;page-break-after:always;text-align:center}
       .cert img{width:120px;height:120px;border-radius:50%;object-fit:cover;border:3px solid #f59e0b}`)
      + people.map((p, i) => `<div class="cert"><img src="${avatars[i]}"/><h2>🏅 תעודת שגריר/ת שורשים</h2><h1>${esc(fullName(p))}</h1>
        <p>${esc(bname(p.branch_id))}${p.generation ? ' • ' + esc(p.generation) : ''}</p>
        <p><strong>${p.score} נקודות • ${scanCount(p.id)} חיבורי QR • ${p.quartets_won} רביעיות</strong></p>
        ${p.hobbies.length ? `<p><em>${esc(p.hobbies.join(', '))}</em></p>` : ''}<p>${esc(S.settings.event_name)}</p></div>`).join('')
      + '</body></html>';
    showPrintable(w, 'family-certificates.html', html);
  },

  async exportJson() {
    const tables = ['participants', 'cards', 'card_transfers', 'scans', 'meetings', 'snapshots', 'feed', 'points_ledger', 'audit_log', 'event_settings', 'branches'];
    const out = { exported_at: new Date().toISOString() };
    for (const t of tables) {
      const { data, error } = await sb.from(t).select('*').limit(10000);
      out[t] = error ? { error: error.message } : data;
    }
    download('family-roots-backup.json', JSON.stringify(out, null, 2), 'application/json');
  },
});
