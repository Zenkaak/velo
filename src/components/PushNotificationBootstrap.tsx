'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import {
  PUSH_OPT_OUT_KEY,
  ensureServiceWorkerReady,
  getVapidPublicKey,
  isPushSupported,
  subscribeAndSyncDevicePush,
  syncExistingPushSubscription,
} from '@/lib/push-client';

export default function PushNotificationBootstrap() {
  const pathname = usePathname();
  const [userId, setUserId] = useState<string | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const vapidKey = getVapidPublicKey();
  const isContextualRoute =
    pathname === '/matches' ||
    pathname.startsWith('/messages') ||
    pathname === '/notifications' ||
    pathname === '/profile';

  const saveSubscription = useCallback(
    async (accessToken?: string | null) => {
      if (!vapidKey || !isPushSupported() || Notification.permission !== 'granted') return false;
      const synced = await syncExistingPushSubscription(accessToken);
      if (!synced) return false;
      setShowPrompt(false);
      setMessage('');
      return true;
    },
    [vapidKey]
  );

  useEffect(() => {
    const isPublicRoute =
      pathname === '/' ||
      pathname === '/auth' ||
      pathname === '/forgot-password' ||
      pathname === '/how-it-works' ||
      pathname === '/privacy' ||
      pathname === '/terms' ||
      pathname.startsWith('/vouch') ||
      pathname.startsWith('/checkin');
    if (isPublicRoute || !vapidKey || !isPushSupported()) return;

    const supabase = createClient();
    let active = true;
    let currentUid: string | null = null;
    let currentToken: string | null = null;
    let syncing = false;

    const syncUser = async (uid: string | null, token?: string | null) => {
      currentUid = uid;
      if (token) currentToken = token;
      if (!active || syncing) return;
      setUserId(uid);
      if (!uid) {
        setShowPrompt(false);
        setMessage('');
        return;
      }
      syncing = true;
      try {
        await ensureServiceWorkerReady();
        if (!active) return;

        if (Notification.permission === 'granted') {
          await saveSubscription(currentToken);
        } else if (Notification.permission === 'default') {
          const optedOut = (() => {
            try {
              return window.localStorage.getItem(PUSH_OPT_OUT_KEY) === '1';
            } catch {
              return false;
            }
          })();
          setShowPrompt(!optedOut);
          setMessage('');
        } else {
          setShowPrompt(false);
        }
      } catch (error) {
        if (active) {
          setShowPrompt(false);
          setMessage(
            error instanceof Error
              ? error.message
              : 'Could not register notifications on this device. Please retry.'
          );
        }
      } finally {
        syncing = false;
      }
    };

    const refreshCurrentDevice = () => {
      if (currentUid) void syncUser(currentUid, currentToken);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshCurrentDevice();
    };

    const startSync = () => {
      if (!active) return;
      void supabase.auth
        .getSession()
        .then(({ data }) => syncUser(data.session?.user.id ?? null, data.session?.access_token ?? null));
    };

    const timerId = window.setTimeout(startSync, 900);
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      void syncUser(session?.user.id ?? null, session?.access_token ?? null);
    });
    window.addEventListener('online', refreshCurrentDevice);
    window.addEventListener('focus', refreshCurrentDevice);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      active = false;
      window.clearTimeout(timerId);
      listener.subscription.unsubscribe();
      window.removeEventListener('online', refreshCurrentDevice);
      window.removeEventListener('focus', refreshCurrentDevice);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [pathname, saveSubscription, vapidKey]);

  async function enable() {
    if (!userId || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const permission =
        Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (permission !== 'granted') {
        setShowPrompt(false);
        setMessage(
          permission === 'denied'
            ? 'Notifications are blocked. Open Android Settings → Apps → Chrome (or VELO) → Notifications and allow them, then reopen VELO.'
            : 'Allow notifications when your browser asks so VELO can alert you.'
        );
        return;
      }
      await ensureServiceWorkerReady();
      await subscribeAndSyncDevicePush();
      setShowPrompt(false);
      setMessage('Notifications enabled on this device.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not enable notifications on this device.');
    } finally {
      setBusy(false);
    }
  }

  function dismissPrompt() {
    setShowPrompt(false);
    setMessage('');
    try {
      window.localStorage.setItem(PUSH_OPT_OUT_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }

  if (!userId || (!showPrompt && !message) || (showPrompt && !isContextualRoute)) return null;

  return (
    <div className="velo-push-prompt" role="status" aria-live="polite">
      <div className="velo-push-prompt-copy">
        <strong>{showPrompt ? 'Stay connected on VELO' : 'VELO notifications'}</strong>
        <span>
          {showPrompt
            ? 'Enable alerts for new likes, matches, messages, and Vibe Check calls even when VELO is closed.'
            : message}
        </span>
      </div>
      <div className="velo-push-prompt-actions">
        {showPrompt && (
          <button type="button" className="velo-push-allow" onClick={() => void enable()} disabled={busy}>
            {busy ? 'Enabling…' : 'Allow notifications'}
          </button>
        )}
        {!showPrompt &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted' &&
          !message.startsWith('Notifications enabled') && (
            <button type="button" className="velo-push-allow" onClick={() => void enable()} disabled={busy}>
              {busy ? 'Checking…' : 'Retry setup'}
            </button>
          )}
        <button
          type="button"
          className="velo-push-dismiss"
          onClick={dismissPrompt}
          aria-label="Dismiss notification prompt"
        >
          ×
        </button>
      </div>
    </div>
  );
}
