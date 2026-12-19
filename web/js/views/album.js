import { sb } from '../supabase.js';
import { S, imgUrl, isMaster, ensureBound } from '../store.js';
import { esc, actions, toast, fail, compressImage, hm, requestRender, confirmModal } from '../util.js';

// Server enforces the same rule in delete_moment(); this only decides whether to show the button.
// Players: only photos they uploaded (album 'guest' / hall-screen 'screen'). Master: any, for moderation.
export const canDelete = (s) => S.kind === 'participant'
  && (isMaster() || (s.author_id === S.meId && (s.kind === 'guest' || s.kind === 'screen')));

export function renderAlbum() {
  const moments = S.snapshots.filter((s) => s.kind !== 'screen'); // projector-only photos live in the "למסך" tab
  return `
    <div class="space-y-4">
      <div class="bg-white rounded-3xl p-4 card-shadow border border-slate-100">
        <div class="flex items-center justify-between mb-2">
          <h2 class="font-black text-base text-slate-900">📸 אלבום הכנס</h2>
          <span class="bg-rose-100 text-rose-700 text-xs font-extrabold px-2.5 py-0.5 rounded-full">${moments.length} רגעים</span>
        </div>
        <div class="space-y-2 bg-slate-50 p-3 rounded-2xl border border-slate-200">
          <input id="snapCaption" maxlength="200" placeholder="כיתוב לתמונה (לא חובה)"
            class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none" />
          <label id="momentBtn" class="block bg-rose-600 text-white font-extrabold text-xs py-3 rounded-xl text-center cursor-pointer shadow-sm">
            📷 צילום / העלאת תמונה לאלבום (+25 נק׳, עד 5)
            <input type="file" accept="image/*" data-change="uploadMoment" class="hidden" />
          </label>
        </div>
      </div>

      <div class="space-y-3">
        ${moments.map((s) => {
          const url = imgUrl(s.image_path);
          return `
            <div class="bg-white rounded-3xl overflow-hidden card-shadow border border-slate-100">
              ${s.image_path ? `
                <div class="relative bg-slate-200">
                  ${url ? `<img src="${esc(url)}" alt="" loading="lazy" class="w-full max-h-80 object-cover" />` : '<div class="h-52"></div>'}
                  <span class="absolute top-3 right-3 ${s.kind === 'auto' ? 'bg-amber-400 text-slate-950' : 'bg-indigo-600 text-white'} text-[10px] font-black px-2.5 py-1 rounded-full shadow">
                    ${s.kind === 'auto' ? '⚡ רגע מהמשחק' : '📸 תמונת אורח'}
                  </span>
                </div>` : ''}
              <div class="p-3.5 ${s.image_path ? '' : 'bg-amber-50'}">
                <p class="text-sm font-extrabold text-slate-900 leading-relaxed">${esc(s.caption)}</p>
                <div class="flex items-center justify-between text-[11px] text-slate-400 mt-2">
                  <span>${esc(s.author_label)}</span>
                  <span class="flex items-center gap-2">🕒 ${hm(s.created_at)}
                    ${canDelete(s) ? `<button data-act="deleteMoment" data-arg="${s.id}" class="text-rose-600 font-bold bg-rose-50 border border-rose-100 px-2 py-0.5 rounded-lg">🗑️ מחיקה</button>` : ''}
                  </span>
                </div>
              </div>
            </div>`;
        }).join('')}
      </div>
    </div>`;
}

Object.assign(actions, {
  async uploadMoment(_, input) {
    const file = input.files?.[0];
    if (!file) return;
    const btn = document.getElementById('momentBtn');
    btn?.classList.add('opacity-60', 'pointer-events-none');
    try {
      if (!(await ensureBound())) return;
      toast('מעלה תמונה…');
      const blob = await compressImage(file, 1280); // ~150–300 KB instead of 3–5 MB
      const path = `${S.meId}/moment-${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' });
      if (up.error) throw up.error;
      const caption = document.getElementById('snapCaption')?.value || '';
      const { data, error } = await sb.rpc('add_moment', { p_image_path: path, p_caption: caption });
      if (error) throw error;
      const c = document.getElementById('snapCaption'); if (c) c.value = '';
      toast('התמונה עלתה לאלבום ולמסך האולם' + (data.points ? ` (+${data.points} נק׳)` : ''));
    } catch (e) { fail(e); }
    finally { btn?.classList.remove('opacity-60', 'pointer-events-none'); input.value = ''; }
  },

  async deleteMoment(id) {
    const s = S.snapshots.find((x) => x.id === id);
    if (!s) return;
    const mine = s.author_id === S.meId;
    const msg = s.kind === 'screen'
      ? (mine ? 'למחוק את התמונה מהמסך?' : `למחוק את התמונה של ${s.author_label} מהמסך?`)
      : (mine ? 'למחוק את התמונה מהאלבום? הנקודות שקיבלת עליה יבוטלו, ותוכל/י להעלות תמונה אחרת במקומה.'
              : `למחוק את התמונה של ${s.author_label}? הנקודות שקיבל/ה עליה יבוטלו.`);
    if (!(await confirmModal(msg, { ok: '🗑️ מחיקה', danger: true }))) return;
    try {
      const { data, error } = await sb.rpc('delete_moment', { p_id: id });
      if (error) throw error;
      // Row is gone and points revoked; file cleanup is best-effort (private bucket, wiped after the event)
      if (data.image_path) {
        const rm = await sb.storage.from('photos').remove([data.image_path]);
        if (rm.error) console.warn('photo file not removed', rm.error);
      }
      S.snapshots = S.snapshots.filter((x) => x.id !== id); // realtime DELETE also arrives; filtering twice is harmless
      toast('התמונה נמחקה' + (data.points ? ` (−${data.points} נק׳)` : ''));
      requestRender();
    } catch (e) { fail(e); }
  },
});
