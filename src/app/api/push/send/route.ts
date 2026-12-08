import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import webpush from 'web-push';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { isWithinQuietHours } from '@/lib/safety-filter';

export const runtime = 'nodejs';

type PushEventType =
  | 'new_message'
  | 'new_match'
  | 'new_like'
  | 'date_invite'
  | 'date_invite_response'
  | 'vibe_call'
  | 'message_reaction'
  | 'test_self';

type PushSubscriptionRow = {
  endpoint: string;
  p256dh: string;
  auth: string;
  actor_name?: string;
  recipient_has_gold?: boolean;
};

type DeliveryAttemptResult = {
  host: string;
  ok: boolean;
  statusCode: number | null;
  error?: string;
  pruned?: boolean;
};

function getBearerToken(request: NextRequest): string {
  const authorization = request.headers.get('authorization') ?? '';
  return authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
}

function getPushEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? '';
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? '';
  const rawSubject = process.env.VAPID_SUBJECT?.trim() ?? '';
  const subject =
    rawSubject && !rawSubject.includes(':') && rawSubject.includes('@')
      ? `mailto:${rawSubject}`
      : rawSubject;

  const missing: string[] = [];
  if (!url) missing.push('NEXT_PUBLIC_SUPABASE_URL');
  if (!anonKey) missing.push('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  if (!publicKey) missing.push('NEXT_PUBLIC_VAPID_PUBLIC_KEY');
  if (!privateKey) missing.push('VAPID_PRIVATE_KEY');
  if (!subject) missing.push('VAPID_SUBJECT');

  return {
    url,
    anonKey,
    serviceKey,
    publicKey,
    privateKey,
    subject,
    missing,
  };
}

function endpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).hostname;
  } catch {
    return 'unknown';
  }
}

function summarizeError(err: unknown): { statusCode: number | null; message: string } {
  if (err && typeof err === 'object') {
    const rec = err as { statusCode?: unknown; body?: unknown; message?: unknown; code?: unknown };
    const statusCode = typeof rec.statusCode === 'number' ? rec.statusCode : null;
    const rawBody = typeof rec.body === 'string' ? rec.body.trim() : '';
    const msg = typeof rec.message === 'string' ? rec.message.trim() : '';
    const code = typeof rec.code === 'string' ? rec.code.trim() : '';
    const combined = [msg, rawBody, code].filter(Boolean).join(' — ');
    return {
      statusCode,
      message: (combined || 'Push provider rejected notification.').slice(0, 220),
    };
  }
  return { statusCode: null, message: 'Unexpected push delivery error.' };
}

async function diagnoseEmptyMatchRecipients(
  adminClient: SupabaseClient | null,
  senderId: string,
  matchId: string
): Promise<string> {
  if (!adminClient) return 'no_recipient_subscription';
  try {
    const { data: matchRow } = await adminClient
      .from('matches')
      .select('user_one, user_two')
      .eq('id', matchId)
      .maybeSingle();
    if (!matchRow) return 'match_not_found';
    const recipientId =
      matchRow.user_one === senderId
        ? matchRow.user_two
        : matchRow.user_two === senderId
        ? matchRow.user_one
        : null;
    if (!recipientId) return 'recipient_not_found';
    return await diagnoseUserPushEligibility(adminClient, recipientId, matchId, senderId);
  } catch {
    return 'no_recipient_subscription';
  }
}

async function diagnoseUserPushEligibility(
  adminClient: SupabaseClient | null,
  recipientId: string,
  matchId?: string,
  senderId?: string
): Promise<string> {
  if (!adminClient) return 'no_recipient_subscription';
  try {
    const [{ data: settingsRow }, { count }] = await Promise.all([
      adminClient.from('member_settings').select('settings').eq('user_id', recipientId).maybeSingle(),
      adminClient
        .from('push_subscriptions')
        .select('endpoint', { count: 'exact', head: true })
        .eq('user_id', recipientId),
    ]);
    const settings = (settingsRow?.settings ?? {}) as {
      pushAlerts?: boolean;
      mutedMatchIds?: string[];
    };
    if (settings.pushAlerts === false) return 'recipient_push_disabled';
    if (
      Array.isArray(settings.mutedMatchIds) &&
      ((matchId && settings.mutedMatchIds.includes(matchId)) ||
        (senderId && settings.mutedMatchIds.includes(senderId)))
    ) {
      return 'recipient_muted';
    }
    if (!count || count === 0) return 'no_recipient_subscription';
    return 'filtered_by_rpc';
  } catch {
    return 'no_recipient_subscription';
  }
}

async function getSenderFirstName(
  client: SupabaseClient,
  userId: string
): Promise<string> {
  try {
    const { data } = await client
      .from('profiles')
      .select('display_name')
      .eq('id', userId)
      .maybeSingle();
    const first = String(data?.display_name ?? '')
      .trim()
      .split(/\s+/)[0];
    return first || 'Someone';
  } catch {
    return 'Someone';
  }
}

