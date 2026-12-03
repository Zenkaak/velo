'use client';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

function decodeKey(value: string): Uint8Array {
  const padded = value + '='.repeat((4 - value.length % 4) % 4);
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, character => character.charCodeAt(0));
}

export default function PushNotificationToggle() {
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
    setSupported(true);
    navigator.serviceWorker.register('/sw.js').then(async registration => {
      const subscription = await registration.pushManager.getSubscription();
      if (!active) return;
      setEnabled(Boolean(subscription));
    }).catch(() => { if (active) setMessage('Push notifications are unavailable in this browser.'); });
    return () => { active = false; };
  }, []);

  async function toggle() {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Please sign in again.');
      const registration = await navigator.serviceWorker.register('/sw.js');
      if (enabled) {
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          await supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint);
          await subscription.unsubscribe();
        }
        setEnabled(false); setMessage('Push notifications turned off.');
      } else {
        if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) throw new Error('Push notifications are not configured yet.');
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') throw new Error('Allow notifications in your browser settings to enable alerts.');
        const subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeKey(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) as BufferSource
        });
        const json = subscription.toJSON();
        const { error } = await supabase.from('push_subscriptions').upsert({
          user_id: user.id,
          endpoint: subscription.endpoint,
          p256dh: json.keys?.p256dh,
          auth: json.keys?.auth
        }, { onConflict: 'endpoint' });
        if (error) { await subscription.unsubscribe(); throw error; }
        setEnabled(true); setMessage('You’ll receive alerts for new messages.');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not update notification settings.');
    } finally { setBusy(false); }
  }

  if (!supported) return <p className="push-note">Browser push notifications are not supported here.</p>;
  return <div className="push-settings">
    <button className="button button-secondary" type="button" onClick={() => void toggle()} disabled={busy}>
      {busy ? 'Please wait…' : enabled ? 'Turn off push alerts' : 'Enable push alerts ↗'}
    </button>
    {message && <p className="push-note" role="status">{message}</p>}
  </div>;
}
