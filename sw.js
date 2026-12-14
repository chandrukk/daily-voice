// Offline support: serve the app shell from cache, refresh it in the background.
importScripts('version.js'); // sets self.DV_VERSION
const CACHE = 'daily-voice-' + self.DV_VERSION;
const SHELL = ['./', 'index.html', 'version.js', 'styles.css', 'insights.js', 'explore.js', 'reel.js', 'cartoon.js', 'app.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Network first so updates show up right away; fall back to cache when offline.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.endsWith('/version.js') && url.search) return; // update checks always go to the server
  e.respondWith(
    // no-cache: always check with the server (a quick "not modified" when nothing changed), so the
    // phone never mixes a new page with day-old scripts from the browser's own cache.
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
