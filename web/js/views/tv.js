import { S, avatar, imgUrl, fullName, scanCount, roundLive } from '../store.js';
import { esc, br } from '../util.js';

// Spotlight: random photo from the projector pool ("למסך" tab), falling back to album photos.
// Shuffle-bag, so every photo is shown once before any repeats and new uploads join the next round.
let bag = [];
let currentId = null;

function photoPool() {
  const ready = (s) => s.image_path && imgUrl(s.image_path); // only once its signed URL is loaded
  const screen = S.snapshots.filter((s) => s.kind === 'screen' && ready(s));
  return screen.length ? screen : S.snapshots.filter((s) => s.kind !== 'screen' && ready(s));
}

function nextSpot() {
  const pool = photoPool();
  if (!pool.length) { currentId = null; return; }
  const ids = new Set(pool.map((s) => s.id));
  bag = bag.filter((id) => ids.has(id)); // drop deleted photos
  if (!bag.length) {
    bag = pool.map((s) => s.id);
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    if (bag.length > 1 && bag[bag.length - 1] === currentId) bag.unshift(bag.pop()); // no back-to-back repeat across rounds
  }
  currentId = bag.pop();
}

function renderTVMain() {
  const players = [...S.participants.values()];
  const branches = [...S.branches.values()].map((b) => ({
    ...b, total: players.filter((p) => p.branch_id === b.id).reduce((a, p) => a + p.score, 0),
  })).sort((a, b) => b.total - a.total);
  const max = Math.max(1, ...branches.map((b) => b.total));

  const top = (arr, key) => [...arr].sort((a, b) => key(b) - key(a))[0];
  const juniors = players.filter((p) => p.age <= 15);
  const trophies = players.length ? [
    { title: '👑 אלוף השורשים', u: top(players, (p) => p.score), stat: (u) => `${u.score} נק׳` },
    { title: '📲 הסורק הסדרתי', u: top(players, (p) => scanCount(p.id)), stat: (u) => `${scanCount(u.id)} היכרויות` },
    { title: '🃏 מאסטר הרבעיות', u: top(players, (p) => p.quartets_won), stat: (u) => `${u.quartets_won} רביעיות` },
    { title: '⚡ כוכב הדור הצעיר', u: juniors.length ? top(juniors, (p) => p.score) : null, stat: (u) => `${u.score} נק׳` },
  ].filter((t) => t.u) : [];

  let shot = S.snapshots.find((s) => s.id === currentId && s.image_path && imgUrl(s.image_path));
  if (!shot) { nextSpot(); shot = S.snapshots.find((s) => s.id === currentId); } // first paint, or photo deleted
  shot = shot || S.snapshots.find((s) => s.kind !== 'screen'); // no photos yet: caption-only moment
  const medals = ['🥇', '🥈', '🥉', '🏅'];

  return `
    <div class="text-white space-y-5 max-w-[1600px] mx-auto">
      <div class="flex items-center justify-between border-b border-white/10 pb-4">
        <div>
          <span class="bg-amber-400 text-slate-950 text-xs font-black px-3 py-1 rounded-full">📺 מסך האולם</span>
          <h1 class="font-black text-3xl md:text-5xl mt-2 text-amber-300">${esc(S.settings.event_name)}</h1>
        </div>
        <div class="text-left">
          <div class="text-sm text-slate-400">${roundLive() ? `סבב #${S.settings.round_number}` : 'הפסקה'}</div>
          <div class="font-mono font-black text-4xl md:text-6xl text-emerald-400" data-timer>--:--</div>
        </div>
      </div>

      <div class="grid md:grid-cols-2 gap-5">
        <div class="space-y-5">
          <div class="bg-white/5 rounded-3xl p-5 border border-white/10">
            <h2 class="text-lg md:text-2xl font-black text-indigo-300 mb-4">🏁 מרוץ השבטים</h2>
            <div class="space-y-4">
              ${branches.map((b, i) => `
                <div>
                  <div class="flex justify-between text-base md:text-xl font-extrabold mb-1.5">
                    <span>${medals[Math.min(i, 3)]} ${esc(b.short)}</span><span class="text-amber-300">${b.total} נק׳</span>
                  </div>
                  <div class="w-full bg-white/10 h-4 md:h-6 rounded-full overflow-hidden">
                    <div class="${br(b.id).bg} h-full rounded-full transition-all duration-700" style="width:${Math.max(4, Math.round((b.total / max) * 100))}%"></div>
                  </div>
                </div>`).join('')}
            </div>
          </div>

          <div>
            <h2 class="text-lg md:text-2xl font-black text-amber-300 mb-3">🏆 גביעי הערב</h2>
            <div class="grid grid-cols-2 gap-3">
              ${trophies.map((t) => `
                <div class="bg-white/10 rounded-2xl p-3 border border-white/10 flex items-center gap-3">
                  <img src="${esc(avatar(t.u))}" alt="" class="w-14 h-14 md:w-20 md:h-20 rounded-2xl object-cover border-2 border-amber-400 shrink-0" />
                  <div class="min-w-0">
                    <div class="text-xs md:text-sm font-black text-amber-300 truncate">${t.title}</div>
                    <div class="text-sm md:text-lg font-extrabold truncate">${esc(fullName(t.u))}</div>
                    <div class="text-xs md:text-sm text-emerald-300 font-bold">${t.stat(t.u)}</div>
                  </div>
                </div>`).join('')}
            </div>
          </div>
        </div>

        ${shot ? `
          <div class="bg-white/5 rounded-3xl overflow-hidden border border-white/10 flex flex-col">
            <div class="px-4 py-2 bg-rose-600/30 text-sm font-black text-rose-200">📸 רגע חי מהאולם</div>
            ${imgUrl(shot.image_path) ? `<img src="${esc(imgUrl(shot.image_path))}" alt="" class="w-full flex-1 min-h-[16rem] max-h-[60vh] object-cover" />` : ''}
            ${shot.caption ? `<div class="px-4 pt-4 text-base md:text-2xl font-bold">${esc(shot.caption)}</div>` : ''}
            <div class="px-4 pb-4 pt-1 text-sm md:text-lg text-slate-300">📷 ${esc(shot.author_label)}</div>
          </div>` : '<div></div>'}
      </div>

    </div>`;
}

export const advanceSpotlight = () => nextSpot();

// The ticker lives outside the repainted area so its scroll animation isn't restarted
// on every score change; it is replaced only when the feed text actually changes.
export function paintTV(container) {
  if (!container.querySelector('#tvMain')) {
    container.innerHTML = '<div id="tvMain"></div><div id="tvTicker" class="max-w-[1600px] mx-auto mt-5"></div>';
  }
  container.querySelector('#tvMain').innerHTML = renderTVMain();
  const text = S.feed.slice(0, 12).map((f) => f.message).join('   •   ') || 'ברוכים הבאים!';
  const tk = container.querySelector('#tvTicker');
  if (tk.dataset.text !== text) {
    tk.dataset.text = text;
    tk.innerHTML = `
      <div class="bg-indigo-950 border border-indigo-400/30 rounded-2xl py-3 px-4 overflow-hidden">
        <div class="ticker-text text-base md:text-2xl font-extrabold text-amber-300">${esc(text)}</div>
      </div>`;
  }
}
