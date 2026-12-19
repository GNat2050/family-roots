import { sb } from '../supabase.js';
import { S, imgUrl, isMaster, ensureBound } from '../store.js';
import { esc, actions, toast, fail, compressImage, requestRender } from '../util.js';

// Photos for the hall projector: kind='screen' snapshots, shown at random on the TV (tv.js).
export const screenPhotos = () => S.snapshots.filter((s) => s.kind === 'screen' && s.image_path);
const canDelete = (s) => S.kind === 'participant' && (s.author_id === S.meId || isMaster());

export function renderScreen() {
  const photos = screenPhotos();
  const mine = photos.filter((s) => s.author_id === S.meId).length;
  return `
    <div class="space-y-4">
      <div class="bg-gradient-to-l from-cyan-700 to-blue-900 text-white rounded-3xl p-4 shadow-md">
        <h2 class="font-black text-base">🎞️ תמונות למסך האולם</h2>
        <p class="text-xs text-cyan-100 mt-1">העלו סלפי או תמונות. המערכת בוחרת ביניהן באקראי ומקרינה אותן על המסך הגדול.</p>
      </div>

      <div class="bg-white rounded-3xl p-4 card-shadow border border-slate-100 space-y-2">
        <input id="screenCaption" maxlength="200" placeholder="כיתוב (לא חובה)"
          class="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm" />
        <div id="screenBtns" class="grid grid-cols-2 gap-2">
          <label class="bg-slate-900 text-white text-xs font-extrabold py-3 rounded-xl text-center cursor-pointer">
            🤳 סלפי עכשיו
            <input type="file" accept="image/*" capture="user" data-change="uploadScreen" class="hidden" />
          </label>
          <label class="bg-cyan-50 text-cyan-800 border border-cyan-200 text-xs font-extrabold py-3 rounded-xl text-center cursor-pointer">
            🖼️ מהגלריה (אפשר כמה)
            <input type="file" accept="image/*" multiple data-change="uploadScreen" class="hidden" />
          </label>
        </div>
        <p class="text-[11px] text-slate-500">העליתם ${mine} מתוך 30. התמונות האלה מיועדות למסך בלבד ולא מקבלות נקודות.</p>
      </div>

      <div class="grid grid-cols-2 gap-2">
        ${photos.map((s) => {
          const url = imgUrl(s.image_path);
          return `
            <div class="bg-white rounded-2xl overflow-hidden card-shadow border border-slate-100">
              ${url ? `<img src="${esc(url)}" alt="" loading="lazy" class="w-full h-36 object-cover" />` : '<div class="h-36 bg-slate-200"></div>'}
              <div class="p-2 text-[11px]">
                ${s.caption ? `<p class="font-bold text-slate-800 truncate">${esc(s.caption)}</p>` : ''}
                <div class="flex items-center justify-between gap-1 text-slate-400">
                  <span class="truncate">${esc(s.author_label)}</span>
                  ${canDelete(s) ? `<button data-act="deleteMoment" data-arg="${s.id}" class="text-rose-600 font-bold shrink-0">🗑️</button>` : ''}
                </div>
              </div>
            </div>`;
        }).join('') || '<p class="col-span-2 text-center text-xs text-slate-500 py-6">עוד אין תמונות למסך. תהיו הראשונים!</p>'}
      </div>
    </div>`;
}

Object.assign(actions, {
  async uploadScreen(_, input) {
    const files = [...(input.files || [])].slice(0, 10); // a gallery pick can be large; cap per batch
    if (!files.length) return;
    const btns = document.getElementById('screenBtns');
    btns?.classList.add('opacity-60', 'pointer-events-none');
    const caption = document.getElementById('screenCaption')?.value || '';
    let ok = 0;
    try {
      if (!(await ensureBound())) return;
      for (const file of files) { // sequential: venue Wi-Fi, and keeps the 30 cap check simple
        toast(`מעלה ${ok + 1}/${files.length}…`);
        const blob = await compressImage(file, 1280);
        const path = `${S.meId}/screen-${crypto.randomUUID()}.jpg`;
        const up = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' });
        if (up.error) throw up.error;
        const { error } = await sb.rpc('add_screen_photo', { p_image_path: path, p_caption: caption });
        if (error) {
          await sb.storage.from('photos').remove([path]); // don't leave an orphan if the cap was hit
          throw error;
        }
        ok++;
      }
      const c = document.getElementById('screenCaption'); if (c) c.value = '';
      toast(ok === 1 ? 'התמונה נשלחה למסך 🎉' : `${ok} תמונות נשלחו למסך 🎉`);
    } catch (e) {
      fail(e);
      if (ok) toast(`${ok} תמונות עלו לפני השגיאה`);
    } finally {
      btns?.classList.remove('opacity-60', 'pointer-events-none');
      input.value = '';
      requestRender();
    }
  },
});
