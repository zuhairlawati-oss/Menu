// Keeps the app working without internet. Raise the number when files change.
const V = 'menu-11', FILES = ['./', 'index.html', 'app.css', 'art.js', 'engine.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png', 'fonts/serif.woff2', 'fonts/sans-400.woff2', 'fonts/sans-600.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }))); });
