/* =============================================================
   BRIG MAËLLE · the "service worker" (makes the installed app work OFFLINE)
   -------------------------------------------------------------
   A small helper the browser keeps next to the site. It keeps a copy of
   the site's files on the device.

   - The site's own files (pages, CSS, JS, icons): NETWORK FIRST.
     With Internet, the newest version is always taken from GitHub (so every
     change still arrives by itself) and the copy is refreshed. Without
     Internet (or if GitHub takes more than 4 s), the copy is used.
   - Fonts and the Firebase library (other sites): the copy first, refreshed
     in the background.
   - Everything else (Firebase sign-in and database) is not touched: Firebase
     handles it itself.

   Change VERSION only if this file's way of working changes.
   ============================================================= */
const VERSION = 'brig-v2';
const CORE = [
  './', './index.html', './notes.html', './revision.html', './minuteurs.html', './agenda.html', './reglages.html',
  './css/style.css', './css/home.css', './css/grades.css', './css/revision.css', './css/minuteurs.css', './css/agenda.css', './css/settings.css',
  './css/note-page-images.css', './css/board-images.css', './css/vocab.css',
  './js/common.js', './js/cloud-config.js', './js/cloud.js', './js/data.js', './js/revisions.js', './js/notifs.js',
  './js/home.js', './js/grades.js', './js/notes-db.js', './js/objectifs.js', './js/note-images.js', './js/board.js', './js/note-page-images.js', './js/vocab-year1.js', './js/vocab.js', './js/revision.js', './js/minuteurs.js', './js/agenda.js', './js/settings.js',
  './manifest.webmanifest', './icons/icon-192.png', './icons/apple-touch-icon.png'
];
const CDN = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'];

// Install: copy the site's files (one missing file does not stop the others)
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION)
    .then((cache) => Promise.all(CORE.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => {}))))
    .then(() => self.skipWaiting()));
});

// A new version of this file: remove the old copies, take over the open pages
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    // only OUR old copies (the other site on this address keeps its own)
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('brig-') && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Network first, with a time limit; the copy if there is no network
function networkFirst(request) {
  return caches.open(VERSION).then((cache) => {
    // no-cache: ask GitHub if the file changed (skip the browser's own 10-minute copy).
    // A page opening ("navigate") cannot be re-sent with options: ask for its address instead.
    const fresh = request.mode === 'navigate'
      ? fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' })
      : fetch(request, { cache: 'no-cache' });
    const fromNet = fresh.then((res) => {
      if (res && res.ok) cache.put(request, res.clone());
      return res;
    });
    const timeout = new Promise((resolve) => setTimeout(resolve, 4000));
    return Promise.race([fromNet, timeout.then(() => cache.match(request, { ignoreSearch: true }))])
      .then((res) => res || fromNet)
      .catch(() => cache.match(request, { ignoreSearch: true })
        .then((res) => res || (request.mode === 'navigate' ? cache.match('./index.html') : undefined))
        .then((res) => res || new Response('Hors ligne', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })));
  });
}

// The copy first (fast), refreshed in the background
function cacheFirst(request) {
  return caches.open(VERSION).then((cache) => cache.match(request).then((hit) => {
    const fresh = fetch(request).then((res) => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
      return res;
    }).catch(() => hit);
    return hit || fresh;
  }));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (!url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;   // the other site (langue des signes)
    event.respondWith(networkFirst(req));
  } else if (CDN.includes(url.hostname)) {
    event.respondWith(cacheFirst(req));
  }
});
