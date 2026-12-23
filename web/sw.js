// Opens at once from the saved copy, then fetches the newest version for the next opening. Food data always comes from the server.
const C = 'kalkya-3', SHELL = ['/', '/style.css', '/app.js', '/anek.woff2', '/icon-192.png', '/app.webmanifest'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const key = e.request.mode === 'navigate' && (u.pathname === '/' || u.pathname.startsWith('/join/')) ? '/' : u.pathname; if (!SHELL.includes(key)) return;
  const net = fetch(e.request).then(async (r) => { if (r.ok) await (await caches.open(C)).put(key, r.clone()); return r; });
  e.waitUntil(net.catch(() => {})); e.respondWith(caches.match(key).then((hit) => hit || net));
});
