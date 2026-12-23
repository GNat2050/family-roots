import { S, me, isAdmin, bshort, fullName, myTable, roundLive, matchLive, myMatches } from '../store.js';
import { esc, br } from '../util.js';

export function renderHub() {
  const m = me();
  const players = [...S.participants.values()];
  const totalQuartets = players.reduce((a, p) => a + p.quartets_won, 0);
  const table = myTable();

  const tiles = [
    { href: 'profile', icon: '👤', title: 'הפרופיל שלי, סלפי ונדבך אישי', desc: 'תחביבים, עובדות מפתיעות, סטיקר וסושיאל', color: 'from-indigo-600 to-indigo-800 text-white' },
    { href: 'qr',      icon: '🪪', title: 'תג QR וסורק',                   desc: 'סרקו קרובים, גלו שבט ועובדות מפתיעות',   color: 'from-emerald-600 to-teal-800 text-white' },
    { href: 'match',   icon: '💬', title: 'שידוכים וצ׳ט שבירת קרח',        desc: 'קרובים משבטים אחרים עם מכנה משותף',      color: 'from-purple-600 to-fuchsia-800 text-white' },
    { href: 'album',   icon: '📸', title: 'אלבום חי',                      desc: 'תמונות מהשולחנות ורגעי שיא מהמשחק',      color: 'from-pink-600 to-rose-700 text-white' },
    { href: 'game',    icon: '🃏', title: 'זירת הרבעיות',                  desc: 'בקשת קלף רק עם נימוק של מכנה משותף',     color: 'from-amber-500 to-orange-600 text-slate-950' },
    { href: 'screen',  icon: '🎞️', title: 'תמונות למסך האולם',             desc: 'סלפי ותמונות שמוקרנים באקראי על המסך',  color: 'from-sky-600 to-cyan-800 text-white' },
    { href: 'tv',      icon: '📺', title: 'מסך האולם',                     desc: 'מרוץ השבטים, גביעים וטיקר חי',           color: 'from-cyan-700 to-blue-900 text-white' },
  ];
  if (isAdmin()) {
    tiles.push(
      { href: 'admin',  icon: '🔐', title: 'ניהול: הקמה וסבבים', desc: 'משתתפים, קודים, קלפים, סבבים ושולחנות', color: 'from-slate-800 to-slate-950 text-white' },
      { href: 'export', icon: '🎁', title: 'ניהול: תשורות והורדות', desc: 'ספר זיכרונות, תעודות, כרטיסי הזמנה וגיבוי', color: 'from-teal-700 to-emerald-900 text-white' },
    );
  }

  const kpi = (v, label, color) => `
    <div class="bg-slate-50 rounded-xl p-2">
      <div class="text-base font-black ${color}">${v}</div>
      <div class="text-[10px] font-bold text-slate-500">${label}</div>
    </div>`;

  return `
    <div class="space-y-4">
      <div class="bg-white rounded-2xl p-4 card-shadow border border-slate-100">
        <div class="flex items-center justify-between mb-2">
          <span class="text-xs font-extrabold px-2.5 py-1 rounded-full ${br(m.branch_id).light} border">
            ${esc(fullName(m))} • ${esc(bshort(m.branch_id))}
          </span>
          <span class="text-xs font-black text-indigo-700">⭐ ${m.score} נק׳</span>
        </div>
        <h2 class="text-lg font-black text-slate-900">${esc(S.settings.event_name)}</h2>
        ${matchLive() && m.age >= 16 ? `
          <a href="#match" class="mt-2 flex items-center justify-between bg-fuchsia-100 border border-fuchsia-300 rounded-xl px-3 py-2 text-sm font-black text-fuchsia-900">
            <span>🧩 סבב שידוכים פעיל${myMatches().length ? ` • ${myMatches().length} התאמות בשבילך` : ''} • <span data-match-timer>--:--</span></span><span>◀</span>
          </a>` : ''}
        ${roundLive() && table ? `
          <a href="#game" class="mt-2 flex items-center justify-between bg-amber-100 border border-amber-300 rounded-xl px-3 py-2 text-sm font-black text-amber-900">
            <span>סבב #${S.settings.round_number} פעיל • השולחן שלך: ${table}</span><span>◀</span>
          </a>` : ''}
        <div class="grid grid-cols-4 gap-2 mt-3 pt-3 border-t border-slate-100 text-center">
          ${kpi(players.length, 'משתתפים', 'text-indigo-700')}
          ${kpi(S.scans.length, 'סריקות QR', 'text-emerald-600')}
          ${kpi(totalQuartets, 'רביעיות', 'text-amber-600')}
          ${kpi(S.snapshots.length, 'רגעים', 'text-rose-600')}
        </div>
      </div>

      <div class="grid grid-cols-1 gap-2.5">
        ${tiles.map((t) => `
          <a href="#${t.href}" class="bg-gradient-to-l ${t.color} rounded-2xl p-3.5 shadow-md active:scale-[0.99] transition flex items-center justify-between">
            <div class="flex items-center gap-3">
              <div class="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0 text-xl">${t.icon}</div>
              <div>
                <div class="font-extrabold text-sm leading-snug">${t.title}</div>
                <div class="text-[11px] opacity-85 mt-0.5">${t.desc}</div>
              </div>
            </div>
            <span class="text-lg opacity-75 pr-2">◀</span>
          </a>`).join('')}
      </div>
    </div>`;
}
