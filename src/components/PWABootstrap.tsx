'use client';

import { useEffect } from 'react';
import { initPWAInstallListeners, useOnlineStatus } from '@/lib/pwa-install';
import { persistPushSubscription } from '@/lib/push-client';

const SW_RELOAD_KEY = 'velo_sw_last_reload_ts';
const UPDATE_INTERVAL_MS = 2 * 60 * 1000;
const STARTUP_DEFER_MS = 1800;

export default function PWABootstrap() {
  const isOnline = useOnlineStatus();

  useEffect(() => {
    initPWAInstallListeners();

    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    let registration: ServiceWorkerRegistration | null = null;
    let refreshing = false;
    let startupTask: number | null = null;
    let updateInterval: number | null = null;
    const hadController = Boolean(navigator.serviceWorker.controller);

    const activateWaiting = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    };

    const checkForUpdates = () => {
      if (!registration || !navigator.onLine) return;
      registration.update().catch(() => undefined);
    };

    const handleControllerChange = () => {
      if (!hadController || refreshing) return;
      const lastReload = Number(sessionStorage.getItem(SW_RELOAD_KEY) || '0');
      if (Date.now() - lastReload < 15000) return;
      refreshing = true;
      sessionStorage.setItem(SW_RELOAD_KEY, String(Date.now()));
      window.location.reload();
    };

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'PUSH_SUBSCRIPTION_CHANGED' && event.data?.subscription) {
        void persistPushSubscription(event.data.subscription as PushSubscriptionJSON).catch(err => {
          console.warn('[VELO Push] Failed to persist rotated SW subscription:', err);
        });
      }
    };

    const registerWorker = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then(reg => {
          registration = reg;
          // Immediately check for a newer worker so installed desktop PWAs don't
          // remain stuck on an obsolete offline fallback after reconnecting.
          void reg.update().catch(() => undefined);
          activateWaiting(reg);

          reg.addEventListener('updatefound', () => {
            const worker = reg.installing;
            if (!worker) return;
            worker.addEventListener('statechange', () => {
              if (worker.state === 'installed' && navigator.serviceWorker.controller) {
                worker.postMessage({ type: 'SKIP_WAITING' });
              }
            });
          });

          // Updates are checked after startup, not while the first screen is rendering.
          updateInterval = window.setInterval(checkForUpdates, UPDATE_INTERVAL_MS);
        })
        .catch(() => undefined);
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    navigator.serviceWorker.addEventListener('message', handleSwMessage);

    // Keep auth and first paint clear of service-worker registration work.
    // Notification setup is handled by PushNotificationBootstrap.
    startupTask = window.setTimeout(registerWorker, STARTUP_DEFER_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') checkForUpdates();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', checkForUpdates);

    return () => {
      if (startupTask !== null) window.clearTimeout(startupTask);
      if (updateInterval !== null) window.clearInterval(updateInterval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', checkForUpdates);
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="pwa-offline-pill" role="status" aria-live="polite">
      <span className="pwa-offline-dot" aria-hidden="true" />
      <span>Connection issue — checking VELO server</span>
    </div>
  );
}
