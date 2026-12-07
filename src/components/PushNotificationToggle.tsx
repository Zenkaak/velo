'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function PushNotificationToggle() {
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  useEffect(() => {
    const canPush =
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    setSupported(canPush);
    if (!canPush || !vapidKey) return;

    let active = true;
    (async () => {
      try {
        const reg = await navigator.serviceWorker.register('/sw.js');
        let sub = await reg.pushManager.getSubscription();
        if (!sub && Notification.permission === 'granted') {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidKey),
          });
        }
        if (sub) {
          const { data: { user } } = await createClient().auth.getUser();
          if (user) {
            const json = sub.toJSON();
            const p256dh = json.keys?.p256dh ?? '';
            const auth = json.keys?.auth ?? '';
            if (sub.endpoint && p256dh && auth) {
              const { error } = await createClient().from('push_subscriptions').upsert(
                { user_id: user.id, endpoint: sub.endpoint, p256dh, auth },
                { onConflict: 'endpoint' }
              );
              if (error) throw error;
            }
          }
          if (active) setEnabled(true);
        }
      } catch {
        // The browser may block auto-subscription; the member can enable it with the button.
      }
    })();
    return () => {
      active = false;
    };
  }, [vapidKey]);

  async function toggle() {
    if (!supported || !vapidKey || busy) return;
    setBusy(true);
    setNote('');
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setNote('Please sign in to manage push alerts.');
        return;
      }

      const registration = await navigator.serviceWorker.register('/sw.js');
      const existing = await registration.pushManager.getSubscription();

      if (enabled && existing) {
        await supabase
          .from('push_subscriptions')
          .delete()
          .eq('user_id', user.id)
          .eq('endpoint', existing.endpoint);
        await existing.unsubscribe();
        setEnabled(false);
        setNote('Push alerts turned off.');
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setNote('Allow notifications in your browser to receive push alerts.');
        return;
      }

      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        }));

      const json = subscription.toJSON();
      const p256dh = json.keys?.p256dh ?? '';
      const auth = json.keys?.auth ?? '';
      if (!subscription.endpoint || !p256dh || !auth) {
        throw new Error('Could not read push subscription keys.');
      }

      const { error } = await supabase.from('push_subscriptions').upsert(
        {
          user_id: user.id,
          endpoint: subscription.endpoint,
          p256dh,
          auth,
        },
        { onConflict: 'endpoint' }
      );
      if (error) throw error;
      setEnabled(true);
      setNote('Push alerts enabled on this device.');
    } catch (e) {
      const message = e && typeof e === 'object' && 'message' in e ? String(e.message) : '';
      setNote(message || 'Could not update push alert settings.');
    } finally {
      setBusy(false);
    }
  }

  if (!supported) {
    return <p className="push-note">Push notifications are not supported in this browser.</p>;
  }

  if (!vapidKey) {
    return <p className="push-note">Push notifications require VAPID configuration.</p>;
  }

  return (
    <div className="push-settings">
      <button type="button" className="btn-primary" onClick={toggle} disabled={busy}>
        {busy ? 'Updating…' : enabled ? 'Turn off push alerts' : Notification.permission === 'denied' ? 'Enable in device settings' : 'Enable push alerts ↗'}
      </button>
      {!enabled && Notification.permission === 'default' && <p className="push-note">Push alerts are on by default in VELO. Allow notifications when your device asks so likes, matches, messages and calls can reach you.</p>}
      {!enabled && Notification.permission === 'denied' && <p className="push-note">Notifications are blocked by your browser or device. Open site permissions in your browser settings and allow notifications for VELO.</p>}
      {note && <p className="push-note" role="status">{note}</p>}
    </div>
  );
}
