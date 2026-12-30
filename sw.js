// Odtwarzacz działa bez internetu: ten plik trzyma kopię aplikacji.
// Muzyki tu nie ma — utwory aplikacja zapisuje sama (zaszyfrowane pliki → pamięć urządzenia).
const V = 'muzyka-1.9.3';
const SHELL = [
  './', 'index.html', 'app.js?v=1.9.3', 'fale.js?v=1.9.3', 'crypto.js?v=1.9.3', 'tv.js?v=1.9.3', 'most.js?v=1.9.3', 'teksty.js?v=1.9.3', 'razem.js?v=1.9.3', 'zdalnie.js?v=1.9.3', 'pobierz.js?v=1.9.3', 'lib/qrcode.js', 'ekran.js?v=1.9.3', 'ekran-kod.js?v=1.9.3', 'ekran.css?v=1.9.3', 'style.css?v=1.9.3', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/fbc.svg', 'icons/muzyka.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png',
  'fonts/figtree-latin-400-normal.woff2', 'fonts/figtree-latin-ext-400-normal.woff2',
  'fonts/figtree-latin-500-normal.woff2', 'fonts/figtree-latin-ext-500-normal.woff2',
  'fonts/figtree-latin-700-normal.woff2', 'fonts/figtree-latin-ext-700-normal.woff2',
  'fonts/figtree-latin-800-normal.woff2', 'fonts/figtree-latin-ext-800-normal.woff2',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/data/') || /\.(apk|exe)$/.test(url.pathname)) return;
  e.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(V);
  try {
    const res = await Promise.race([
      // strona główna zawsze sprawdzana na serwerze, inaczej nowa wersja dochodziłaby dopiero po 10 minutach
      req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(req),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000)),
    ]);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(req)) || (await cache.match(req, { ignoreSearch: true })) ||
      (req.mode === 'navigate' ? (await cache.match('./')) || (await cache.match('index.html')) : null);
    if (hit) return hit;
    throw err;
  }
}
