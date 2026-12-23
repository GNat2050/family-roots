import { sb } from '../supabase.js';
import { S, me, P, avatar, bname, bshort, fullName, hasMet, matchLive, myMatches, foundInRound, matchSecret } from '../store.js';
import { esc, br, actions, toast, fail, openModal, hm } from '../util.js';

const minorChat = (a, b) => Math.min(a.age, b.age) < (S.settings?.social_min_age ?? 16);

export function renderMatch() {
  const m = me();
  const candidates = [...S.participants.values()]
    .filter((u) => u.id !== m.id && u.branch_id !== m.branch_id)
    .map((u) => {
      const shared = m.hobbies.filter((h) => u.hobbies.some((x) => x.toLowerCase() === h.toLowerCase()));
      const gap = Math.abs(m.age - u.age);
      const reason = shared.length ? `מכנה משותף: #${shared.join(', #')}`
        : gap >= 20 ? `חיבור בין-דורי (פער ${gap} שנים)`
        : u.profession ? `תחום: ${u.profession}` : 'קרוב/ה משבט אחר';
      return { u, reason, rank: shared.length * 30 + (gap >= 20 ? 25 : 10) };
    })
    .sort((a, b) => b.rank - a.rank);

  const unread = (id) => S.messages.filter((x) => x.sender_id === id && x.recipient_id === m.id).length;

  return `
    <div class="space-y-4">
      <div class="bg-gradient-to-l from-purple-700 to-indigo-800 text-white rounded-3xl p-4 shadow-md">
        <h2 class="font-black text-base">💬 שידוכים וצ׳ט</h2>
        <p class="text-xs text-purple-100 mt-1">קרובים משבטים אחרים שיש לך איתם מכנה משותף או חיבור בין-דורי</p>
      </div>
      ${renderMatchRound(m)}
      ${candidates.length === 0 ? '<p class="text-center text-xs text-slate-500 py-6">עוד אין משתתפים משבטים אחרים.</p>' : ''}
      <div class="space-y-3">
        ${candidates.map(({ u, reason }) => {
          const secret = matchSecret(u.id);
          const met = hasMet(m.id, u.id);
          const n = unread(u.id);
          return `
            <div class="bg-white rounded-3xl p-4 card-shadow border border-slate-100">
              <button data-act="showPerson" data-arg="${u.id}" aria-label="הפרופיל של ${esc(fullName(u))}" class="w-full flex items-center gap-3 text-right">
                <img src="${esc(avatar(u))}" alt="" class="w-14 h-14 rounded-2xl object-cover border border-slate-200 shrink-0" />
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5">
                    <h3 class="font-black text-sm text-slate-900 truncate">${esc(fullName(u))}</h3>
                    <span class="text-[10px] font-bold px-2 py-0.5 rounded-full border ${br(u.branch_id).light}">${esc(bshort(u.branch_id))}</span>
                  </div>
                  <p class="text-[11px] text-slate-500 truncate">גיל ${u.age}${u.profession && !secret ? ' • ' + esc(u.profession) : ''}</p>
                  <div class="mt-1 inline-block bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-extrabold px-2.5 py-0.5 rounded-lg">${secret ? '🧩 ההתאמה שלך בסבב – סרקו כדי לקבל רמז' : '✨ ' + esc(reason)}</div>
                </div>
                <span class="text-slate-300 text-lg shrink-0" aria-hidden="true">◀</span>
              </button>
              <div class="flex gap-2 mt-3 pt-3 border-t border-slate-100">
                <button data-act="openChat" data-arg="${u.id}" class="flex-1 bg-indigo-600 text-white text-xs font-extrabold py-2 rounded-xl">💬 צ׳ט${n ? ` (${n})` : ''}</button>
                <button data-act="markMet" data-arg="${u.id}" ${met ? 'disabled' : ''}
                  class="${met ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-emerald-600 text-white'} text-xs font-extrabold px-3 py-2 rounded-xl">
                  ${met ? '✅ נפגשנו' : '🤝 נפגשנו (+40)'}
                </button>
              </div>
            </div>`;
        }).join('')}
      </div>
    </div>`;
}

// ---------- matching round (סבב שידוכים) ----------
function renderMatchRound(m) {
  if (!matchLive()) return '';
  const head = `
    <div class="flex items-center justify-between">
      <h3 class="font-black text-base">🧩 סבב שידוכים פעיל</h3>
      <span class="bg-white/20 font-mono font-black px-2.5 py-1 rounded-xl" data-match-timer>--:--</span>
    </div>`;
  if (m.age < 16) {
    return `<div class="bg-gradient-to-l from-fuchsia-600 to-purple-700 text-white rounded-3xl p-4 shadow-md">${head}
      <p class="text-xs mt-1 opacity-90">סבב השידוכים מיועד לגילאי 16 ומעלה. בינתיים אפשר לסרוק קרובים ולצבור נקודות 🙂</p></div>`;
  }
  const list = myMatches().map((x) => P(x.other_id)).filter(Boolean);
  return `
    <div class="bg-gradient-to-l from-fuchsia-600 to-purple-700 text-white rounded-3xl p-4 shadow-md space-y-3">
      ${head}
      ${list.length ? `
        <p class="text-xs opacity-90">ל${list.length === 1 ? 'אדם הזה' : 'אנשים האלה'} ולך יש משהו משותף. מצאו אותם באולם וסרקו את ה-QR שלהם – תקבלו רמז מה לפצח בשיחה.</p>
        <div class="space-y-2">
          ${list.map((u) => {
            const found = foundInRound(u.id);
            return `
              <div class="bg-white/95 text-slate-900 rounded-2xl p-2.5 flex items-center gap-3">
                <img src="${esc(avatar(u))}" alt="" class="w-12 h-12 rounded-xl object-cover shrink-0" />
                <div class="min-w-0 flex-1">
                  <div class="font-black text-sm truncate">${esc(fullName(u))}</div>
                  <div class="text-[11px] text-slate-500">${esc(bshort(u.branch_id))} • גיל ${u.age}</div>
                </div>
                ${found ? '<span class="text-emerald-700 font-black text-xs shrink-0">✅ נמצא</span>' : '<span class="text-fuchsia-700 font-bold text-[11px] shrink-0">🔎 לחפש</span>'}
              </div>`;
          }).join('')}
        </div>
        <button data-act="openScanner" class="w-full bg-white text-fuchsia-700 font-black py-2.5 rounded-xl text-sm">📷 סריקת QR של ההתאמה</button>`
      : '<p class="text-xs opacity-90">בסבב הזה לא נמצאה לך התאמה. כדאי להוסיף תחביבים, מקצוע ושירות בפרופיל – זה מה שמחבר בין אנשים בסבב הבא.</p>'}
    </div>`;
}

