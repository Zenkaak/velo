import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import webpush from 'web-push';

export const runtime = 'nodejs';

type PushEventType = 'new_message' | 'new_match' | 'new_like' | 'message_liked' | 'incoming_call' | 'missed_call';

const notificationTitle = 'velo notifications';
const notificationBody = () => 'You have a new notification.';

// Ask push services to retain notifications for up to 28 days while a device is
// offline, and deliver them with high urgency as soon as its connection returns.
const PUSH_DELIVERY_OPTIONS = { TTL: 60 * 60 * 24 * 28, urgency: 'high' as const };


function summarizePushResults(results: PromiseSettledResult<unknown>[]) {
  const failures = results.flatMap(result => {
    if (result.status !== 'rejected') return [];
    const reason = result.reason as { statusCode?: number; message?: string; body?: string };
    return [{ statusCode: reason?.statusCode ?? null, message: reason?.message ?? 'Push provider rejected delivery.' }];
  });
  if (failures.length) {
    console.error('[VELO_PUSH_DELIVERY_FAILURE]', JSON.stringify({
      failed: failures.length,
      statusCodes: failures.map(item => item.statusCode),
      messages: failures.map(item => item.message),
    }));
  }
  return {
    delivered: results.length - failures.length,
    attempted: results.length,
    failed: failures.length,
    errors: failures.map(({ statusCode }) => ({ statusCode })),
  };
}

type PushSubscriptionRow = {
  endpoint: string;
  p256dh: string;
  auth: string;
  actor_name?: string;
  recipient_has_gold?: boolean;
};

export async function POST(request: NextRequest) {
  const authorization = request.headers.get('authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!url || !key || !publicKey || !privateKey || !subject) {
    return NextResponse.json({ error: 'Push notifications are not configured.' }, { status: 503 });
  }

  const supabase = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) return NextResponse.json({ error: 'Invalid session.' }, { status: 401 });

  let body: {
    type?: PushEventType;
    match_id?: string;
    message_id?: string;
    target_user_id?: string;
    preview?: string;
    call_id?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const eventType: PushEventType =
    body.type === 'new_match' || body.type === 'new_like' || body.type === 'message_liked' || body.type === 'new_message' || body.type === 'incoming_call' || body.type === 'missed_call'
      ? body.type
      : 'new_message';

  webpush.setVapidDetails(subject, publicKey, privateKey);

  if (eventType === 'new_message') {
    if (!body.match_id || !body.message_id) {
      return NextResponse.json({ error: 'Missing message details.' }, { status: 400 });
    }
    const { data: subscriptions, error: lookupError } = await supabase.rpc('get_match_push_subscriptions', {
      target_match_id: body.match_id,
      target_message_id: body.message_id,
    });
    if (lookupError) {
      return NextResponse.json({ error: 'Could not verify notification recipient.' }, { status: 403 });
    }

    const payload = JSON.stringify({
      title: notificationTitle,
      body: notificationBody(),
      url: `/messages/${body.match_id}`,
      tag: `velo-message-${body.message_id}`,
    });
    const rows = (subscriptions ?? []) as PushSubscriptionRow[];
    const results = await Promise.allSettled(
      rows.map(sub =>
        webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, PUSH_DELIVERY_OPTIONS)
      )
    );
    return NextResponse.json(summarizePushResults(results));
  }

  if (eventType === 'message_liked') {
    if (!body.message_id) return NextResponse.json({ error: 'Missing message details.' }, { status: 400 });
    const { data: subscriptions, error: lookupError } = await supabase.rpc('get_message_reaction_push_subscriptions', {
      target_message_id: body.message_id,
    });
    if (lookupError) return NextResponse.json({ error: 'Could not verify reaction notification recipient.' }, { status: 403 });
    const rows = (subscriptions ?? []) as PushSubscriptionRow[];
    const payload = JSON.stringify({
      type: 'message_liked',
      title: notificationTitle,
      body: notificationBody(),
      url: '/messages',
      tag: `velo-message-liked-${body.message_id}`,
    });
    const results = await Promise.allSettled(rows.map(sub =>
      webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, PUSH_DELIVERY_OPTIONS)
    ));
    return NextResponse.json(summarizePushResults(results));
  }

  if (eventType === 'new_match') {
    if (!body.match_id) {
      return NextResponse.json({ error: 'Missing match details.' }, { status: 400 });
    }
    const { data: subscriptions, error: lookupError } = await supabase.rpc('get_match_event_push_subscriptions', {
      target_match_id: body.match_id,
    });
    if (lookupError) {
      return NextResponse.json({ error: 'Could not verify match notification recipient.' }, { status: 403 });
    }

    const rows = (subscriptions ?? []) as PushSubscriptionRow[];
    const actor = rows[0]?.actor_name || 'Someone';
    const payload = JSON.stringify({
      title: notificationTitle,
      body: notificationBody(),
      url: `/messages/${body.match_id}`,
      tag: `velo-match-${body.match_id}`,
    });
    const results = await Promise.allSettled(
      rows.map(sub =>
        webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, PUSH_DELIVERY_OPTIONS)
      )
    );
    const delivered = results.filter(result => result.status === 'fulfilled').length;
    return NextResponse.json({ delivered, attempted: results.length });
  }

  if (eventType === 'incoming_call' || eventType === 'missed_call') {
    if (!body.match_id || !body.call_id) {
      return NextResponse.json({ error: 'Missing call details.' }, { status: 400 });
    }
    const { data: subscriptions, error: lookupError } = await supabase.rpc('get_match_call_push_subscriptions', {
      target_match_id: body.match_id,
      target_call_id: body.call_id,
    });
    if (lookupError) {
      return NextResponse.json({ error: 'Could not verify call notification recipient.' }, { status: 403 });
    }
    const payload = JSON.stringify({
      type: eventType,
      title: notificationTitle,
      body: notificationBody((subscriptions ?? [])[0]?.actor_name),
      url: `/messages/${body.match_id}`,
      tag: `velo-call-${body.call_id}`,
    });
    const rows = (subscriptions ?? []) as PushSubscriptionRow[];
    const results = await Promise.allSettled(
      rows.map(sub =>
        webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, PUSH_DELIVERY_OPTIONS)
      )
    );
    const delivered = results.filter(result => result.status === 'fulfilled').length;
    return NextResponse.json({ delivered, attempted: results.length });
  }

  // new_like
  if (!body.target_user_id) {
    return NextResponse.json({ error: 'Missing recipient details.' }, { status: 400 });
  }
  const { data: subscriptions, error: lookupError } = await supabase.rpc('get_like_event_push_subscriptions', {
    target_user_id: body.target_user_id,
  });
  if (lookupError) {
    return NextResponse.json({ error: 'Could not verify like notification recipient.' }, { status: 403 });
  }

  const rows = (subscriptions ?? []) as PushSubscriptionRow[];
  const results = await Promise.allSettled(
    rows.map(sub => {
      const hasGold = Boolean(sub.recipient_has_gold);
      const payload = JSON.stringify(
        hasGold
          ? {
              type: 'new_like',
              title: notificationTitle,
              body: notificationBody(),
              url: '/notifications',
              tag: `velo-like-${user.id}-${Date.now()}`,
            }
          : {
              type: 'new_like',
              title: notificationTitle,
              body: notificationBody(),
              url: '/notifications',
              tag: 'velo-new-like',
            }
      );
      return webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload, PUSH_DELIVERY_OPTIONS
      );
    })
  );
  const delivered = results.filter(result => result.status === 'fulfilled').length;
  return NextResponse.json({ delivered, attempted: results.length });
}
