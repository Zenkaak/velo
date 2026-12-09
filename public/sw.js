const CACHE_NAME = 'velo-pwa-runtime-v8';
const PUSH_DIAG_CACHE = 'velo-push-diag-v1';
const PUSH_DIAG_KEY = '/_velo_sw_last_push.json';
const PRECACHE_ASSETS = [
  '/',
  '/auth?source=pwa',
  '/manifest.json',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

const OFFLINE_FALLBACK_HTML =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VELO — Connection</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,-apple-system,sans-serif;background:#0b0b0e;color:#fff;padding:24px;text-align:center}.card{max-width:360px}h1{font-size:22px;margin:0 0 8px;letter-spacing:-0.02em}p{font-size:14px;color:#a1a1aa;margin:0 0 20px;line-height:1.5}button{background:#fff;color:#0b0b0e;border:0;border-radius:999px;padding:11px 22px;font-weight:700;font-size:14px;cursor:pointer}</style></head><body><div class="card"><h1 id="velo-offline-title">Connection interrupted</h1><p id="velo-offline-body">Checking your connection and reloading VELO…</p><button id="velo-offline-btn" type="button">Try again</button></div><script>(function(){var t=document.getElementById("velo-offline-title"),b=document.getElementById("velo-offline-body"),btn=document.getElementById("velo-offline-btn");function showOffline(){t.textContent="You are offline";b.textContent="Reconnect to the internet to continue using VELO. Your latest updates load automatically.";}function reloadNow(){window.location.replace(window.location.href);}function probe(){fetch("/manifest.json?ping="+Date.now(),{cache:"no-store"}).then(function(r){if(r&&r.ok){reloadNow();}else if(!navigator.onLine){showOffline();}else{b.textContent="VELO could not reach the server just now. Tap Try again to reload.";}}).catch(function(){if(!navigator.onLine){showOffline();}else{b.textContent="VELO could not reach the server just now. Tap Try again to reload.";}});}window.addEventListener("online",reloadNow);if(btn){btn.addEventListener("click",reloadNow);}if(!navigator.onLine){showOffline();}probe();})();</script></body></html>';

self.addEventListener('install', event => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(cache =>
        Promise.all(PRECACHE_ASSETS.map(asset => cache.add(asset).catch(() => undefined)))
      )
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
            .filter(key => key !== CACHE_NAME && key !== PUSH_DIAG_CACHE)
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

function cacheNavigationResponse(url, response) {
  if (
    !response ||
    !response.ok ||
    response.type !== 'basic' ||
    (url.pathname !== '/' && url.pathname !== '/auth')
  ) {
    return;
  }
  const copy = response.clone();
  caches
    .open(CACHE_NAME)
    .then(cache => {
      if (url.pathname === '/') {
        cache.put('/', copy).catch(() => undefined);
      } else {
        cache.put('/auth?source=pwa', copy.clone()).catch(() => undefined);
        cache.put('/auth', copy).catch(() => undefined);
      }
    })
    .catch(() => undefined);
}

async function handleNavigateRequest(request, url) {
  try {
    const networkResponse = await fetch(request);
    cacheNavigationResponse(url, networkResponse);
    return networkResponse;
  } catch {
    try {
      const retryResponse = await fetch(url.href, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        redirect: 'follow',
      });
      if (retryResponse.redirected && retryResponse.url) {
        return Response.redirect(retryResponse.url, 302);
      }
      cacheNavigationResponse(url, retryResponse);
      return retryResponse;
    } catch {
      const cached = await caches.match(request);
      if (cached) return cached;
      if (url.pathname === '/' || url.pathname === '') {
        const rootFallback = await caches.match('/');
        if (rootFallback) return rootFallback;
      }
      const pwaStartFallback = await caches.match('/auth?source=pwa');
      if (pwaStartFallback) return pwaStartFallback;
      const authFallback = await caches.match('/auth');
      if (authFallback) return authFallback;
      return new Response(OFFLINE_FALLBACK_HTML, {
        status: 503,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
  }
}

// Network-first for HTML pages; fast cache strategies for static assets & hashed chunks
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;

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

  // Instant cache-first for PWA notification icons/manifest so background notifications never stall in Android Doze
  if (
    url.pathname.startsWith('/pwa-') ||
    url.pathname === '/apple-touch-icon.png' ||
    url.pathname === '/icon.svg'
  ) {
    event.respondWith(
      caches.match(request, { ignoreSearch: true }).then(cached => {
        const networkFetch = fetch(request)
          .then(response => {
            if (response && response.ok && response.type === 'basic') {
              const copy = response.clone();
              caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => undefined);
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
    return;
  }

  // HTML page navigations: always load live server response with retry before offline fallback
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigateRequest(request, url));
    return;
  }

  function isCacheableStaticResponse(response) {
    if (!response || !response.ok || response.type !== 'basic') return false;
    const cc = (response.headers.get('cache-control') || '').toLowerCase();
    return !cc.includes('no-store') && !cc.includes('no-cache');
  }

  // Immutable Next.js hashed assets (JS/CSS/fonts): instant cache-first when cacheable (never cache no-store dev chunks)
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.match(request).then(cached => {
        if (cached) return cached;
        return fetch(request).then(response => {
          if (isCacheableStaticResponse(response)) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => undefined);
          }
          return response;
        });
      })
    );
    return;
  }

  // Static images and fonts: stale-while-revalidate for fast paint
  const isStaticAsset = /\.(?:png|jpg|jpeg|webp|avif|svg|ico|woff2?)$/i.test(url.pathname);

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then(cached => {
        const networkFetch = fetch(request)
          .then(response => {
            if (isCacheableStaticResponse(response)) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => undefined);
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
  }
});

function resolveNotificationTarget(rawUrl) {
  try {
    const parsed = new URL(typeof rawUrl === 'string' && rawUrl ? rawUrl : '/notifications', self.location.origin);
    if (parsed.origin !== self.location.origin) {
      return new URL('/notifications', self.location.origin).href;
    }
    return parsed.href;
  } catch {
    return new URL('/notifications', self.location.origin).href;
  }
}

// Background Web Push handler — Android Chrome / installed PWA / desktop
self.addEventListener('push', event => {
  event.waitUntil(
    (async () => {
      const swWakeAt = Date.now();
      let data = {};
      if (event.data) {
        try {
          data = event.data.json();
        } catch {
          try {
            data = { body: event.data.text() };
          } catch {
            data = {};
          }
        }
      }

      const eventType = typeof data.type === 'string' ? data.type : 'notification';
      const matchId = typeof data.matchId === 'string' ? data.matchId : '';
      const sentAt = typeof data.timestamp === 'number' ? data.timestamp : null;
      const title = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'VELO';
      const body =
        typeof data.body === 'string' && data.body.trim()
          ? data.body.trim()
          : 'You have a new update on VELO.';
      const tag =
        typeof data.tag === 'string' && data.tag.trim()
          ? data.tag.trim()
          : matchId
          ? `velo-${eventType}-${matchId}`
          : `velo-${eventType}`;
      const targetUrl = resolveNotificationTarget(data.url);

      const options = {
        body,
        icon: typeof data.icon === 'string' && data.icon ? data.icon : '/pwa-192x192.png',
        badge: typeof data.badge === 'string' && data.badge ? data.badge : '/pwa-192x192.png',
        tag,
        renotify: true,
        silent: false,
        requireInteraction: eventType === 'vibe_call',
        timestamp: sentAt ?? swWakeAt,
        vibrate: eventType === 'vibe_call' ? [250, 120, 250, 120, 250] : [180, 70, 180],
        data: {
          url: targetUrl,
          type: eventType,
          matchId,
        },
      };

      const renderMinimalFallback = async () => {
        await self.registration.showNotification(title, {
          body,
          tag,
          renotify: true,
          silent: false,
          timestamp: sentAt ?? swWakeAt,
          data: options.data,
        });
      };

      let rendered = false;
      try {
        await Promise.race([
          self.registration.showNotification(title, options).then(() => {
            rendered = true;
          }),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('showNotification timeout')), 2500)
          ),
        ]);
      } catch (err) {
        if (!rendered) {
          console.error('[VELO SW] showNotification primary attempt failed, retrying minimal:', err);
          try {
            await renderMinimalFallback();
            rendered = true;
          } catch (fallbackErr) {
            console.error('[VELO SW] showNotification fallback failed:', fallbackErr);
          }
        }
      }

      if (rendered) {
        const shownAt = Date.now();
        try {
          const diagCache = await caches.open(PUSH_DIAG_CACHE);
          await diagCache.put(
            PUSH_DIAG_KEY,
            new Response(
              JSON.stringify({
                type: eventType,
                title,
                sentAt,
                swWakeAt,
                shownAt,
              }),
              { headers: { 'Content-Type': 'application/json' } }
            )
          );
        } catch {
          // Ignore cache diagnostics write failure
        }
      }
    })()
  );
});

// Automatically recover when Chrome/Android rotates the push subscription in the background
self.addEventListener('pushsubscriptionchange', event => {
  event.waitUntil(
    (async () => {
      try {
        const applicationServerKey = event.oldSubscription?.options?.applicationServerKey;
        if (!applicationServerKey) return;
        const freshSub = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const serialized = freshSub.toJSON();
        for (const client of clients) {
          client.postMessage({
            type: 'PUSH_SUBSCRIPTION_CHANGED',
            subscription: serialized,
          });
        }
      } catch (err) {
        console.warn('[VELO SW] pushsubscriptionchange recovery deferred:', err);
      }
    })()
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = resolveNotificationTarget(event.notification.data?.url);

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          try {
            if ('navigate' in client && typeof client.navigate === 'function') {
              await client.navigate(target);
            }
            return await client.focus();
          } catch {
            // Fall through to openWindow if frozen/unresponsive background client cannot navigate
          }
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(target);
      }
      return undefined;
    })()
  );
});
