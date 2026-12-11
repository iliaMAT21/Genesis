/* GENESIS service worker. Генерируется при сборке (vite.config.ts → genesisServiceWorker).
 * Стратегия:
 *  • при установке кэшируются ВСЕ файлы приложения (уроки встроены в JS) → полный офлайн;
 *  • навигация: сначала сеть, при отсутствии — кэшированный index.html;
 *  • статика: сначала кэш;
 *  • /api/* (ИИ) никогда не кэшируется.
 * Прогресс и память хранятся в IndexedDB и доступны офлайн независимо от SW. */
const VERSION = "mxirgis6";
const CACHE = 'genesis-' + VERSION;
const PRECACHE = ["./","./assets/index-DXhMTfd0.js","./assets/index-DNaRmJ5l.css","./assets/inter-cyrillic-opsz-italic-Ck9oD2H0.woff2","./assets/inter-cyrillic-opsz-normal-BFQXbQ-f.woff2","./assets/inter-greek-opsz-italic-mtaF_0H_.woff2","./assets/inter-greek-opsz-normal-BM0NlUE_.woff2","./assets/inter-latin-opsz-italic-BbqH_2Ar.woff2","./assets/inter-latin-opsz-normal-BwkfbSeq.woff2","./index.html","./manifest.webmanifest","./icons/icon-192.png","./icons/icon-512.png","./icons/apple-touch-icon.png","./icons/icon.svg"];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('genesis-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.includes('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./', copy));
          return res;
        })
        .catch(() => caches.match('./', { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(
      (cached) =>
        cached ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
