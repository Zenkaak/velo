import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

function safeHexEqual(expected: Buffer, value: string) {
  if (!/^[a-f0-9]{128}$/i.test(value)) return false;
  const actual = Buffer.from(value, 'hex');
  return actual.length === expected.length && timingSafeEqual(expected, actual);
}

function validPaystackSignature(raw: Buffer, request: NextRequest, secret: string) {
  const modern = request.headers.get('paystack-signature') || '';
  const webhookSecret = process.env.PAYSTACK_WEBHOOK_SECRET || '';
  if (modern && webhookSecret) {
    let timestamp = 0;
    const signatures: string[] = [];
    for (const part of modern.split(',')) {
      const [key, ...rest] = part.trim().split('=');
      const value = rest.join('=').trim();
      if (key === 't') {
        if (timestamp || !/^\d+$/.test(value)) return false;
        timestamp = Number(value);
      }
      if (key === 'v1') {
        const colon = value.indexOf(':');
        if (colon >= 0) signatures.push(value.slice(colon + 1));
      }
    }
    if (!timestamp || Math.abs(Date.now() / 1000 - timestamp) > 300) return false;
    const expected = createHmac('sha512', webhookSecret)
      .update(String(timestamp) + '.')
      .update(raw)
      .digest();
    return signatures.some(signature => safeHexEqual(expected, signature));
  }

  const legacy = request.headers.get('x-paystack-signature') || '';
  if (!legacy) return false;
  return safeHexEqual(createHmac('sha512', secret).update(raw).digest(), legacy);
}

export async function POST(request: NextRequest) {
  const routerSecret = process.env.VELO_PAYSTACK_ROUTER_SECRET || '';
  const suppliedRouterSecret = request.headers.get('x-velo-router-secret') || '';
  if (routerSecret.length < 32 || suppliedRouterSecret.length !== routerSecret.length) {
    return NextResponse.json({ error: 'Unauthorized webhook relay.' }, { status: 401 });
  }
  const routerExpected = Buffer.from(routerSecret);
  const routerActual = Buffer.from(suppliedRouterSecret);
  if (!timingSafeEqual(routerExpected, routerActual)) {
    return NextResponse.json({ error: 'Unauthorized webhook relay.' }, { status: 401 });
  }

  const raw = Buffer.from(await request.arrayBuffer());
  if (raw.length === 0 || raw.length > 1024 * 1024) {
    return NextResponse.json({ error: 'Invalid webhook payload.' }, { status: 400 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const paystackKey = process.env.PAYSTACK_SECRET_KEY;
  if (!url || !serviceKey || !paystackKey) {
    return NextResponse.json({ error: 'Payment processor is not configured.' }, { status: 503 });
  }

  if (!validPaystackSignature(raw, request, paystackKey)) {
    return NextResponse.json({ error: 'Invalid Paystack signature.' }, { status: 401 });
  }

  let event: { event?: string; data?: { reference?: string } };
  try { event = JSON.parse(raw.toString('utf8')); } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const eventName = String(event.event || '');
  const reference = String(event.data?.reference || '');
  if (!reference.startsWith('VELO_') || !/^VELO_[a-f0-9]{32}$/i.test(reference)) {
    return NextResponse.json({ received: true, ignored: true });
  }
  if (eventName !== 'charge.success' && eventName !== 'charge.failed') {
    return NextResponse.json({ received: true, ignored: true });
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: intent, error: lookupError } = await admin
    .from('payment_intents')
    .select('id,user_id,tier,amount_minor,currency,duration_days,status')
    .eq('provider', 'paystack')
    .eq('provider_reference', reference)
    .maybeSingle();

  if (lookupError) {
    console.error('VELO payment intent lookup failed', lookupError.message);
    return NextResponse.json({ error: 'Payment lookup failed.' }, { status: 503 });
  }
  if (!intent) return NextResponse.json({ received: true, unmatched: true });

  const verificationResponse = await fetch(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
    {
      headers: { Authorization: `Bearer ${paystackKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
    }
  ).catch(() => null);
  if (!verificationResponse) return NextResponse.json({ error: 'Paystack verification unavailable.' }, { status: 503 });
  const verification = await verificationResponse.json().catch(() => ({}));
  const tx = verification?.data;

  if (eventName === 'charge.failed') {
    if (verification?.status && tx?.reference === reference && tx?.status === 'failed') {
      await admin.from('payment_intents')
        .update({ status: 'failed' })
        .eq('id', intent.id)
        .eq('status', 'pending');
    }
    return NextResponse.json({ received: true, verified: true, failed: true });
  }

  const matches =
    verificationResponse.ok &&
    verification?.status === true &&
    tx?.status === 'success' &&
    tx?.reference === reference &&
    String(tx?.currency || '').toUpperCase() === intent.currency &&
    Number(tx?.amount) === Number(intent.amount_minor);

  if (!matches) {
    console.warn('VELO Paystack payment verification mismatch', {
      reference,
      verificationStatus: verification?.status,
      transactionStatus: tx?.status,
    });
    return NextResponse.json({ received: true, verified: false, reviewRequired: true });
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + Number(intent.duration_days) * 86400000).toISOString();

  const { error: entitlementError } = await admin.from('member_entitlements').upsert({
    user_id: intent.user_id,
    tier: intent.tier,
    status: 'active',
    provider: 'paystack',
    provider_reference: reference,
    starts_at: now.toISOString(),
    expires_at: expiresAt,
  }, { onConflict: 'provider,provider_reference' });

  if (entitlementError) {
    console.error('VELO entitlement activation failed', entitlementError.message);
    return NextResponse.json({ error: 'Entitlement activation failed.' }, { status: 503 });
  }

  const { error: updateError } = await admin.from('payment_intents')
    .update({
      status: 'succeeded',
      provider_transaction_id: String(tx.id || ''),
      paid_at: now.toISOString(),
    })
    .eq('id', intent.id)
    .in('status', ['pending', 'succeeded']);

  if (updateError) {
    console.error('VELO payment intent settlement failed', updateError.message);
    return NextResponse.json({ error: 'Payment settlement failed.' }, { status: 503 });
  }

  return NextResponse.json({ received: true, verified: true, entitlementActivated: true });
}
