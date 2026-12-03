import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import webpush from 'web-push';

export const runtime = 'nodejs';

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

  const supabase = createClient(url, key, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) return NextResponse.json({ error: 'Invalid session.' }, { status: 401 });

  let body: { match_id?: string; message_id?: string; preview?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 }); }
  if (!body.match_id || !body.message_id) return NextResponse.json({ error: 'Missing message details.' }, { status: 400 });

  const { data: subscriptions, error: lookupError } = await supabase.rpc('get_match_push_subscriptions', {
    target_match_id: body.match_id,
    target_message_id: body.message_id
  });
  if (lookupError) return NextResponse.json({ error: 'Could not verify notification recipient.' }, { status: 403 });

  webpush.setVapidDetails(subject, publicKey, privateKey);
  const payload = JSON.stringify({
    title: 'New message on VELO',
    body: (body.preview ?? 'You have a new message.').slice(0, 120),
    url: `/messages/${body.match_id}`
  });
  const results = await Promise.allSettled((subscriptions ?? []).map((subscription: { endpoint: string; p256dh: string; auth: string }) =>
    webpush.sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, payload)
  ));
  const delivered = results.filter(result => result.status === 'fulfilled').length;
  return NextResponse.json({ delivered, attempted: results.length });
}
