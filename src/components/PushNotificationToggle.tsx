'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  PUSH_OPT_OUT_KEY,
  ensureServiceWorkerReady,
  fetchPushServerStatus,
  getVapidPublicKey,
  isPushSupported,
  removePushSubscription,
  subscribeAndSyncDevicePush,
  subscriptionMatchesVapidKey,
  triggerPushNotification,
} from '@/lib/push-client';

type PushNotificationToggleProps = {
  pushAlertsEnabled?: boolean;
  onPushAlertsChange?: (enabled: boolean) => void;
};

export default function PushNotificationToggle({
  pushAlertsEnabled = true,
  onPushAlertsChange,
}: PushNotificationToggleProps) {
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [note, setNote] = useState('');
  const [noteIsError, setNoteIsError] = useState(false);
  const [serverIssue, setServerIssue] = useState('');

  const vapidKey = getVapidPublicKey();
  const onPushAlertsChangeRef = useRef(onPushAlertsChange);
  onPushAlertsChangeRef.current = onPushAlertsChange;

  useEffect(() => {
    const canPush = isPushSupported();
    setSupported(canPush);
    if (!canPush) return;

    setPermission(Notification.permission);
    if (!vapidKey) return;

    let active = true;
    (async () => {
      try {
        const reg = await ensureServiceWorkerReady();
        const sub = await reg.pushManager.getSubscription();
        const serverStatus = await fetchPushServerStatus();

        if (!active) return;

        if (serverStatus && (serverStatus.configured === false || serverStatus.vapidValid === false)) {
          const detail =
            serverStatus.error ||
            (serverStatus.missing && serverStatus.missing.length > 0
              ? `Server push setup missing: ${serverStatus.missing.join(', ')}`
              : 'Server VAPID configuration needs attention.');
          setServerIssue(detail);
        } else {
          setServerIssue('');
        }

        if (sub && Notification.permission === 'granted') {
          const needsServerSync =
            !subscriptionMatchesVapidKey(sub, vapidKey) ||
            serverStatus?.subscriptionCount === 0 ||
            serverStatus?.pushAlertsEnabled === false;
          if (needsServerSync) {
            await subscribeAndSyncDevicePush().catch(() => undefined);
            if (serverStatus?.pushAlertsEnabled === false) {
              onPushAlertsChangeRef.current?.(true);
            }
          }
          if (active) setEnabled(true);
        } else if (active) {
          setEnabled(false);
        }
      } catch {
        // Ignore service worker lookup errors in restricted preview frames
      }
    })();

    return () => {
      active = false;
    };
  }, [vapidKey]);

  async function toggle() {
    if (!supported || !vapidKey || busy || testing) return;
    setBusy(true);
    setNote('');
    setNoteIsError(false);

    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user || !session.access_token) {
        setNote('Please sign in to manage push alerts.');
        setNoteIsError(true);
        return;
      }

      const registration = await ensureServiceWorkerReady();
      const existing = await registration.pushManager.getSubscription();

      if (enabled && existing) {
        await removePushSubscription(existing.endpoint, session.access_token);
        await existing.unsubscribe();
        try {
          window.localStorage.setItem(PUSH_OPT_OUT_KEY, '1');
        } catch {
          // Ignore storage errors
        }
        setEnabled(false);
        onPushAlertsChange?.(false);
        setNote('Push alerts turned off on this device.');
        return;
      }

      const nextPermission = await Notification.requestPermission();
      setPermission(nextPermission);
      if (nextPermission !== 'granted') {
        setNote(
          nextPermission === 'denied'
            ? 'Notifications are blocked for VELO in your browser or Android app settings. Allow notifications there, then retry.'
            : 'Allow notifications in your browser to receive push alerts.'
        );
        setNoteIsError(true);
        return;
      }

      const { rotated } = await subscribeAndSyncDevicePush(session.access_token);
      setEnabled(true);
      if (!pushAlertsEnabled) {
        onPushAlertsChange?.(true);
      }

      const serverStatus = await fetchPushServerStatus(session.access_token);
      if (serverStatus && (serverStatus.configured === false || serverStatus.vapidValid === false)) {
        const detail =
          serverStatus.error ||
          `Server push configuration incomplete (${(serverStatus.missing ?? []).join(', ')}).`;
        setServerIssue(detail);
        setNote(`Device registered, but server push needs config: ${detail}`);
        setNoteIsError(true);
      } else {
        setServerIssue('');
        setNote(
          rotated
            ? 'Push alerts refreshed with updated security keys and enabled on this device.'
            : 'Push alerts enabled — alerts will arrive even when VELO is closed.'
        );
      }
    } catch (e) {
      const message = e && typeof e === 'object' && 'message' in e ? String(e.message) : '';
      setNote(message || 'Could not update push alert settings.');
      setNoteIsError(true);
    } finally {
      setBusy(false);
    }
  }

  async function sendTestAlert() {
    if (!supported || !vapidKey || busy || testing) return;
    setTesting(true);
    setNote('');
    setNoteIsError(false);

    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user || !session.access_token) {
        setNote('Sign in again before sending a test alert.');
        setNoteIsError(true);
        return;
      }

      await subscribeAndSyncDevicePush(session.access_token);
      if (!pushAlertsEnabled) {
        onPushAlertsChange?.(true);
      }

      const summary = await triggerPushNotification({ type: 'test_self' }, session.access_token);
      if (!summary) {
        setNote('Could not reach the push server. Check your connection and retry.');
        setNoteIsError(true);
        return;
      }

      if (summary.pushAlertsEnabled === false) {
        onPushAlertsChange?.(true);
      }

      if (summary.delivered > 0) {
        setNote(
          summary.pushAlertsEnabled === false
            ? `Test alert sent to ${summary.delivered} device${summary.delivered > 1 ? 's' : ''}, but incoming alerts are off in database settings — save settings once to sync.`
            : `Test alert sent to ${summary.delivered} device${summary.delivered > 1 ? 's' : ''}. You can lock your screen or close VELO to test background delivery.`
        );
        setNoteIsError(summary.pushAlertsEnabled === false);
        return;
      }

      if (summary.error) {
        setNote(summary.error);
        setNoteIsError(true);
        return;
      }

      const firstFailure = summary.results?.find(r => !r.ok);
      if (firstFailure) {
        const statusLabel = firstFailure.statusCode ? ` (${firstFailure.statusCode})` : '';
        setNote(
          `Push service rejected delivery${statusLabel}: ${firstFailure.error ?? 'Unknown error'}${
            firstFailure.pruned ? ' — expired subscription cleared, tap Enable again.' : ''
          }`
        );
        if (firstFailure.pruned) {
          setEnabled(false);
        }
        setNoteIsError(true);
        return;
      }

      setNote(
        summary.reason === 'no_self_subscription'
          ? 'No active device subscription was found on the server. Tap Enable push alerts to re-sync.'
          : 'No push alert could be delivered.'
      );
      setNoteIsError(true);
    } catch (e) {
      const message = e && typeof e === 'object' && 'message' in e ? String(e.message) : '';
      setNote(message || 'Failed to send test push alert.');
      setNoteIsError(true);
    } finally {
      setTesting(false);
    }
  }

  if (!supported) {
    return <p className="push-note">Push notifications are not supported in this browser.</p>;
  }

  if (!vapidKey) {
    return (
      <p className="push-note push-note-error">
        Push notifications require NEXT_PUBLIC_VAPID_PUBLIC_KEY configuration.
      </p>
    );
  }

  return (
    <div className="push-settings">
      <div className="push-actions-row">
        <button type="button" className="btn-primary" onClick={toggle} disabled={busy || testing}>
          {busy ? 'Updating…' : enabled ? 'Turn off push alerts' : 'Enable push alerts ↗'}
        </button>
        {enabled && (
          <button
            type="button"
            className="btn-secondary"
            onClick={sendTestAlert}
            disabled={busy || testing}
          >
            {testing ? 'Sending test…' : 'Send test alert'}
          </button>
        )}
      </div>
      {permission === 'denied' && !note && (
        <p className="push-note push-note-error" role="status">
          Browser notifications are blocked for VELO. Allow notifications in site or Android app settings.
        </p>
      )}
      {serverIssue && !note && (
        <p className="push-note push-note-error" role="status">
          {serverIssue}
        </p>
      )}
      {note && (
        <p className={`push-note${noteIsError ? ' push-note-error' : ''}`} role="status">
          {note}
        </p>
      )}
    </div>
  );
}
