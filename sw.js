// Uygulama kabuğu çevrimdışı da açılsın; veriler (api.github.com) buradan geçmez
const AD = 'borsa-4', KABUK = ['./', 'index.html', 'stil.css', 'hesap.js', 'app.js', 'manifest.webmanifest', 'ikon-180.png', 'ikon-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(AD).then(c => c.addAll(KABUK))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== AD).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(AD).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
