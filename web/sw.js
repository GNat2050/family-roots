// Network-first for the app shell: always the latest version when online
// (important while the app is still changing), cached copy if the venue drops.
// Supabase API/realtime/storage are never cached.
const CACHE = 'family-roots-v1';
const SHELL = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'icons/icon-192.png',
  'js/app.js', 'js/config.js', 'js/env.js', 'js/supabase.js', 'js/store.js', 'js/util.js', 'js/qr.js',
  'js/views/login.js', 'js/views/hub.js', 'js/views/profile.js', 'js/views/qr.js',
  'js/views/match.js', 'js/views/album.js', 'js/views/game.js', 'js/views/tv.js', 'js/views/admin.js', 'js/views/screen.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // let CDNs/Supabase go direct
  e.respondWith(
    fetch(e.request)
      .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
