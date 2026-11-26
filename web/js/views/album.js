import { sb } from '../supabase.js';
import { S, imgUrl } from '../store.js';
import { esc, actions, toast, fail, compressImage, hm } from '../util.js';

export function renderAlbum() {
  return `
    <div class="space-y-4">
      <div class="bg-white rounded-3xl p-4 card-shadow border border-slate-100">
        <div class="flex items-center justify-between mb-2">
          <h2 class="font-black text-base text-slate-900">📸 אלבום הכנס</h2>
          <span class="bg-rose-100 text-rose-700 text-xs font-extrabold px-2.5 py-0.5 rounded-full">${S.snapshots.length} רגעים</span>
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
        ${S.snapshots.map((s) => {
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
                  <span>${esc(s.author_label)}</span><span>🕒 ${hm(s.created_at)}</span>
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
});
