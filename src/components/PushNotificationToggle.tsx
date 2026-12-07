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
  const [testingMode, setTestingMode] = useState<'instant' | 'closed' | null>(null);
  const [note, setNote] = useState('');
  const [noteIsError, setNoteIsError] = useState(false);
  const [serverIssue, setServerIssue] = useState('');
  const [diagnosticNote, setDiagnosticNote] = useState('');
  const [diagnosticIsError, setDiagnosticIsError] = useState(false);
  const [lastPushTiming, setLastPushTiming] = useState('');

  const vapidKey = getVapidPublicKey();
  const onPushAlertsChangeRef = useRef(onPushAlertsChange);
  onPushAlertsChangeRef.current = onPushAlertsChange;
  const testing = testingMode !== null;

  async function refreshLastPushTiming() {
    if (typeof window === 'undefined' || !('caches' in window)) return;
    try {
      const diagCache = await window.caches.open('velo-push-diag-v1');
      const match = await diagCache.match('/_velo_sw_last_push.json');
      if (!match) {
        setLastPushTiming('');
        return;
      }
      const data = (await match.json()) as {
        sentAt?: number | null;
        swWakeAt?: number;
        shownAt?: number;
      };
      if (typeof data.sentAt === 'number' && typeof data.swWakeAt === 'number') {
        const wakeDelayMs = Math.max(0, data.swWakeAt - data.sentAt);
        const renderMs =
          typeof data.shownAt === 'number' ? Math.max(0, data.shownAt - data.swWakeAt) : 0;
        const wakeSec = (wakeDelayMs / 1000).toFixed(1);
        if (wakeDelayMs > 8000) {
          setLastPushTiming(
            `Last push waited ${wakeSec}s before Android woke Chrome (rendered in ${renderMs}ms once awake). Allow Auto-Start & Unrestricted battery for Chrome and VELO.`
          );
        } else {
          setLastPushTiming(
            `Last push reached device in ${wakeSec}s and rendered in ${renderMs}ms.`
          );
        }
      }
    } catch {
      // Ignore cache read issues
    }
  }

  function applyServerDiagnostics(
    serverStatus: Awaited<ReturnType<typeof fetchPushServerStatus>>,
    hasLocalSub: boolean
  ) {
    if (!serverStatus) {
      setDiagnosticNote('');
      setDiagnosticIsError(false);
      return;
    }

    if (serverStatus.configured === false || serverStatus.vapidValid === false) {
      const detail =
        serverStatus.error ||
        (serverStatus.missing && serverStatus.missing.length > 0
          ? `Server push setup missing: ${serverStatus.missing.join(', ')}`
          : 'Server VAPID configuration needs attention.');
      setServerIssue(detail);
    } else {
      setServerIssue('');
    }

    if (!hasLocalSub) {
      setDiagnosticNote('');
      setDiagnosticIsError(false);
      return;
    }

    const count = serverStatus.subscriptionCount ?? 0;
    const deviceLabel =
      serverStatus.thisDeviceRegistered === true
        ? 'This device is linked'
        : serverStatus.thisDeviceRegistered === false
          ? 'This device needs re-sync'
          : 'Device sync active';
    const roleHint =
      serverStatus.hasServiceRole === false
        ? ' · SUPABASE_SERVICE_ROLE_KEY is missing on server'
        : '';

    setDiagnosticNote(
      `${deviceLabel} (${count} device${count === 1 ? '' : 's'} registered)${roleHint}.`
    );
    setDiagnosticIsError(
      serverStatus.thisDeviceRegistered === false || serverStatus.hasServiceRole === false
    );
  }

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
        let serverStatus = await fetchPushServerStatus(undefined, sub?.endpoint);

        if (!active) return;

        if (sub && Notification.permission === 'granted') {
          const needsServerSync =
            !subscriptionMatchesVapidKey(sub, vapidKey) ||
            serverStatus?.thisDeviceRegistered === false ||
            serverStatus?.subscriptionCount === 0 ||
            serverStatus?.pushAlertsEnabled === false;
          if (needsServerSync) {
            const synced = await subscribeAndSyncDevicePush().catch(() => null);
            if (serverStatus?.pushAlertsEnabled === false) {
              onPushAlertsChangeRef.current?.(true);
            }
            const refreshedStatus = await fetchPushServerStatus(
              undefined,
              synced?.subscription?.endpoint ?? sub.endpoint
            );
            if (refreshedStatus) {
              serverStatus = refreshedStatus;
            }
          }
          if (active) {
            setEnabled(true);
            applyServerDiagnostics(serverStatus, true);
            void refreshLastPushTiming();
          }
        } else if (active) {
          setEnabled(false);
          applyServerDiagnostics(serverStatus, false);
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
        setDiagnosticNote('');
        setDiagnosticIsError(false);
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

      const { subscription, rotated } = await subscribeAndSyncDevicePush(session.access_token);
      setEnabled(true);
      if (!pushAlertsEnabled) {
        onPushAlertsChange?.(true);
      }

      const serverStatus = await fetchPushServerStatus(
        session.access_token,
        subscription.endpoint
      );
      applyServerDiagnostics(serverStatus, true);

      if (serverStatus && (serverStatus.configured === false || serverStatus.vapidValid === false)) {
        const detail =
          serverStatus.error ||
          `Server push configuration incomplete (${(serverStatus.missing ?? []).join(', ')}).`;
        setNote(`Device registered, but server push needs config: ${detail}`);
        setNoteIsError(true);
      } else {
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

  async function sendTestAlert(delayMs = 0) {
    if (!supported || !vapidKey || busy || testing) return;
    setTestingMode(delayMs > 0 ? 'closed' : 'instant');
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

      if (delayMs > 0) {
        setNote('Close VELO or lock your screen right now — background alert arriving in 5 seconds…');
        setNoteIsError(false);
      }

      let activeEndpoint: string | undefined;
      if (delayMs === 0 || !enabled) {
        const { subscription } = await subscribeAndSyncDevicePush(session.access_token);
        activeEndpoint = subscription.endpoint;
      }
      if (!pushAlertsEnabled) {
        onPushAlertsChange?.(true);
      }

      const summary = await triggerPushNotification(
        delayMs > 0 ? { type: 'test_self', delay_ms: delayMs } : { type: 'test_self' },
        session.access_token
      );
      const refreshedStatus = await fetchPushServerStatus(
        session.access_token,
        activeEndpoint
      );
      applyServerDiagnostics(refreshedStatus, true);
      void refreshLastPushTiming();

      if (!summary) {
        setNote('Could not reach the push server. Check your connection and retry.');
        setNoteIsError(true);
        return;
      }

      if (summary.pushAlertsEnabled === false) {
        onPushAlertsChange?.(true);
      }

      if (summary.delivered > 0) {
        if (delayMs > 0) {
          setNote(
            `Background alert delivered to ${summary.delivered} device${summary.delivered > 1 ? 's' : ''}. If it only appeared after reopening VELO, turn off Android Battery Saver and allow Unrestricted background activity for Chrome and VELO.`
          );
          setNoteIsError(false);
          return;
        }
        setNote(
          summary.pushAlertsEnabled === false
            ? `Test alert sent to ${summary.delivered} device${summary.delivered > 1 ? 's' : ''}, but incoming alerts are off in database settings — save settings once to sync.`
            : `Test alert sent to ${summary.delivered} device${summary.delivered > 1 ? 's' : ''}. Use "Test while closed (5s)" to verify locked-screen delivery.`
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
      setTestingMode(null);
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
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void sendTestAlert(0)}
              disabled={busy || testing}
            >
              {testingMode === 'instant' ? 'Sending test…' : 'Send test alert'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void sendTestAlert(5000)}
              disabled={busy || testing}
            >
              {testingMode === 'closed' ? 'Sending in 5s…' : 'Test while closed (5s)'}
            </button>
          </>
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
      {!note && !serverIssue && enabled && diagnosticNote && (
        <p className={`push-note${diagnosticIsError ? ' push-note-error' : ''}`} role="status">
          {diagnosticNote}
        </p>
      )}
      {note && (
        <p className={`push-note${noteIsError ? ' push-note-error' : ''}`} role="status">
          {note}
        </p>
      )}
      {enabled && lastPushTiming && (
        <p className="push-note" role="status">
          {lastPushTiming}
        </p>
      )}
    </div>
  );
}
