import { sb } from '../supabase.js';
import { S, me, avatar, bname, fullName, ensureBound } from '../store.js';
import { esc, br, STICKERS, actions, toast, fail, openModal, closeModal, squareImage, requestRender, confirmModal, linkedinUrl } from '../util.js';

const isMinorSocial = (p) => p.age < (S.settings?.social_min_age ?? 16);

export function renderProfile() {
  const m = me();
  const sticker = STICKERS.find((s) => s.id === m.sticker) || STICKERS[0];
  return `
    <div class="space-y-4">
      <div class="bg-white rounded-3xl overflow-hidden card-shadow border border-slate-100">
        <div class="${br(m.branch_id).bg} h-20 relative">
          <span class="absolute top-3 right-3 bg-black/30 text-white text-xs font-bold px-3 py-1 rounded-full">${esc(bname(m.branch_id))}</span>
          <span class="absolute top-3 left-3 bg-white text-slate-900 text-xs font-black px-2.5 py-1 rounded-full shadow">⭐ ${m.score} נק׳</span>
        </div>
        <div class="px-4 pb-5 -mt-10 relative">
          <div class="flex items-end justify-between">
            <div class="relative">
              <img src="${esc(avatar(m))}" alt="" class="w-24 h-24 rounded-2xl object-cover border-4 border-white shadow-lg bg-slate-200" />
              ${sticker.badge ? `<span class="absolute -bottom-2 -right-2 bg-amber-400 text-slate-950 text-[10px] font-black px-2 py-0.5 rounded-full shadow border border-white whitespace-nowrap">${sticker.badge}</span>` : ''}
            </div>
            <button data-act="openSelfie" class="bg-indigo-600 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl shadow">📸 סלפי ומסגרת</button>
          </div>
          <div class="mt-3">
            <div class="flex items-center gap-2">
              <h2 class="text-xl font-black text-slate-900">${esc(fullName(m))}</h2>
              <button data-act="editAge" class="text-xs font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md">גיל ${m.age} ✏️</button>
            </div>
            ${m.generation ? `<p class="text-xs font-bold text-indigo-700 mt-0.5">${esc(m.generation)}</p>` : ''}
          </div>

          <div class="grid grid-cols-1 gap-2 mt-3 text-xs">
            ${field('bio', '📝 משפט עליי', m.bio, 200)}
            <div class="grid grid-cols-2 gap-2">
              ${field('profession', '💼 מקצוע / עיסוק', m.profession, 80)}
              ${field('army', '🎖️ שירות / מסגרת', m.army, 80)}
            </div>
          </div>
          <button data-act="saveBasics" class="mt-2 w-full bg-slate-900 text-white text-xs font-extrabold py-2 rounded-xl">שמירת פרטים</button>

          ${isMinorSocial(m) ? '' : `
            <div class="flex gap-2 mt-3">
              <button data-act="editSocials" class="flex-1 bg-gradient-to-l from-pink-500 to-purple-600 text-white text-xs font-bold py-2 px-3 rounded-xl truncate">📷 ${esc(m.instagram ? '@' + m.instagram : 'חבר אינסטגרם')}</button>
              <button data-act="editSocials" class="flex-1 bg-blue-600 text-white text-xs font-bold py-2 px-3 rounded-xl truncate">📘 ${esc(m.facebook || 'חבר פייסבוק')}</button>
            </div>
            <button data-act="editSocials" class="w-full mt-2 bg-[#0a66c2] text-white text-xs font-bold py-2 px-3 rounded-xl truncate">💼 ${m.linkedin ? 'LinkedIn מחובר ✓' : 'חבר LinkedIn'}</button>`}
        </div>
      </div>

      <div class="bg-white rounded-3xl p-4 card-shadow border border-slate-100 space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="font-black text-sm text-slate-900">✨ הנדבך האישי שלי</h3>
          <span class="text-[11px] font-bold text-emerald-600">+15 נק׳ לתוספת (עד 5)</span>
        </div>
        <div>
          <label for="newHobby" class="text-xs font-bold text-slate-500 block mb-1.5">תחביבים למכנה משותף</label>
          <div class="flex flex-wrap gap-1.5 mb-2">
            ${m.hobbies.map((h, i) => `
              <span class="bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold px-2.5 py-1 rounded-full flex items-center gap-1">
                #${esc(h)}
                <button data-act="removeHobby" data-arg="${i}" aria-label="הסרה" class="text-indigo-400 font-black mr-1">×</button>
              </span>`).join('')}
          </div>
          <div class="flex gap-2">
            <input id="newHobby" maxlength="40" placeholder="למשל: גלישה, שחמט, יוגה" data-enter="addHobby"
              class="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs outline-none focus:border-indigo-500" />
            <button data-act="addHobby" class="bg-indigo-600 text-white text-xs font-extrabold px-4 rounded-xl">הוספה</button>
          </div>
        </div>
        <div class="pt-2 border-t border-slate-100">
          <label for="newFact" class="text-xs font-bold text-slate-500 block mb-1.5">🤫 עובדות מפתיעות – לא מוצגות למי שסורק אותך, הוא צריך לנחש אותן בשיחה</label>
          <ul class="space-y-1.5 mb-2">
            ${m.facts.map((f, i) => `
              <li class="bg-amber-50/70 border border-amber-200/70 rounded-xl px-3 py-2 text-xs text-slate-800 flex items-center justify-between gap-2">
                <span>💡 ${esc(f)}</span>
                <button data-act="removeFact" data-arg="${i}" aria-label="הסרה" class="text-slate-400 font-bold">×</button>
              </li>`).join('')}
          </ul>
          <div class="flex gap-2">
            <input id="newFact" maxlength="160" placeholder="עובדה מפתיעה או זיכרון משפחתי" data-enter="addFact"
              class="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs outline-none focus:border-amber-500" />
            <button data-act="addFact" class="bg-amber-500 text-slate-950 text-xs font-extrabold px-4 rounded-xl">הוספה</button>
          </div>
        </div>
      </div>

      <button data-act="logout" class="w-full text-xs font-bold text-slate-400 py-2">התנתקות מהמכשיר (יידרש הקוד האישי שוב)</button>
    </div>`;
}