async function dispatchWebPushBatch(
  items: Array<{ sub: PushSubscriptionRow; payload: string }>,
  options: {
    eventType: PushEventType;
    adminClient: SupabaseClient | null;
    selfAuthClient?: SupabaseClient;
    selfUserId?: string;
    topic?: string;
  }
): Promise<{
  delivered: number;
  attempted: number;
  failed: number;
  pruned: number;
  results: DeliveryAttemptResult[];
}> {
  if (items.length === 0) {
    return { delivered: 0, attempted: 0, failed: 0, pruned: 0, results: [] };
  }

  const pushOptions: webpush.RequestOptions = {
    TTL: 86400,
    urgency: 'high',
    ...(options.topic ? { topic: options.topic.slice(0, 32) } : {}),
  };

  const results: DeliveryAttemptResult[] = await Promise.all(
    items.map(async ({ sub, payload }) => {
      const host = endpointHost(sub.endpoint);
      let isHttpsEndpoint = false;
      try {
        isHttpsEndpoint = new URL(sub.endpoint).protocol === 'https:';
      } catch {
        isHttpsEndpoint = false;
      }
      if (!isHttpsEndpoint) {
        return {
          host,
          ok: false,
          statusCode: 400,
          error: 'Invalid push subscription endpoint protocol.',
        };
      }
      try {
        const res = await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
          pushOptions
        );
        return {
          host,
          ok: true,
          statusCode: res?.statusCode ?? 201,
        };
      } catch (err) {
        const { statusCode, message } = summarizeError(err);
        let pruned = false;
        if (statusCode === 404 || statusCode === 410) {
          try {
            if (options.adminClient) {
              const { error: delError } = await options.adminClient
                .from('push_subscriptions')
                .delete()
                .eq('endpoint', sub.endpoint);
              pruned = !delError;
            } else if (options.selfAuthClient && options.selfUserId) {
              const { error: delError } = await options.selfAuthClient
                .from('push_subscriptions')
                .delete()
                .eq('user_id', options.selfUserId)
                .eq('endpoint', sub.endpoint);
              pruned = !delError;
            }
          } catch {
            pruned = false;
          }
        }
        console.error('[VELO Push] Delivery failed:', {
          eventType: options.eventType,
          host,
          statusCode,
          pruned,
          error: message,
        });
        return {
          host,
          ok: false,
          statusCode,
          error: message,
          pruned,
        };
      }
    })
  );

  const delivered = results.filter(r => r.ok).length;
  const failed = results.length - delivered;
  const pruned = results.filter(r => r.pruned).length;

  console.info('[VELO Push] Dispatch summary:', {
    eventType: options.eventType,
    attempted: results.length,
    delivered,
    failed,
    pruned,
  });

  return {
    delivered,
    attempted: results.length,
    failed,
    pruned,
    results,
  };
}

