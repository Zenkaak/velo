'use client';

import { createClient } from '@/lib/supabase/client';

export const PUSH_OPT_OUT_KEY = 'velo_push_opt_out_v1';

export type PushTriggerPayload =
  | { type: 'new_message'; match_id: string; message_id: string; preview?: string }
  | { type: 'new_match'; match_id: string }
  | { type: 'new_like'; target_user_id: string }
  | { type: 'date_invite'; match_id: string; invite_id: string; preview?: string }
  | { type: 'date_invite_response'; match_id: string; invite_id: string }
  | { type: 'vibe_call'; match_id: string; call_id: string; preview?: 'audio' | 'video' }
  | { type: 'message_reaction'; message_id: string }
  | { type: 'test_self'; delay_ms?: number };

export type PushAttemptResult = {
  host: string;
  ok: boolean;
  statusCode: number | null;
  error?: string;
  pruned?: boolean;
};

export type PushDispatchSummary = {
  ok: boolean;
  eventType?: string;
  pushAlertsEnabled?: boolean;
  delivered: number;
  attempted: number;
  failed: number;
  pruned: number;
  reason?: string;
  error?: string;
  results?: PushAttemptResult[];
};

export type PushServerStatus = {
  ok?: boolean;
  configured?: boolean;
  vapidValid?: boolean;
  hasServiceRole?: boolean;
  missing?: string[];
  vapidPublicKeyPrefix?: string;
  subscriptionCount?: number;
  thisDeviceRegistered?: boolean | null;
  pushAlertsEnabled?: boolean;
  error?: string;
};

export function getVapidPublicKey(): string {
  return (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '').trim();
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const clean = base64String.trim();
  const padding = '='.repeat((4 - (clean.length % 4)) % 4);
  const base64 = (clean + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function subscriptionMatchesVapidKey(
  sub: PushSubscription | null | undefined,
  vapidPublicKey: string
): boolean {
  if (!sub || !vapidPublicKey) return false;
  const existingKey = sub.options?.applicationServerKey;
  if (!existingKey) return false;
  try {
    const expected = urlBase64ToUint8Array(vapidPublicKey);
    const actual = new Uint8Array(existingKey);
    if (actual.length !== expected.length) return false;
    for (let i = 0; i < actual.length; i += 1) {
      if (actual[i] !== expected[i]) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function ensureServiceWorkerReady(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register('/sw.js', {
    scope: '/',
    updateViaCache: 'none',
  });
  return navigator.serviceWorker.ready;
}

export async function persistPushSubscription(
  subscription: PushSubscription | PushSubscriptionJSON,
  accessToken?: string | null
): Promise<void> {
  const json =
    typeof (subscription as PushSubscription).toJSON === 'function'
      ? (subscription as PushSubscription).toJSON()
      : (subscription as PushSubscriptionJSON);

  const endpoint = String(json.endpoint ?? '').trim();
  const p256dh = String(json.keys?.p256dh ?? '').trim();
  const auth = String(json.keys?.auth ?? '').trim();
  if (!endpoint || !p256dh || !auth) {
    throw new Error('Could not read browser push subscription keys.');
  }

  const supabase = createClient();
  let token = accessToken?.trim() ?? '';
  if (!token) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    token = session?.access_token ?? '';
  }
  if (!token) {
    throw new Error('Sign in to register push alerts for this device.');
  }

  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    keepalive: true,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ endpoint, p256dh, auth }),
  });

  if (res.ok) return;

  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  // Secondary direct RPC fallback if route returned non-auth error
  if (res.status >= 500) {
    const { error: rpcError } = await supabase.rpc('upsert_push_subscription', {
      p_endpoint: endpoint,
      p_p256dh: p256dh,
      p_auth: auth,
    });
    if (!rpcError) return;
  }

  throw new Error(data?.error || `Could not save device subscription (${res.status}).`);
}

export async function removePushSubscription(
  endpoint: string,
  accessToken?: string | null
): Promise<void> {
  const cleanEndpoint = endpoint.trim();
  if (!cleanEndpoint) return;

  const supabase = createClient();
  let token = accessToken?.trim() ?? '';
  if (!token) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    token = session?.access_token ?? '';
  }
  if (!token) return;

  const res = await fetch('/api/push/subscribe', {
    method: 'DELETE',
    keepalive: true,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ endpoint: cleanEndpoint }),
  });

  if (!res.ok) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      await supabase
        .from('push_subscriptions')
        .delete()
        .eq('user_id', user.id)
        .eq('endpoint', cleanEndpoint);
    }
  }
}

let subscribeInFlight: Promise<{ subscription: PushSubscription; rotated: boolean }> | null = null;