const field = (id, label, value, max) => `
  <label class="bg-slate-50 p-2.5 rounded-xl border border-slate-100 block">
    <span class="text-[10px] text-slate-400 font-bold block">${label}</span>
    <input id="pf_${id}" value="${esc(value)}" maxlength="${max}" class="w-full bg-transparent font-bold text-slate-800 outline-none mt-0.5" />
  </label>`;

// Updates own row; RLS + column grants limit what can change. Returns the row with the
// server-computed score so the toast can show awarded points.
async function updateMe(patch) {
  const before = me().score;
  const { data, error } = await sb.from('participants').update(patch).eq('id', S.meId).select().single();
  if (error) throw error;
  S.participants.set(data.id, data);
  requestRender();
  return data.score - before;
}

const gained = (n) => (n > 0 ? ` (+${n} נק׳)` : '');

Object.assign(actions, {
  async saveBasics() {
    const v = (id) => document.getElementById('pf_' + id).value.trim();
    try { await updateMe({ bio: v('bio'), profession: v('profession'), army: v('army') }); toast('הפרטים נשמרו'); }
    catch (e) { fail(e); }
  },
  async addHobby() {
    const inp = document.getElementById('newHobby');
    const val = inp.value.trim().replace(/^#/, '');
    if (!val) return;
    const m = me();
    if (m.hobbies.some((h) => h.toLowerCase() === val.toLowerCase())) { toast('התחביב כבר ברשימה'); return; }
    inp.value = '';
    inp.blur();
    try { toast(`#${val} נוסף${gained(await updateMe({ hobbies: [...m.hobbies, val] }))}`); } catch (e) { fail(e); }
  },
  async removeHobby(i) {
    const h = [...me().hobbies]; h.splice(+i, 1);
    try { await updateMe({ hobbies: h }); } catch (e) { fail(e); }
  },
  async addFact() {
    const inp = document.getElementById('newFact');
    const val = inp.value.trim();
    if (!val) return;
    inp.value = '';
    inp.blur();
    try { toast(`העובדה נשמרה – עכשיו שינחשו אותה 😉${gained(await updateMe({ facts: [...me().facts, val] }))}`); } catch (e) { fail(e); }
  },
  async removeFact(i) {
    const f = [...me().facts]; f.splice(+i, 1);
    try { await updateMe({ facts: f }); } catch (e) { fail(e); }
  },
  editSocials() {
    const m = me();
    openModal(`
      <h3 class="font-black text-base text-slate-900 mb-1">🔗 רשתות חברתיות</h3>
      <p class="text-xs text-slate-500 mb-3">מי שיסרוק את התג שלך יוכל לעקוב אחריך.</p>
      <div class="space-y-3">
        <label class="block"><span class="text-xs font-bold text-slate-700 block mb-1">שם משתמש באינסטגרם</span>
          <input id="mInsta" dir="ltr" value="${esc(m.instagram)}" placeholder="username" class="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm" /></label>
        <label class="block"><span class="text-xs font-bold text-slate-700 block mb-1">שם בפייסבוק</span>
          <input id="mFb" value="${esc(m.facebook)}" class="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm" /></label>
        <label class="block"><span class="text-xs font-bold text-slate-700 block mb-1">פרופיל LinkedIn</span>
          <input id="mLi" dir="ltr" value="${esc(m.linkedin ? linkedinUrl(m.linkedin) : '')}" placeholder="https://www.linkedin.com/in/..." class="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm" />
          <span class="text-[11px] text-slate-500 block mt-1">מדביקים את הקישור לפרופיל (באפליקציית LinkedIn: הפרופיל שלי ← ··· ← שיתוף פרופיל ← העתקת קישור)</span></label>
        <div class="flex gap-2 pt-1">
          <button data-act="saveSocials" class="flex-1 bg-indigo-600 text-white font-extrabold py-2.5 rounded-xl text-xs">שמירה</button>
          <button data-act="closeModal" class="px-4 py-2.5 bg-slate-100 text-slate-600 font-bold rounded-xl text-xs">ביטול</button>
        </div>
      </div>`);
  },
  async saveSocials() {
    try {
      await updateMe({
        instagram: document.getElementById('mInsta').value.trim().replace(/^@/, ''),
        facebook: document.getElementById('mFb').value.trim(),
        linkedin: document.getElementById('mLi').value.trim(), // server keeps only the /in/<slug> part
      });
      closeModal(); toast('הקישורים נשמרו');
    } catch (e) { fail(e); }
  },
  openSelfie() {
    const m = me();
    openModal(`
      <h3 class="font-black text-base text-slate-900 mb-1">📸 סלפי ומסגרת</h3>
      <p class="text-xs text-slate-500 mb-3">צלמו עכשיו או בחרו תמונה מהגלריה.</p>
      <div class="space-y-3">
        <img id="selfiePreview" src="${esc(avatar(m))}" alt="" class="w-48 h-48 rounded-2xl object-cover mx-auto bg-slate-200" />
        <div class="grid grid-cols-2 gap-2">
          <label class="bg-slate-900 text-white text-xs font-bold py-2.5 rounded-xl text-center cursor-pointer">
            🤳 צילום עכשיו
            <input type="file" accept="image/*" capture="user" data-change="selfieFile" class="hidden" />
          </label>
          <label class="bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold py-2.5 rounded-xl text-center cursor-pointer">
            🖼️ מהגלריה
            <input type="file" accept="image/*" data-change="selfieFile" class="hidden" />
          </label>
        </div>
        <div>
          <span class="text-xs font-bold text-slate-700 block mb-1.5">סטיקר לתג</span>
          <div class="grid grid-cols-2 gap-1.5">
            ${STICKERS.map((s) => `
              <button data-act="selectSticker" data-arg="${s.id}"
                class="text-right text-[11px] font-bold p-2 rounded-xl border ${m.sticker === s.id ? 'bg-amber-100 border-amber-400 text-slate-900' : 'bg-slate-50 border-slate-200 text-slate-600'}">${s.label}</button>`).join('')}
          </div>
        </div>
        ${m.avatar_path ? `<button data-act="deleteAvatar" class="w-full bg-rose-50 text-rose-700 border border-rose-200 font-bold py-2 rounded-xl text-xs">🗑️ מחיקת תמונת הפרופיל</button>` : ''}
        <button data-act="closeModal" class="w-full bg-indigo-600 text-white font-extrabold py-2.5 rounded-xl text-xs">סגירה</button>
      </div>`);
  },
  async deleteAvatar() {
    if (!(await confirmModal('למחוק את תמונת הפרופיל? גם הפוסט "סלפי חדש" שלה באלבום יימחק.', { ok: '🗑️ מחיקה', danger: true }))) return;
    try {
      const { data, error } = await sb.rpc('delete_avatar');
      if (error) throw error;
      // Profile and album rows are already gone; file cleanup is best-effort (private bucket)
      if (data.image_path) {
        const rm = await sb.storage.from('photos').remove([data.image_path]);
        if (rm.error) console.warn('avatar file not removed', rm.error);
        S.snapshots = S.snapshots.filter((x) => x.image_path !== data.image_path);
      }
      const p = me(); if (p) p.avatar_path = null; // realtime also delivers this
      toast('תמונת הפרופיל נמחקה');
      actions.openSelfie(); // re-open to show the initials placeholder
      requestRender();
    } catch (e) { fail(e); }
  },
  async selfieFile(_, input) {
    const file = input.files?.[0];
    if (!file) return;
    try {
      toast('מעלה תמונה…');
      if (!(await ensureBound())) return;
      const blob = await squareImage(file, 512);
      const path = `${S.meId}/avatar-${Date.now()}.jpg`;
      const { error } = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' });
      if (error) throw error;
      const pts = await updateMe({ avatar_path: path });
      const prev = document.getElementById('selfiePreview');
      if (prev) prev.src = URL.createObjectURL(blob);
      toast('הסלפי נשמר והועלה לאלבום' + gained(pts));
    } catch (e) { fail(e); }
  },
  editAge() {
    const m = me();
    const minor = m.age < 18;
    openModal(`
      <h3 class="font-black text-base text-slate-900 mb-1">🎂 עדכון גיל</h3>
      <p class="text-xs text-slate-500 mb-3">${minor
        ? 'אפשר להוריד את הגיל כאן. להעלאת גיל פנו למוביל/ת השבט.'
        : 'הגיל קובע הגבלות לצעירים: מתחת ל-18 נדרש אישור הורה, ומתחת ל-16 הצ׳ט בהודעות מוכנות בלבד וללא רשתות חברתיות.'}</p>
      <input id="ageInput" type="number" inputmode="numeric" min="1" max="${minor ? m.age : 120}" value="${m.age}" data-enter="saveAge"
        class="w-full border-2 border-slate-200 focus:border-indigo-600 rounded-xl px-3 py-2.5 text-lg font-black text-center outline-none" />
      <div class="flex gap-2 mt-3">
        <button data-act="saveAge" class="flex-1 bg-indigo-600 text-white font-extrabold py-2.5 rounded-xl text-xs">שמירה</button>
        <button data-act="closeModal" class="px-4 py-2.5 bg-slate-100 text-slate-600 font-bold rounded-xl text-xs">ביטול</button>
      </div>`);
  },
  async saveAge() {
    const age = parseInt(document.getElementById('ageInput')?.value, 10);
    if (!(age >= 1 && age <= 120)) { toast('גיל לא תקין (1–120)'); return; }
    try {
      const { data, error } = await sb.rpc('set_my_age', { p_age: age });
      if (error) throw error;
      closeModal();
      if (data.needs_consent) { location.reload(); return; } // now under 18: show the parental-consent screen
      const p = me(); if (p) p.age = data.age; // realtime also delivers this
      toast('הגיל עודכן');
      requestRender();
    } catch (e) { fail(e); }
  },
  async selectSticker(id) {
    try { await updateMe({ sticker: id }); actions.openSelfie(); } catch (e) { fail(e); }
  },
  async logout() {
    if (!(await confirmModal('להתנתק מהמכשיר? כדי להיכנס שוב תצטרכו את הקוד האישי.', { ok: 'התנתקות' }))) return;
    await sb.auth.signOut();
    location.hash = '';
    location.reload();
  },
});