const PRESETS = (t) => [
  `היי ${t.first_name}! מה הסיפור הכי מצחיק שלך מהשבט שלכם?`,
  `ראיתי שכתבת על ${t.hobbies[0] || 'התחביבים שלך'} – ספר/י לי עוד!`,
  'איפה נפגשים ליד שולחן הרבעיות?',
  'נשמח להיפגש בהפסקה! 🙂',
]; // must mirror send_message() presets on the server

function chatMessagesHtml(targetId) {
  const msgs = S.messages.filter((x) =>
    (x.sender_id === S.meId && x.recipient_id === targetId) || (x.sender_id === targetId && x.recipient_id === S.meId));
  if (!msgs.length) return '<p class="text-center text-xs text-slate-400 my-6">התחילו שיחה! בחרו פתיח מוכן למטה.</p>';
  return msgs.map((x) => {
    const mine = x.sender_id === S.meId;
    return `
      <div class="flex ${mine ? 'justify-start' : 'justify-end'}">
        <div class="max-w-[80%] rounded-2xl px-3.5 py-2 text-xs ${mine ? 'bg-indigo-600 text-white rounded-br-none' : 'bg-slate-100 text-slate-800 rounded-bl-none'}">
          <div class="whitespace-pre-wrap break-words">${esc(x.body)}</div>
          <div class="text-[9px] opacity-70 mt-1 text-left">${hm(x.created_at)}</div>
        </div>
      </div>`;
  }).join('');
}

// Called from the app render loop so incoming messages appear without touching the input
export function refreshChat() {
  const box = document.getElementById('chatMessagesBox');
  if (!box || !S.openChatWith) return;
  box.innerHTML = chatMessagesHtml(S.openChatWith);
  box.scrollTop = box.scrollHeight;
}

Object.assign(actions, {
  openChat(id) {
    const m = me(), t = P(id);
    if (!t) return;
    S.openChatWith = id;
    const presetOnly = minorChat(m, t);
    openModal(`
      <div class="flex flex-col h-[70vh]">
        <div class="flex items-center justify-between pb-3 border-b border-slate-100">
          <div class="flex items-center gap-2.5">
            <img src="${esc(avatar(t))}" alt="" class="w-10 h-10 rounded-xl object-cover" />
            <div>
              <div class="font-black text-sm text-slate-900">${esc(fullName(t))}</div>
              <div class="text-[11px] text-indigo-600 font-bold">${esc(bname(t.branch_id))}</div>
            </div>
          </div>
          <button data-act="closeModal" aria-label="סגירה" class="text-slate-400 font-black text-lg px-2">✕</button>
        </div>
        <div id="chatMessagesBox" class="flex-1 overflow-y-auto py-3 space-y-2">${chatMessagesHtml(id)}</div>
        <div class="flex gap-1.5 overflow-x-auto no-scrollbar py-2 border-t border-slate-100">
          ${PRESETS(t).map((p, i) => `
            <button data-act="sendPreset" data-arg="${i}" class="shrink-0 bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold px-2.5 py-1.5 rounded-xl">💡 ${esc(p)}</button>`).join('')}
        </div>
        ${presetOnly
          ? '<p class="text-[11px] text-slate-500 text-center pt-1">בשיחה עם משתתפים צעירים שולחים הודעות מוכנות בלבד</p>'
          : `<div class="flex gap-2 pt-2">
              <input id="chatInput" maxlength="500" placeholder="כתבו הודעה…" data-enter="sendChat"
                class="flex-1 bg-slate-100 rounded-xl px-3 py-2.5 text-sm outline-none" />
              <button data-act="sendChat" class="bg-indigo-600 text-white font-extrabold px-4 rounded-xl text-xs">שליחה</button>
            </div>`}
      </div>`, { onClose: () => { S.openChatWith = null; } });
    refreshChat();
  },

  async sendPreset(i) {
    try {
      const { error } = await sb.rpc('send_message', { p_to: S.openChatWith, p_body: null, p_preset: +i });
      if (error) throw error;
    } catch (e) { fail(e); }
  },

  async sendChat() {
    const inp = document.getElementById('chatInput');
    const text = inp?.value.trim();
    if (!text) return;
    inp.value = '';
    try {
      const { error } = await sb.rpc('send_message', { p_to: S.openChatWith, p_body: text, p_preset: null });
      if (error) { inp.value = text; throw error; }
    } catch (e) { fail(e); }
  },

  async markMet(id) {
    try {
      const { data, error } = await sb.rpc('mark_met', { p_other: id });
      if (error) throw error;
      if (data.is_new) toast(`איזה כיף! +${data.points} נקודות על המפגש עם ${P(id)?.first_name || ''}`);
    } catch (e) { fail(e); }
  },
});
