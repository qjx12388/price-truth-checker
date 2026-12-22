const CACHE_NAME = 'price-truth-companion-v0.5.0-dev';
const OCR_CACHE_NAME = 'price-truth-companion-ocr-v1';
const APP_SHELL = ['./', './index.html', './manifest.webmanifest', './icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && k !== OCR_CACHE_NAME)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// Strictly same-origin offline-first cache: never contacts external APIs or trackers.
// /ocr/* packs are fetched ONLY after explicit user click and persisted in OCR_CACHE_NAME.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const reqUrl = new URL(req.url);
  if (reqUrl.origin !== self.location.origin) return;

  if (reqUrl.pathname.includes('/ocr/')) {
    event.respondWith(
      caches.open(OCR_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const fresh = await fetch(req);
        if (fresh.ok) {
          await cache.put(req, fresh.clone());
        }
        return fresh;
      }),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => cached || fetch(req)),
  );
});