export async function subscribeAndSyncDevicePush(accessToken?: string | null): Promise<{
  subscription: PushSubscription;
  rotated: boolean;
}> {
  if (subscribeInFlight) return subscribeInFlight;

  subscribeInFlight = (async () => {
    const vapidKey = getVapidPublicKey();
    if (!vapidKey) {
      throw new Error('NEXT_PUBLIC_VAPID_PUBLIC_KEY is not configured.');
    }

    const registration = await ensureServiceWorkerReady();
    let subscription = await registration.pushManager.getSubscription();
    let rotated = false;

    if (subscription && !subscriptionMatchesVapidKey(subscription, vapidKey)) {
      const staleEndpoint = subscription.endpoint;
      await subscription.unsubscribe().catch(() => undefined);
      await removePushSubscription(staleEndpoint, accessToken).catch(() => undefined);
      subscription = null;
      rotated = true;
    }

    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
    }

    await persistPushSubscription(subscription, accessToken);
    try {
      window.localStorage.removeItem(PUSH_OPT_OUT_KEY);
    } catch {
      // Ignore storage errors
    }

    return { subscription, rotated };
  })();

  try {
    return await subscribeInFlight;
  } finally {
    subscribeInFlight = null;
  }
}

let syncInFlight: Promise<boolean> | null = null;

export async function syncExistingPushSubscription(accessTokenHint?: string | null): Promise<boolean> {
  const vapidKey = getVapidPublicKey();
  if (!isPushSupported() || !vapidKey) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    if (window.localStorage.getItem(PUSH_OPT_OUT_KEY) === '1') return false;
  } catch {
    // Ignore storage errors
  }

  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token ?? accessTokenHint ?? '';
      if (!session?.user || !token) return false;

      await subscribeAndSyncDevicePush(token);
      return true;
    } catch (err) {
      console.warn('[VELO Push] Background subscription sync skipped:', err);
      return false;
    } finally {
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}

async function sha256Hex(input: string): Promise<string> {
  if (!input || typeof crypto === 'undefined' || !crypto.subtle) return '';
  try {
    const bytes = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return '';
  }
}

export async function fetchPushServerStatus(
  accessTokenHint?: string | null,
  endpoint?: string | null
): Promise<PushServerStatus | null> {
  try {
    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const token = session?.access_token ?? accessTokenHint ?? '';
    if (!token) return null;

    const endpointHash = endpoint ? await sha256Hex(endpoint) : '';
    const query = endpointHash ? `?endpointHash=${encodeURIComponent(endpointHash)}` : '';

    const res = await fetch(`/api/push/send${query}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => null)) as PushServerStatus | null;
    return data;
  } catch {
    return null;
  }
}

export async function triggerPushNotification(
  payload: PushTriggerPayload,
  accessTokenHint?: string | null
): Promise<PushDispatchSummary | null> {
  try {
    const supabase = createClient();
    let token = accessTokenHint?.trim() ?? '';
    if (!token) {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      token = session?.access_token ?? '';
    }
    if (!token) {
      console.warn('[VELO Push] Skipped push trigger because user session is missing:', {
        type: payload.type,
      });
      return null;
    }

    const sendOnce = async (bearer: string) =>
      fetch('/api/push/send', {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bearer}`,
        },
        body: JSON.stringify(payload),
      });

    let res = await sendOnce(token);
    if (res.status === 401) {
      const { data: sessionRes } = await supabase.auth.getSession();
      let freshToken = sessionRes.session?.access_token ?? '';
      if (!freshToken || freshToken === token) {
        const { data: refreshed } = await supabase.auth.refreshSession();
        freshToken = refreshed.session?.access_token ?? '';
      }
      if (freshToken && freshToken !== token) {
        token = freshToken;
        res = await sendOnce(token);
      }
    }

    const data = (await res.json().catch(() => null)) as PushDispatchSummary | null;
    if (!res.ok) {
      console.error('[VELO Push] Server push request failed:', {
        type: payload.type,
        status: res.status,
        error: data?.error ?? 'Unknown error',
      });
      return (
        data ?? {
          ok: false,
          delivered: 0,
          attempted: 0,
          failed: 0,
          pruned: 0,
          error: `HTTP ${res.status}`,
        }
      );
    }

    if (data && data.failed > 0) {
      console.warn('[VELO Push] Push provider rejected one or more devices:', {
        type: payload.type,
        delivered: data.delivered,
        failed: data.failed,
        pruned: data.pruned,
        results: data.results,
      });
    } else if (data && data.attempted === 0) {
      console.info('[VELO Push] No push sent:', {
        type: payload.type,
        reason: data.reason ?? 'no_recipient_subscription',
      });
    }

    return data;
  } catch (err) {
    console.error('[VELO Push] Network error dispatching push:', {
      type: payload.type,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}
