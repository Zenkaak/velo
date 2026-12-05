import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';

export const runtime = 'nodejs';

const PLANS = {
  plus: { '7': 29000, '30': 58000, '180': 189600 },
  gold: { '7': 48450, '30': 96880, '180': 299760 },
  platinum: { '7': 83900, '30': 167900, '180': 479900 },
} as const;

export async function POST(request: NextRequest) {
  const authorization = request.headers.get('authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const paystackKey = process.env.PAYSTACK_SECRET_KEY;
  if (!url || !anonKey || !serviceKey || !paystackKey) {
    return NextResponse.json({ error: 'Payment service is not configured.' }, { status: 503 });
  }

  const authClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await authClient.auth.getUser(token);
  if (authError || !user) return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });

  let body: { tier?: string; durationDays?: number };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: 'Invalid checkout request.' }, { status: 400 });
  }

  const tier = body.tier;
  const durationDays = body.durationDays;
  if (
    (tier !== 'plus' && tier !== 'gold' && tier !== 'platinum') ||
    (durationDays !== 7 && durationDays !== 30 && durationDays !== 180)
  ) {
    return NextResponse.json({ error: 'Choose a valid membership plan.' }, { status: 400 });
  }

  const amount = PLANS[tier][String(durationDays) as '7' | '30' | '180'];
  const reference = `VELO_${randomUUID().replace(/-/g, '')}`;
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { error: insertError } = await admin.from('payment_intents').insert({
    user_id: user.id,
    provider: 'paystack',
    provider_reference: reference,
    tier,
    amount_minor: amount,
    currency: 'KES',
    duration_days: durationDays,
  });
  if (insertError) {
    console.error('VELO payment intent creation failed', insertError.message);
    return NextResponse.json({ error: 'Could not start checkout. Please try again.' }, { status: 500 });
  }

  const origin = request.nextUrl.origin;
  const response = await fetch('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${paystackKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      email: user.email,
      amount,
      currency: 'KES',
      reference,
      callback_url: `${origin}/payments/return`,
      metadata: { app: 'VELO', user_id: user.id, tier, duration_days: durationDays },
    }),
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);

  const payload = response ? await response.json().catch(() => ({})) : {};
  if (!response?.ok || !payload?.status || !payload?.data?.authorization_url) {
    await admin.from('payment_intents').update({ status: 'failed' }).eq('provider_reference', reference);
    console.error('VELO Paystack initialization failed', payload?.message || response?.status || 'network_error');
    return NextResponse.json({ error: 'Paystack could not initialize checkout.' }, { status: 502 });
  }

  await admin.from('payment_intents')
    .update({ authorization_url: payload.data.authorization_url })
    .eq('provider_reference', reference);

  return NextResponse.json({
    authorizationUrl: payload.data.authorization_url,
    reference,
    amountMinor: amount,
    currency: 'KES',
  });
}
