'use client';

import { useEffect } from 'react';
import { initPWAInstallListeners, useOnlineStatus } from '@/lib/pwa-install';
import { persistPushSubscription, syncExistingPushSubscription } from '@/lib/push-client';
import { createClient } from '@/lib/supabase/client';

const SW_RELOAD_KEY = 'velo_sw_last_reload_ts';
const UPDATE_INTERVAL_MS = 5 * 60 * 1000;

export default function PWABootstrap() {
  const isOnline = useOnlineStatus();

  useEffect(() => {
    initPWAInstallListeners();

    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    let registration: ServiceWorkerRegistration | null = null;
    let refreshing = false;
    const hadController = Boolean(navigator.serviceWorker.controller);

    const activateWaiting = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
    };

    const checkForUpdates = () => {
      if (!registration || !navigator.onLine) return;
      registration.update().catch(() => undefined);
    };

    const handleControllerChange = () => {
      // Only auto-reload when upgrading from an already active SW (never on very first visit)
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

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    navigator.serviceWorker.addEventListener('message', handleSwMessage);

    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then(reg => {
        registration = reg;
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

        // Immediately check for newer deploy
        reg.update().catch(() => undefined);
        // Ensure active push subscriptions stay aligned with current VAPID key & signed-in account
        void syncExistingPushSubscription();
      })
      .catch(() => undefined);

    let unsubscribeAuth: (() => void) | null = null;
    try {
      const supabase = createClient();
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.access_token) {
          void syncExistingPushSubscription(session.access_token);
        }
      });
      unsubscribeAuth = () => subscription.unsubscribe();
    } catch {
      // Ignore if public env keys are unavailable during static build
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates();
        void syncExistingPushSubscription();
      }
    };

    const intervalId = window.setInterval(checkForUpdates, UPDATE_INTERVAL_MS);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', checkForUpdates);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', checkForUpdates);
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      unsubscribeAuth?.();
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="pwa-offline-pill" role="status" aria-live="polite">
      <span className="pwa-offline-dot" aria-hidden="true" />
      <span>Offline — reconnect for live updates</span>
    </div>
  );
}
