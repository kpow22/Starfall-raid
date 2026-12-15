/* generated — scope /Starfall-raid/ */
const CACHE = 'starfall-d62a47b94b73';
const BASE = "/Starfall-raid/";
const PRECACHE = [
  "/Starfall-raid/.nojekyll",
  "/Starfall-raid/assets/index-Bt6_iBU0.js",
  "/Starfall-raid/assets/index-ZVoUJhfj.css",
  "/Starfall-raid/icons/apple-touch-icon.png",
  "/Starfall-raid/icons/favicon-32.png",
  "/Starfall-raid/icons/icon-192.png",
  "/Starfall-raid/icons/icon-512.png",
  "/Starfall-raid/icons/icon-maskable-512.png",
  "/Starfall-raid/index.html",
  "/Starfall-raid/manifest.webmanifest"
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    if (hit) return hit;
    try {
      const fresh = await fetch(req);
      if (fresh.ok) cache.put(req, fresh.clone());
      return fresh;
    } catch (err) {
      if (req.mode === 'navigate') {
        const shell = await cache.match(BASE + 'index.html');
        if (shell) return shell;
      }
      return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    }
  })());
});
