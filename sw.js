// Fresh files when there is signal, saved copies when there isn't.
const CACHE = 'kashmir-v6';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'store.js', 'money.js', 'places.js', 'config.js', 'vendor/firebase.js', 'vendor/anek.woff2', 'vendor/anek-ext.woff2', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // github.io hosts all of a person's sites on one origin, so only touch this app's caches.
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('kashmir-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request).then((r) => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    if (!saved) return fresh;
    // On a weak signal, stop waiting after 3 seconds.
    return Promise.race([fresh.catch(() => saved), new Promise((ok) => setTimeout(() => ok(saved), 3000))]);
  })());
});
