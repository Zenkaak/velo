'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

function base64ToBytes(value: string) {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const raw = window.atob((value + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, char => char.charCodeAt(0));
}

export default function PushNotificationBootstrap() {
  const [userId, setUserId] = useState<string | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  const saveSubscription = useCallback(async (uid: string, registration: ServiceWorkerRegistration) => {
    if (!vapidKey || !('PushManager' in window) || !('Notification' in window) || Notification.permission !== 'granted') return false;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64ToBytes(vapidKey),
      });
    }
    const keys = subscription.toJSON().keys;
    if (!subscription.endpoint || !keys?.p256dh || !keys?.auth) throw new Error('Device push subscription is incomplete.');
    const { error } = await createClient().from('push_subscriptions').upsert({
      user_id: uid, endpoint: subscription.endpoint, p256dh: keys.p256dh, auth: keys.auth,
    }, { onConflict: 'endpoint' });
    if (error) throw error;
    setShowPrompt(false);
    setMessage('');
    return true;
  }, [vapidKey]);

  useEffect(() => {
    if (!vapidKey || !('serviceWorker' in navigator) || !('Notification' in window)) return;
    const supabase = createClient();
    let active = true;
    let currentUid: string | null = null;
    let syncing = false;

    const syncUser = async (uid: string | null) => {
      currentUid = uid;
      if (!active || syncing) return;
      setUserId(uid);
      if (!uid) { setShowPrompt(false); return; }
      syncing = true;
      try {
        const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        // Refresh the worker when the device reconnects or returns to VELO, so a stale
        // installed worker cannot keep an old push handler indefinitely.
        await registration.update().catch(() => undefined);
        const readyRegistration = await navigator.serviceWorker.ready;
        if (!active) return;
        if (Notification.permission === 'granted') {
          await saveSubscription(uid, readyRegistration);
        } else if (Notification.permission === 'default') {
          setShowPrompt(true);
        } else {
          setShowPrompt(false);
        }
      } catch {
        if (active) setMessage('Could not register notifications on this device yet.');
      } finally {
        syncing = false;
      }
    };

    const refreshCurrentDevice = () => {
      if (currentUid) void syncUser(currentUid);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshCurrentDevice();
    };

    void supabase.auth.getSession().then(({ data }) => syncUser(data.session?.user.id ?? null));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      void syncUser(session?.user.id ?? null);
    });
    window.addEventListener('online', refreshCurrentDevice);
    window.addEventListener('focus', refreshCurrentDevice);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      active = false;
      listener.subscription.unsubscribe();
      window.removeEventListener('online', refreshCurrentDevice);
      window.removeEventListener('focus', refreshCurrentDevice);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [saveSubscription, vapidKey]);

  async function enable() {
    if (!userId || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setMessage('Allow notifications for VELO in your browser or Android app settings.');
        setShowPrompt(permission === 'default');
        return;
      }
      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await registration.update().catch(() => undefined);
      const readyRegistration = await navigator.serviceWorker.ready;
      await saveSubscription(userId, readyRegistration);
      setMessage('Notifications are enabled on this device.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not enable notifications on this device.');
    } finally {
      setBusy(false);
    }
  }

  if (!userId || (!showPrompt && !message)) return null;
  return (
    <div className="velo-push-prompt" role="status" aria-live="polite">
      <div className="velo-push-prompt-copy">
        <strong>{showPrompt ? 'Stay connected on VELO' : 'VELO notifications'}</strong>
        <span>{showPrompt ? 'Get new likes, matches, messages and call alerts on this device.' : message}</span>
      </div>
      {showPrompt && <button type="button" onClick={() => void enable()} disabled={busy}>{busy ? 'Enabling…' : 'Allow notifications'}</button>}
      {!showPrompt && <button type="button" className="velo-push-dismiss" onClick={() => setMessage('')} aria-label="Dismiss">×</button>}
    </div>
  );
}
