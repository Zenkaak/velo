const CACHE_NAME = 'velo-pwa-runtime-v2';
const PRECACHE_ASSETS = [
  '/manifest.json',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key => key !== CACHE_NAME)
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Strict network-first strategy so every deployment updates automatically while staying installable
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API calls, payment returns, or service worker script itself
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/payments/') ||
    url.pathname === '/sw.js'
  ) {
    return;
  }

  // HTML page navigations: always load live server response so updates appear immediately
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then(response => {
          if (response && response.ok && url.pathname === '/auth') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put('/auth', copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const authFallback = await caches.match('/auth');
          if (authFallback) return authFallback;
          return new Response(
            '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VELO — Offline</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,-apple-system,sans-serif;background:#0b0b0e;color:#fff;padding:24px;text-align:center}.card{max-width:340px}h1{font-size:22px;margin:0 0 8px;letter-spacing:-0.02em}p{font-size:14px;color:#a1a1aa;margin:0 0 20px;line-height:1.5}button{background:#fff;color:#0b0b0e;border:0;border-radius:999px;padding:11px 22px;font-weight:700;font-size:14px;cursor:pointer}</style></head><body><div class="card"><h1>You are offline</h1><p>Reconnect to the internet to continue using VELO. Your latest updates load automatically.</p><button onclick="location.reload()">Try again</button></div></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        })
    );
    return;
  }

  // Same-origin static assets (icons, fonts, Next.js chunks): network-first with offline cache fallback
  const isStaticAsset =
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/pwa-') ||
    url.pathname === '/apple-touch-icon.png' ||
    url.pathname === '/icon.svg' ||
    url.pathname === '/manifest.json' ||
    /\.(?:png|jpg|jpeg|webp|svg|ico|woff2?|css|js)$/i.test(url.pathname);

  if (isStaticAsset) {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then(response => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
  }
});

// Preserve existing Web Push notifications
self.addEventListener('push', event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data?.text() ?? 'You have a new notification.' };
  }
  const title = data.title || 'VELO';
  const options = {
    body: data.body || 'You have a new notification.',
    icon: data.icon || '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    data: { url: data.url || '/notifications' },
    tag: data.tag || `velo-${data.type || 'notification'}`,
    renotify: true,
    vibrate: [180, 90, 180],
    timestamp: Date.now(),
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/notifications', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          await client.navigate(target);
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    })()
  );
});
