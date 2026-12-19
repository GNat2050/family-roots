import { esc } from '../util.js';

export function renderLogin(prefill = '', note = '') {
  return `
    <div class="min-h-[80vh] flex flex-col justify-center gap-5">
      <div class="text-center">
        <div class="w-16 h-16 rounded-2xl bg-amber-400 text-3xl flex items-center justify-center mx-auto shadow">🌳</div>
        <h1 class="text-2xl font-black text-indigo-950 mt-3">רבעיות השושלת</h1>
        <p class="text-sm text-slate-500 mt-1">הזינו את הקוד האישי שקיבלתם מהמארגנים</p>
      </div>
      ${note ? `<div class="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-3 text-xs font-bold leading-relaxed">${note}</div>` : ''}
      <div class="bg-white rounded-3xl p-5 card-shadow border border-slate-100 space-y-3">
        <label for="inviteCode" class="text-xs font-bold text-slate-600 block">קוד אישי (6 תווים)</label>
        <input id="inviteCode" value="${esc(prefill)}" maxlength="6" autocomplete="one-time-code"
          autocapitalize="characters" spellcheck="false" inputmode="text" data-enter="login"
          class="w-full border-2 border-slate-200 focus:border-indigo-600 rounded-2xl px-4 py-3.5 text-2xl font-mono font-black text-center tracking-[0.4em] uppercase outline-none" dir="ltr" />
        <button data-act="login" id="loginBtn" class="w-full bg-indigo-600 text-white font-extrabold py-3.5 rounded-2xl text-sm shadow">
          כניסה לכנס
        </button>
        <p class="text-[11px] text-slate-400 text-center leading-relaxed">
          הקוד מחבר את הטלפון הזה לפרופיל שלכם. איבדתם אותו? פנו למוביל/ת השבט.
        </p>
      </div>
    </div>`;
}

export function renderConsent(name) {
  return `
    <div class="min-h-[80vh] flex flex-col justify-center">
      <div class="bg-white rounded-3xl p-5 card-shadow border border-slate-100 space-y-4">
        <h2 class="text-lg font-black text-slate-900">אישור הורה</h2>
        <p class="text-sm text-slate-600 leading-relaxed">
          ${esc(name)} מתחת לגיל 18. באפליקציה יוצגו תמונה, שם ופרופיל לשאר משתתפי הכנס בלבד.
          מתחת לגיל 16 קישורי רשתות חברתיות מוסתרים, ובצ׳ט אפשר לשלוח רק הודעות מוכנות מראש.
          הנתונים יימחקו לאחר הכנס.
        </p>
        <label class="flex items-start gap-2.5 text-sm font-bold text-slate-800">
          <input type="checkbox" id="consentBox" class="mt-1 w-5 h-5 accent-indigo-600" />
          <span>אני ההורה / האפוטרופוס ומאשר/ת השתתפות באפליקציה</span>
        </label>
        <button data-act="consent" class="w-full bg-indigo-600 text-white font-extrabold py-3 rounded-2xl text-sm">אישור והמשך</button>
      </div>
    </div>`;
}
