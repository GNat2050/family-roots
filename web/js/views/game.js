import { sb } from '../supabase.js';
import { S, me, P, bshort, fullName, myTable, roundLive } from '../store.js';
import { esc, br, actions, toast, fail, openModal, closeModal } from '../util.js';

const isJunior = (p) => p.age >= 10 && p.age <= 15;

export function renderGame() {
  const m = me();
  const cards = [...S.cards.values()];
  const mine = cards.filter((c) => c.owner_id === m.id);
  const others = cards.filter((c) => c.owner_id && c.owner_id !== m.id);
  const live = roundLive();
  const table = myTable();
  const tablemates = table ? S.tables.filter((t) => t.table_no === table && t.participant_id !== m.id).map((t) => P(t.participant_id)).filter(Boolean) : [];

  // Progress per series I hold: "2/4"
  const seriesTotals = {};
  cards.forEach((c) => { seriesTotals[c.series] = (seriesTotals[c.series] || 0) + 1; });
  const mySeries = {};
  mine.forEach((c) => { mySeries[c.series] = (mySeries[c.series] || 0) + 1; });

  // Cards in series I've started first, then the rest
  others.sort((a, b) => (mySeries[b.series] || 0) - (mySeries[a.series] || 0) || a.sort - b.sort);

  return `
    <div class="space-y-4">
      <div class="bg-gradient-to-l from-amber-500 to-orange-600 text-slate-950 rounded-3xl p-4 shadow-md">
        <div class="flex items-center justify-between">
          <div>
            <span class="bg-black/15 text-[10px] font-black px-2.5 py-0.5 rounded-full">
              ${live ? `סבב #${S.settings.round_number} • עד ${S.settings.max_per_branch_per_table} לשבט בשולחן` : 'אין סבב פעיל'}
            </span>
            <h2 class="font-black text-lg mt-1">🃏 זירת הרבעיות</h2>
          </div>
          <div class="bg-slate-950 text-amber-400 font-mono font-black text-base px-3 py-1.5 rounded-2xl shadow" data-timer>--:--</div>
        </div>
        <p class="text-xs font-bold mt-1.5 opacity-90">כלל הזהב: מבקשים קלף רק עם <strong>מכנה משותף משפחתי</strong> אמיתי, ואומרים אותו בקול.</p>
        ${isJunior(m) ? `<div class="mt-2 bg-white/90 text-indigo-950 rounded-xl p-2 text-[11px] font-extrabold">⚡ שחקן/ית צעיר/ה: רמזים פתוחים לך על כל הקלפים</div>` : ''}
      </div>

      ${table ? `
        <div class="bg-white rounded-3xl p-4 card-shadow border-2 border-amber-300">
          <div class="flex items-center justify-between">
            <h3 class="font-black text-sm text-slate-900">🪑 השולחן שלך בסבב הזה</h3>
            <span class="bg-amber-400 text-slate-950 font-black text-lg w-10 h-10 rounded-xl flex items-center justify-center">${table}</span>
          </div>
          ${tablemates.length ? `<p class="text-xs text-slate-600 mt-2">יחד איתך: ${tablemates.map((p) => `${esc(p.first_name)} (${esc(bshort(p.branch_id))})`).join(', ')}</p>` : ''}
        </div>` : ''}

      <div class="bg-white rounded-3xl p-4 card-shadow border border-slate-100">
        <div class="flex items-center justify-between mb-2.5">
          <h3 class="font-black text-sm text-slate-900">🖐️ הקלפים שבידי (${mine.length})</h3>
          <span class="text-xs font-extrabold text-amber-600">🏆 רביעיות: ${m.quartets_won}</span>
        </div>
        ${mine.length === 0 ? '<p class="text-xs text-slate-500">עוד אין לך קלפים. הקלפים יחולקו בתחילת המשחק.</p>' : ''}
        <div class="grid grid-cols-2 gap-2.5">
          ${mine.map((c) => `
            <div class="rounded-2xl p-3 border-2 ${br(c.branch_id).light} flex flex-col justify-between">
              <div>
                <div class="flex justify-between text-[10px] font-black opacity-75"><span>${esc(c.series)}</span><span>${mySeries[c.series]}/${seriesTotals[c.series]}</span></div>
                <div class="font-black text-xs text-slate-900 mt-1 leading-snug">${esc(c.title)}</div>
                ${c.tag ? `<span class="inline-block mt-1.5 bg-white/80 text-slate-800 text-[10px] font-bold px-2 py-0.5 rounded">🏷️ ${esc(c.tag)}</span>` : ''}
              </div>
              ${c.hint ? `<div class="text-[10px] text-slate-600 mt-2 pt-1.5 border-t border-black/10">${esc(c.hint)}</div>` : ''}
            </div>`).join('')}
        </div>
      </div>

      <div class="bg-white rounded-3xl p-4 card-shadow border border-slate-100">
        <h3 class="font-black text-sm text-slate-900 mb-1">🎯 בקשת קלף להשלמת רביעייה</h3>
        <p class="text-xs text-slate-500 mb-3">${live ? 'בחרו קלף שנמצא אצל שחקן אחר ונמקו את המכנה המשותף ביניכם' : 'בקשות קלפים נפתחות כשמוזנק סבב'}</p>
        <div class="space-y-2.5">
          ${others.map((c) => {
            const owner = P(c.owner_id);
            if (!owner) return '';
            const foreign = owner.branch_id !== m.branch_id;
            return `
              <div class="bg-slate-50 rounded-2xl p-3 border ${mySeries[c.series] ? 'border-indigo-300' : 'border-slate-200'} flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-[10px] font-black text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">${esc(c.series)}</span>
                    ${foreign ? '<span class="text-[10px] font-black text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">שבט אחר: 70 נק׳</span>' : ''}
                  </div>
                  <div class="font-black text-xs text-slate-900 mt-1">${esc(c.title)}</div>
                  <div class="text-[11px] text-slate-500 mt-0.5">אצל: <strong>${esc(fullName(owner))}</strong> (${esc(bshort(owner.branch_id))})</div>
                  ${isJunior(m) && c.hint ? `<div class="text-[10px] text-emerald-700 font-bold mt-1">💡 ${esc(c.hint)}</div>` : ''}
                </div>
                <button data-act="askCard" data-arg="${c.id}" ${live ? '' : 'disabled'} class="shrink-0 bg-indigo-600 text-white text-xs font-extrabold px-3 py-2.5 rounded-xl">בקשה ◀</button>
              </div>`;
          }).join('')}
        </div>
      </div>
    </div>`;
}

Object.assign(actions, {
  askCard(id) {
    const m = me(), c = S.cards.get(id), owner = P(c?.owner_id);
    if (!c || !owner) return;
    const foreign = owner.branch_id !== m.branch_id;
    const suggestions = [
      c.tag && `מכנה משותף בתחום: ${c.tag}`,
      `חיבור משפחתי סביב "${c.series}"`,
      c.hint && `שנינו קשורים לסיפור: ${c.hint}`,
    ].filter(Boolean).map((s) => s.slice(0, 120));
    openModal(`
      <div>
        <span class="bg-amber-100 text-amber-900 text-[11px] font-black px-2.5 py-1 rounded-full">🃏 בקשה מ-${esc(owner.first_name)} (${esc(bshort(owner.branch_id))})</span>
        <h3 class="text-lg font-black text-slate-900 mt-2">${esc(c.title)}</h3>
        <p class="text-xs text-slate-500">סדרה: <strong>${esc(c.series)}</strong></p>
        <div class="mt-3 bg-indigo-50 p-3 rounded-2xl border border-indigo-100">
          <label for="reasonInput" class="text-xs font-black text-indigo-950 block mb-1.5">🤝 מה המכנה המשותף שמחבר ביניכם?</label>
          <div class="space-y-1.5 mb-2">
            ${suggestions.map((s, i) => `<button data-act="pickReason" data-arg="${i}" class="w-full text-right bg-white border border-indigo-200 text-xs font-bold p-2 rounded-xl text-slate-800">✨ <span data-reason="${i}">${esc(s)}</span></button>`).join('')}
          </div>
          <input id="reasonInput" maxlength="120" placeholder="או כתבו נימוק משלכם" class="w-full bg-white border border-indigo-300 rounded-xl px-3 py-2 text-sm outline-none" />
        </div>
        <div class="flex gap-2 mt-4">
          <button data-act="requestCard" data-arg="${c.id}" id="reqBtn" class="flex-1 bg-emerald-600 text-white font-extrabold py-2.5 rounded-xl text-xs">קבלת הקלף (${foreign ? 70 : 40} נק׳ בפעם הראשונה)</button>
          <button data-act="closeModal" class="px-4 py-2.5 bg-slate-100 text-slate-600 font-bold rounded-xl text-xs">ביטול</button>
        </div>
      </div>`);
  },
  pickReason(i) {
    const span = document.querySelector(`[data-reason="${i}"]`);
    if (span) document.getElementById('reasonInput').value = span.textContent;
  },
  async requestCard(id) {
    const reason = document.getElementById('reasonInput')?.value.trim();
    if (!reason || reason.length < 3) { toast('כתבו או בחרו מכנה משותף לפני בקשת הקלף'); return; }
    const btn = document.getElementById('reqBtn');
    if (btn) btn.disabled = true; // guard against double taps
    try {
      const { data, error } = await sb.rpc('request_card', { p_card_id: id, p_reason: reason });
      if (error) throw error;
      closeModal();
      toast(data.quartet ? `🏆 מזל טוב! השלמת את "${data.series}" (+${data.points} נק׳)`
                         : data.points ? `הקלף עבר אליך (+${data.points} נק׳)` : 'הקלף עבר אליך');
    } catch (e) { fail(e); if (btn) btn.disabled = false; }
  },
});