export async function GET(request: NextRequest) {
  const token = getBearerToken(request);
  if (!token) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const env = getPushEnv();
  if (!env.url || !env.anonKey) {
    return NextResponse.json(
      {
        configured: false,
        vapidValid: false,
        missing: env.missing,
        error: 'Supabase backend environment variables are missing.',
      },
      { status: 503 }
    );
  }

  const supabase = createClient(env.url, env.anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser(token);
  if (authError || !user) {
    return NextResponse.json({ error: 'Invalid session.' }, { status: 401 });
  }

  let vapidValid = false;
  let vapidError = '';
  if (env.missing.length === 0) {
    try {
      webpush.setVapidDetails(env.subject, env.publicKey, env.privateKey);
      vapidValid = true;
    } catch (err) {
      vapidError = summarizeError(err).message;
    }
  }

  const dbClient = env.serviceKey
    ? createClient(env.url, env.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    : supabase;

  const endpointHashParam = (request.nextUrl.searchParams.get('endpointHash') ?? '').trim().toLowerCase();
  const hasEndpointHash = /^[a-f0-9]{64}$/.test(endpointHashParam);

  const [{ data: subRows }, { data: settingsRow }] = await Promise.all([
    dbClient
      .from('push_subscriptions')
      .select('endpoint')
      .eq('user_id', user.id),
    dbClient.from('member_settings').select('settings').eq('user_id', user.id).maybeSingle(),
  ]);
  const endpoints = (subRows ?? []).map(r => String(r.endpoint ?? '')).filter(Boolean);
  const thisDeviceRegistered = hasEndpointHash
    ? endpoints.some(ep => createHash('sha256').update(ep).digest('hex') === endpointHashParam)
    : null;
  const settingsObj =
    settingsRow?.settings && typeof settingsRow.settings === 'object'
      ? (settingsRow.settings as { pushAlerts?: boolean })
      : {};
  const pushAlertsEnabled = settingsObj.pushAlerts !== false;

  return NextResponse.json({
    configured: env.missing.length === 0,
    vapidValid,
    hasServiceRole: Boolean(env.serviceKey),
    missing: env.missing,
    vapidPublicKeyPrefix: env.publicKey ? env.publicKey.slice(0, 12) : '',
    subscriptionCount: endpoints.length,
    thisDeviceRegistered,
    pushAlertsEnabled,
    ...(vapidError ? { error: vapidError } : {}),
  });
}

export async function POST(request: NextRequest) {
  const token = getBearerToken(request);
  if (!token) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const env = getPushEnv();
  if (env.missing.length > 0) {
    console.error('[VELO Push] Missing server configuration:', { missing: env.missing });
    return NextResponse.json(
      {
        error: `Push notifications are not configured (${env.missing.join(', ')}).`,
        missing: env.missing,
      },
      { status: 503 }
    );
  }

  const supabase = createClient(env.url, env.anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser(token);
  if (authError || !user) return NextResponse.json({ error: 'Invalid session.' }, { status: 401 });

  const limit = checkRateLimit(`push:${user.id}:${getClientIp(request.headers)}`, 60, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many push notification requests.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  const adminClient = env.serviceKey
    ? createClient(env.url, env.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    : null;

  let body: {
    type?: PushEventType;
    match_id?: string;
    message_id?: string;
    target_user_id?: string;
    invite_id?: string;
    call_id?: string;
    preview?: string;
    delay_ms?: number;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const eventType: PushEventType =
    body.type === 'new_match' ||
    body.type === 'new_like' ||
    body.type === 'new_message' ||
    body.type === 'date_invite' ||
    body.type === 'date_invite_response' ||
    body.type === 'vibe_call' ||
    body.type === 'message_reaction' ||
    body.type === 'test_self'
      ? body.type
      : 'new_message';

  try {
    webpush.setVapidDetails(env.subject, env.publicKey, env.privateKey);
  } catch (err) {
    const info = summarizeError(err);
    console.error('[VELO Push] Invalid VAPID configuration:', { error: info.message });
    return NextResponse.json(
      { error: `Invalid VAPID configuration: ${info.message}` },
      { status: 500 }
    );
  }

  if (eventType === 'test_self') {
    const reader = adminClient ?? supabase;
    const [{ data: ownRows, error: ownError }, { data: selfSettingsRow }] = await Promise.all([
      reader
        .from('push_subscriptions')
        .select('endpoint, p256dh, auth')
        .eq('user_id', user.id),
      reader.from('member_settings').select('settings').eq('user_id', user.id).maybeSingle(),
    ]);

    if (ownError) {
      console.error('[VELO Push] Test subscription lookup failed:', {
        userId: user.id,
        error: ownError.message,
      });
      return NextResponse.json({ error: 'Could not read your push subscriptions.' }, { status: 500 });
    }

    let pushAlertsEnabled = true;
    const currentSettings =
      selfSettingsRow?.settings && typeof selfSettingsRow.settings === 'object'
        ? (selfSettingsRow.settings as Record<string, unknown>)
        : {};
    if (currentSettings.pushAlerts === false) {
      const { error: repairErr } = await reader.from('member_settings').upsert(
        {
          user_id: user.id,
          settings: { ...currentSettings, pushAlerts: true },
        },
        { onConflict: 'user_id' }
      );
      if (repairErr) {
        pushAlertsEnabled = false;
      }
    }

    const rows = (ownRows ?? []) as PushSubscriptionRow[];
    if (rows.length === 0) {
      return NextResponse.json({
        ok: false,
        eventType,
        pushAlertsEnabled,
        delivered: 0,
        attempted: 0,
        failed: 0,
        pruned: 0,
        reason: 'no_self_subscription',
        results: [],
      });
    }

    const delayMs =
      typeof body.delay_ms === 'number' && Number.isFinite(body.delay_ms)
        ? Math.min(5000, Math.max(0, Math.round(body.delay_ms)))
        : 0;
    if (delayMs > 0) {
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }

    const payload = JSON.stringify({
      type: delayMs > 0 ? 'new_message' : 'test_self',
      title: delayMs > 0 ? 'VELO background alert' : 'VELO push alerts are active',
      body:
        delayMs > 0
          ? 'Closed-app background delivery succeeded — real messages and likes will wake this device.'
          : 'Background alerts are ready — new matches and messages will arrive even when VELO is closed.',
      url: '/profile?view=settings',
      tag: delayMs > 0 ? `velo-closed-test-${Date.now()}` : 'velo-test-alert',
      timestamp: Date.now(),
    });

    const summary = await dispatchWebPushBatch(
      rows.map(sub => ({ sub, payload })),
      {
        eventType,
        adminClient,
        selfAuthClient: supabase,
        selfUserId: user.id,
        ...(delayMs === 0 ? { topic: 'velo-test' } : {}),
      }
    );

    return NextResponse.json({
      ok: summary.delivered > 0,
      eventType,
      pushAlertsEnabled,
      ...summary,
    });
  }

  if (eventType === 'new_message') {
    if (!body.match_id || !body.message_id) {
      return NextResponse.json({ error: 'Missing message details.' }, { status: 400 });
    }
    let rows: PushSubscriptionRow[] = [];
    const { data: subscriptions, error: lookupError } = await supabase.rpc('get_match_push_subscriptions', {
      target_match_id: body.match_id,
      target_message_id: body.message_id,
    });
    if (!lookupError) {
      rows = (subscriptions ?? []) as PushSubscriptionRow[];
    } else if (adminClient) {
      const [{ data: msgRow }, { data: matchRow }] = await Promise.all([
        adminClient
          .from('messages')
          .select('id, match_id, sender_id')
          .eq('id', body.message_id)
          .eq('match_id', body.match_id)
          .eq('sender_id', user.id)
          .maybeSingle(),
        adminClient
          .from('matches')
          .select('user_one, user_two')
          .eq('id', body.match_id)
          .maybeSingle(),
      ]);
      const recipientId =
        msgRow && matchRow
          ? matchRow.user_one === user.id
            ? matchRow.user_two
            : matchRow.user_two === user.id
            ? matchRow.user_one
            : null
          : null;
      if (!recipientId) {
        return NextResponse.json({ error: 'Could not verify notification recipient.' }, { status: 403 });
      }
      const { data: blockRow } = await adminClient
        .from('user_blocks')
        .select('blocker_id')
        .or(
          `and(blocker_id.eq.${user.id},blocked_id.eq.${recipientId}),and(blocker_id.eq.${recipientId},blocked_id.eq.${user.id})`
        )
        .maybeSingle();
      if (!blockRow) {
        const elig = await diagnoseUserPushEligibility(adminClient, recipientId, body.match_id, user.id);
        if (elig === 'filtered_by_rpc') {
          const { data: subs } = await adminClient
            .from('push_subscriptions')
            .select('endpoint, p256dh, auth')
            .eq('user_id', recipientId);
          rows = (subs ?? []) as PushSubscriptionRow[];
        }
      }
    } else {
      console.warn('[VELO Push] Message lookup rejected:', {
        matchId: body.match_id,
        messageId: body.message_id,
        error: lookupError.message,
      });
      return NextResponse.json({ error: 'Could not verify notification recipient.' }, { status: 403 });
    }

    if (rows.length === 0) {
      const reason = await diagnoseEmptyMatchRecipients(adminClient, user.id, body.match_id);
      console.info('[VELO Push] No active subscriptions for message:', {
        matchId: body.match_id,
        reason,
      });
      return NextResponse.json({
        ok: false,
        eventType,
        delivered: 0,
        attempted: 0,
        failed: 0,
        pruned: 0,
        reason,
        results: [],
      });
    }

    const senderFirstName = await getSenderFirstName(adminClient ?? supabase, user.id);
    const rawPreview = (body.preview ?? '').trim();
    const safePreview = rawPreview.startsWith('[img:')
      ? 'Sent a photo'
      : rawPreview.startsWith('[audio:')
      ? 'Sent a voice note'
      : rawPreview.startsWith('[gif:')
      ? 'Sent a GIF'
      : rawPreview || 'Sent you a message.';

    const payload = JSON.stringify({
      type: 'new_message',
      matchId: body.match_id,
      messageId: body.message_id,
      title: `${senderFirstName} on VELO`,
      body: safePreview.slice(0, 120),
      url: `/messages/${body.match_id}`,
      tag: `velo-msg-${body.match_id}`,
      timestamp: Date.now(),
    });

    const summary = await dispatchWebPushBatch(
      rows.map(sub => ({ sub, payload })),
      { eventType, adminClient }
    );
    return NextResponse.json({ ok: summary.delivered > 0, eventType, ...summary });
  }

  if (eventType === 'date_invite') {
    if (!body.match_id || !body.invite_id) {
      return NextResponse.json({ error: 'Missing date invite details.' }, { status: 400 });
    }

    let rows: PushSubscriptionRow[] = [];
    const { data: rpcRows, error: rpcErr } = await supabase.rpc('get_date_invite_push_subscriptions', {
      target_match_id: body.match_id,
      target_invite_id: body.invite_id,
    });

    if (!rpcErr) {
      rows = (rpcRows ?? []) as PushSubscriptionRow[];
    } else if (adminClient) {
      // Fallback if migration hasn't been pushed yet: verify caller owns invite inside match
      const { data: inviteRow } = await adminClient
        .from('date_invites')
        .select('id, match_id, sender_id, place')
        .eq('id', body.invite_id)
        .eq('match_id', body.match_id)
        .eq('sender_id', user.id)
        .maybeSingle();
      if (!inviteRow) {
        return NextResponse.json({ error: 'Could not verify date invite recipient.' }, { status: 403 });
      }
      const { data: matchRow } = await adminClient
        .from('matches')
        .select('user_one, user_two')
        .eq('id', body.match_id)
        .maybeSingle();
      const recipientId =
        matchRow?.user_one === user.id
          ? matchRow.user_two
          : matchRow?.user_two === user.id
          ? matchRow.user_one
          : null;
      if (recipientId) {
        const { data: blockRow } = await adminClient
          .from('user_blocks')
          .select('blocker_id')
          .or(
            `and(blocker_id.eq.${user.id},blocked_id.eq.${recipientId}),and(blocker_id.eq.${recipientId},blocked_id.eq.${user.id})`
          )
          .maybeSingle();
        if (!blockRow) {
          const elig = await diagnoseUserPushEligibility(adminClient, recipientId, body.match_id, user.id);
          if (elig === 'filtered_by_rpc') {
            const { data: subs } = await adminClient
              .from('push_subscriptions')
              .select('endpoint, p256dh, auth')
              .eq('user_id', recipientId);
            const actorName = await getSenderFirstName(adminClient, user.id);
            rows = ((subs ?? []) as PushSubscriptionRow[]).map(s => ({ ...s, actor_name: actorName }));
          }
        }
      }
    } else {
      return NextResponse.json({ error: 'Could not verify date invite recipient.' }, { status: 403 });
    }

    if (rows.length === 0) {
      const reason = await diagnoseEmptyMatchRecipients(adminClient, user.id, body.match_id);
      return NextResponse.json({
        ok: false,
        eventType,
        delivered: 0,
        attempted: 0,
        failed: 0,
        pruned: 0,
        reason,
        results: [],
      });
    }

    const actor = rows[0]?.actor_name || 'Your match';
    const previewPlace = (body.preview ?? '').trim().slice(0, 80);
    const payload = JSON.stringify({
      type: 'date_invite',
      matchId: body.match_id,
      title: `Date invite from ${actor}`,
      body: previewPlace ? `${actor} suggested meeting at ${previewPlace}.` : `${actor} sent you a date invite on VELO.`,
      url: `/messages/${body.match_id}`,
      tag: `velo-date-${body.match_id}`,
      timestamp: Date.now(),
    });

    const summary = await dispatchWebPushBatch(
      rows.map(sub => ({ sub, payload })),
      { eventType, adminClient }
    );
    return NextResponse.json({ ok: summary.delivered > 0, eventType, ...summary });
  }

  if (eventType === 'date_invite_response') {
    if (!body.match_id || !body.invite_id) {
      return NextResponse.json({ error: 'Missing date invite response details.' }, { status: 400 });
    }
    if (!adminClient) {
      // Without service role, verify via caller RLS client
      const { data: inviteRow } = await supabase
        .from('date_invites')
        .select('id, match_id, sender_id, place, status')
        .eq('id', body.invite_id)
        .eq('match_id', body.match_id)
        .maybeSingle();
      if (!inviteRow || inviteRow.sender_id === user.id || !['accepted', 'declined'].includes(String(inviteRow.status))) {
        return NextResponse.json({ error: 'Could not verify date invite response.' }, { status: 403 });
      }
      return NextResponse.json({
        ok: false,
        eventType,
        delivered: 0,
        attempted: 0,
        failed: 0,
        pruned: 0,
        reason: 'service_role_required',
        results: [],
      });
    }

    const [{ data: inviteRow }, { data: matchRow }] = await Promise.all([
      adminClient
        .from('date_invites')
        .select('id, match_id, sender_id, place, activity, status')
        .eq('id', body.invite_id)
        .eq('match_id', body.match_id)
        .maybeSingle(),
      adminClient.from('matches').select('user_one, user_two').eq('id', body.match_id).maybeSingle(),
    ]);

    const isMatchMember = Boolean(matchRow && (matchRow.user_one === user.id || matchRow.user_two === user.id));
    if (
      !inviteRow ||
      !isMatchMember ||
      inviteRow.sender_id === user.id ||
      !['accepted', 'declined'].includes(String(inviteRow.status))
    ) {
      return NextResponse.json({ error: 'Could not verify date invite response.' }, { status: 403 });
    }

    const recipientId = inviteRow.sender_id as string;
    const { data: blockRow } = await adminClient
      .from('user_blocks')
      .select('blocker_id')
      .or(
        `and(blocker_id.eq.${user.id},blocked_id.eq.${recipientId}),and(blocker_id.eq.${recipientId},blocked_id.eq.${user.id})`
      )
      .maybeSingle();
    if (blockRow) {
      return NextResponse.json({
        ok: false,
        eventType,
        delivered: 0,
        attempted: 0,
        failed: 0,
        pruned: 0,
        reason: 'blocked',
        results: [],
      });
    }

    const elig = await diagnoseUserPushEligibility(adminClient, recipientId, body.match_id, user.id);
    if (elig !== 'filtered_by_rpc') {
      return NextResponse.json({
        ok: false,
        eventType,
        delivered: 0,
        attempted: 0,
        failed: 0,
        pruned: 0,
        reason: elig,
        results: [],
      });
    }

    const [{ data: subs }, actorName] = await Promise.all([
      adminClient.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', recipientId),
      getSenderFirstName(adminClient, user.id),
    ]);
    const rows = (subs ?? []) as PushSubscriptionRow[];
    if (rows.length === 0) {
      return NextResponse.json({
        ok: false,
        eventType,
        delivered: 0,
        attempted: 0,
        failed: 0,
        pruned: 0,
        reason: 'no_recipient_subscription',
        results: [],
      });
    }

    const statusWord = inviteRow.status === 'accepted' ? 'accepted' : 'declined';
    const placeLabel = String(inviteRow.place ?? '').trim().slice(0, 80);
    const payload = JSON.stringify({
      type: 'date_invite_response',
      matchId: body.match_id,
      title: `${actorName} ${statusWord} your date invite`,
      body: placeLabel
        ? `${inviteRow.activity} at ${placeLabel}`
        : `Open your chat with ${actorName} on VELO.`,
      url: `/messages/${body.match_id}`,
      tag: `velo-date-resp-${body.match_id}`,
      timestamp: Date.now(),
    });

    const summary = await dispatchWebPushBatch(
      rows.map(sub => ({ sub, payload })),
      { eventType, adminClient }
    );
    return NextResponse.json({ ok: summary.delivered > 0, eventType, ...summary });
  }

  if (eventType === 'vibe_call') {
    if (!body.match_id || !body.call_id) {
      return NextResponse.json({ error: 'Missing Vibe Check call details.' }, { status: 400 });
    }

    let rows: PushSubscriptionRow[] = [];
    let rpcErr: unknown = null;
    const primaryCallRpc = await supabase.rpc('get_match_call_push_subscriptions', {
      target_match_id: body.match_id,
      target_call_id: body.call_id,
    });
    if (!primaryCallRpc.error) {
      rows = (primaryCallRpc.data ?? []) as PushSubscriptionRow[];
    } else {
      const legacyCallRpc = await supabase.rpc('get_call_push_subscriptions', {
        target_match_id: body.match_id,
        target_call_id: body.call_id,
      });
      if (!legacyCallRpc.error) {
        rows = (legacyCallRpc.data ?? []) as PushSubscriptionRow[];
      } else {
        rpcErr = legacyCallRpc.error;
      }
    }

    if (!rpcErr) {
      // Handled via RPC
    } else if (adminClient) {
      const { data: callRow } = await adminClient
        .from('call_sessions')
        .select('id, match_id, caller_id')
        .eq('id', body.call_id)
        .eq('match_id', body.match_id)
        .eq('caller_id', user.id)
        .maybeSingle();
      if (!callRow) {
        return NextResponse.json({ error: 'Could not verify Vibe Check call recipient.' }, { status: 403 });
      }
      const { data: matchRow } = await adminClient
        .from('matches')
        .select('user_one, user_two')
        .eq('id', body.match_id)
        .maybeSingle();
      const recipientId =
        matchRow?.user_one === user.id
          ? matchRow.user_two
          : matchRow?.user_two === user.id
          ? matchRow.user_one
          : null;
      if (recipientId) {
        const { data: blockRow } = await adminClient
          .from('user_blocks')
          .select('blocker_id')
          .or(
            `and(blocker_id.eq.${user.id},blocked_id.eq.${recipientId}),and(blocker_id.eq.${recipientId},blocked_id.eq.${user.id})`
          )
          .maybeSingle();
        if (!blockRow) {
          const elig = await diagnoseUserPushEligibility(adminClient, recipientId, body.match_id, user.id);
          if (elig === 'filtered_by_rpc') {
            const { data: subs } = await adminClient
              .from('push_subscriptions')
              .select('endpoint, p256dh, auth')
              .eq('user_id', recipientId);
            const actorName = await getSenderFirstName(adminClient, user.id);
            rows = ((subs ?? []) as PushSubscriptionRow[]).map(s => ({ ...s, actor_name: actorName }));
          }
        }
      }
    } else {
      return NextResponse.json({ error: 'Could not verify Vibe Check call recipient.' }, { status: 403 });
    }

    if (rows.length === 0) {
      const reason = await diagnoseEmptyMatchRecipients(adminClient, user.id, body.match_id);
      return NextResponse.json({
        ok: false,
        eventType,
        delivered: 0,
        attempted: 0,
        failed: 0,
        pruned: 0,
        reason,
        results: [],
      });
    }

    const actor = rows[0]?.actor_name || 'Your match';
    const modeLabel = body.preview === 'video' ? 'video' : 'audio';
    const payload = JSON.stringify({
      type: 'vibe_call',
      matchId: body.match_id,
      title: `Incoming Vibe Check from ${actor}`,
      body: `Tap to answer ${actor}'s 5-minute ${modeLabel} Vibe Check on VELO.`,
      url: `/messages/${body.match_id}`,
      tag: `velo-call-${body.match_id}`,
      timestamp: Date.now(),
    });

    const summary = await dispatchWebPushBatch(
      rows.map(sub => ({ sub, payload })),
      { eventType, adminClient }
    );
    return NextResponse.json({ ok: summary.delivered > 0, eventType, ...summary });
  }

  if (eventType === 'message_reaction') {
    if (!body.message_id) {
      return NextResponse.json({ error: 'Missing message reaction details.' }, { status: 400 });
    }
    let rows: PushSubscriptionRow[] = [];
    const { data: subscriptions, error: lookupError } = await supabase.rpc(
      'get_message_reaction_push_subscriptions',
      { target_message_id: body.message_id }
    );
    if (!lookupError) {
      rows = (subscriptions ?? []) as PushSubscriptionRow[];
    } else if (adminClient) {
      const [{ data: msgRow }, { data: reactionRow }] = await Promise.all([
        adminClient
          .from('messages')
          .select('id, match_id, sender_id')
          .eq('id', body.message_id)
          .maybeSingle(),
        adminClient
          .from('message_reactions')
          .select('message_id')
          .eq('message_id', body.message_id)
          .eq('user_id', user.id)
          .eq('reaction', 'heart')
          .maybeSingle(),
      ]);
      const { data: matchRow } = msgRow
        ? await adminClient.from('matches').select('user_one, user_two').eq('id', msgRow.match_id).maybeSingle()
        : { data: null };
      const inMatch = Boolean(matchRow && (matchRow.user_one === user.id || matchRow.user_two === user.id));
      if (!msgRow || !reactionRow || !inMatch || msgRow.sender_id === user.id) {
        return NextResponse.json({ error: 'Could not verify reaction notification recipient.' }, { status: 403 });
      }
      const recipientId = msgRow.sender_id as string;
      const { data: blockRow } = await adminClient
        .from('user_blocks')
        .select('blocker_id')
        .or(
          `and(blocker_id.eq.${user.id},blocked_id.eq.${recipientId}),and(blocker_id.eq.${recipientId},blocked_id.eq.${user.id})`
        )
        .maybeSingle();
      if (!blockRow) {
        const elig = await diagnoseUserPushEligibility(adminClient, recipientId, msgRow.match_id, user.id);
        if (elig === 'filtered_by_rpc') {
          const [{ data: subs }, actorName] = await Promise.all([
            adminClient.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', recipientId),
            getSenderFirstName(adminClient, user.id),
          ]);
          rows = ((subs ?? []) as PushSubscriptionRow[]).map(s => ({ ...s, actor_name: actorName }));
        }
      }
    } else {
      console.warn('[VELO Push] Reaction lookup rejected:', {
        messageId: body.message_id,
        error: lookupError.message,
      });
      return NextResponse.json({ error: 'Could not verify reaction notification recipient.' }, { status: 403 });
    }

    if (rows.length === 0) {
      return NextResponse.json({
        ok: false,
        eventType,
        delivered: 0,
        attempted: 0,
        failed: 0,
        pruned: 0,
        reason: 'no_recipient_subscription',
        results: [],
      });
    }

    const actor = String(rows[0]?.actor_name || 'Someone').trim().split(/\s+/)[0] || 'Someone';
    const payload = JSON.stringify({
      type: 'message_reaction',
      messageId: body.message_id,
      title: `${actor} liked your message`,
      body: 'Open your chat on VELO to reply.',
      url: '/matches',
      tag: `velo-react-${body.message_id}`,
      timestamp: Date.now(),
    });

    const summary = await dispatchWebPushBatch(
      rows.map(sub => ({ sub, payload })),
      { eventType, adminClient }
    );
    return NextResponse.json({ ok: summary.delivered > 0, eventType, ...summary });
  }

  if (eventType === 'new_match') {
    if (!body.match_id) {
      return NextResponse.json({ error: 'Missing match details.' }, { status: 400 });
    }
    let rows: PushSubscriptionRow[] = [];
    const { data: subscriptions, error: lookupError } = await supabase.rpc('get_match_event_push_subscriptions', {
      target_match_id: body.match_id,
    });
    if (!lookupError) {
      rows = (subscriptions ?? []) as PushSubscriptionRow[];
    } else if (adminClient) {
      const { data: matchRow } = await adminClient
        .from('matches')
        .select('user_one, user_two')
        .eq('id', body.match_id)
        .maybeSingle();
      const recipientId =
        matchRow?.user_one === user.id
          ? matchRow.user_two
          : matchRow?.user_two === user.id
          ? matchRow.user_one
          : null;
      if (!recipientId) {
        return NextResponse.json({ error: 'Could not verify match notification recipient.' }, { status: 403 });
      }
      const { data: blockRow } = await adminClient
        .from('user_blocks')
        .select('blocker_id')
        .or(
          `and(blocker_id.eq.${user.id},blocked_id.eq.${recipientId}),and(blocker_id.eq.${recipientId},blocked_id.eq.${user.id})`
        )
        .maybeSingle();
      if (!blockRow) {
        const elig = await diagnoseUserPushEligibility(adminClient, recipientId, body.match_id, user.id);
        if (elig === 'filtered_by_rpc') {
          const [{ data: subs }, actorName] = await Promise.all([
            adminClient.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', recipientId),
            getSenderFirstName(adminClient, user.id),
          ]);
          rows = ((subs ?? []) as PushSubscriptionRow[]).map(s => ({ ...s, actor_name: actorName }));
        }
      }
    } else {
      console.warn('[VELO Push] Match lookup rejected:', {
        matchId: body.match_id,
        error: lookupError.message,
      });
      return NextResponse.json({ error: 'Could not verify match notification recipient.' }, { status: 403 });
    }

    if (rows.length === 0) {
      const reason = await diagnoseEmptyMatchRecipients(adminClient, user.id, body.match_id);
      return NextResponse.json({
        ok: false,
        eventType,
        delivered: 0,
        attempted: 0,
        failed: 0,
        pruned: 0,
        reason,
        results: [],
      });
    }

    const actor = rows[0]?.actor_name || 'Someone';
    const payload = JSON.stringify({
      type: 'new_match',
      matchId: body.match_id,
      title: "It's a match on VELO!",
      body: `${actor} liked you back — say hello.`,
      url: `/messages/${body.match_id}`,
      tag: `velo-match-${body.match_id}`,
      timestamp: Date.now(),
    });

    const summary = await dispatchWebPushBatch(
      rows.map(sub => ({ sub, payload })),
      { eventType, adminClient }
    );
    return NextResponse.json({ ok: summary.delivered > 0, eventType, ...summary });
  }

  // new_like
  if (!body.target_user_id) {
    return NextResponse.json({ error: 'Missing recipient details.' }, { status: 400 });
  }
  let rows: PushSubscriptionRow[] = [];
  const { data: subscriptions, error: lookupError } = await supabase.rpc('get_like_event_push_subscriptions', {
    target_user_id: body.target_user_id,
  });
  if (!lookupError) {
    rows = (subscriptions ?? []) as PushSubscriptionRow[];
  } else if (adminClient) {
    const { data: likeRow } = await adminClient
      .from('likes')
      .select('from_user')
      .eq('from_user', user.id)
      .eq('to_user', body.target_user_id)
      .maybeSingle();
    if (!likeRow || body.target_user_id === user.id) {
      return NextResponse.json({ error: 'Could not verify like notification recipient.' }, { status: 403 });
    }
    const { data: blockRow } = await adminClient
      .from('user_blocks')
      .select('blocker_id')
      .or(
        `and(blocker_id.eq.${user.id},blocked_id.eq.${body.target_user_id}),and(blocker_id.eq.${body.target_user_id},blocked_id.eq.${user.id})`
      )
      .maybeSingle();
    if (!blockRow) {
      const elig = await diagnoseUserPushEligibility(adminClient, body.target_user_id, undefined, user.id);
      if (elig === 'filtered_by_rpc') {
        const [{ data: subs }, actorName] = await Promise.all([
          adminClient.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', body.target_user_id),
          getSenderFirstName(adminClient, user.id),
        ]);
        rows = ((subs ?? []) as PushSubscriptionRow[]).map(s => ({
          ...s,
          recipient_has_gold: false,
          actor_name: actorName,
        }));
      }
    }
  } else {
    console.warn('[VELO Push] Like lookup rejected:', {
      targetUserId: body.target_user_id,
      error: lookupError.message,
    });
    return NextResponse.json({ error: 'Could not verify like notification recipient.' }, { status: 403 });
  }

  if (rows.length === 0) {
    const reason = await diagnoseUserPushEligibility(adminClient, body.target_user_id, undefined, user.id);
    return NextResponse.json({
      ok: false,
      eventType,
      delivered: 0,
      attempted: 0,
      failed: 0,
      pruned: 0,
      reason,
      results: [],
    });
  }

  // High-signal notification hygiene: respect recipient quiet hours & coalesce rapid like bursts
  if (adminClient) {
    try {
      const { data: prefRow } = await adminClient
        .from('member_settings')
        .select('settings')
        .eq('user_id', body.target_user_id)
        .maybeSingle();
      const s = (prefRow?.settings ?? {}) as {
        quietHoursEnabled?: boolean;
        quietHoursStart?: number;
        quietHoursEnd?: number;
      };
      if (
        s.quietHoursEnabled === true &&
        isWithinQuietHours(
          typeof s.quietHoursStart === 'number' ? s.quietHoursStart : 22,
          typeof s.quietHoursEnd === 'number' ? s.quietHoursEnd : 7
        )
      ) {
        return NextResponse.json({
          ok: true,
          eventType,
          delivered: 0,
          attempted: 0,
          failed: 0,
          pruned: 0,
          reason: 'deferred_quiet_hours',
          results: [],
        });
      }
    } catch {
      // Fail open on settings lookup error
    }
  }

  // Batch repeated like alerts per recipient (max 1 alert every 20 minutes) so users don't mute VELO
  const likeDigestLimit = checkRateLimit(`push-like-digest:${body.target_user_id}`, 1, 20 * 60_000);
  if (!likeDigestLimit.allowed) {
    return NextResponse.json({
      ok: true,
      eventType,
      delivered: 0,
      attempted: 0,
      failed: 0,
      pruned: 0,
      reason: 'batched_like_digest',
      results: [],
    });
  }

  const summary = await dispatchWebPushBatch(
    rows.map(sub => {
      const hasGold = Boolean(sub.recipient_has_gold);
      const actor = sub.actor_name || 'Someone';
      const payload = JSON.stringify(
        hasGold
          ? {
              type: 'new_like',
              title: 'Someone new likes you',
              body: `${actor} liked your profile on VELO.`,
              url: '/notifications',
              tag: 'velo-like-digest',
              timestamp: Date.now(),
            }
          : {
              type: 'new_like',
              title: 'New admirers waiting on VELO',
              body: 'Open Likes to view or claim your weekly free reveal.',
              url: '/notifications',
              tag: 'velo-like-digest',
              timestamp: Date.now(),
            }
      );
      return { sub, payload };
    }),
    { eventType, adminClient }
  );

  return NextResponse.json({ ok: summary.delivered > 0, eventType, ...summary });
}
