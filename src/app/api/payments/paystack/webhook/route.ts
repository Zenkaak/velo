import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const routerSecret = process.env.VELO_PAYSTACK_ROUTER_SECRET || '';
  const suppliedSignature = request.headers.get('x-velo-router-signature') || '';
  if (!/^[a-f0-9]{64}$/i.test(routerSecret) || !/^[a-f0-9]{64}$/i.test(suppliedSignature)) {
    return NextResponse.json({ error: 'Unauthorized webhook relay.' }, { status: 401 });
  }

  const raw = Buffer.from(await request.arrayBuffer());
  if (raw.length === 0 || raw.length > 1024 * 1024) {
    return NextResponse.json({ error: 'Invalid webhook payload.' }, { status: 400 });
  }
  const expected = createHmac('sha256', routerSecret).update(raw).digest();
  const actual = Buffer.from(suppliedSignature, 'hex');
  if (actual.length !== expected.length || !timingSafeEqual(expected, actual)) {
    return NextResponse.json({ error: 'Invalid relay signature.' }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json({ error: 'Payment processor is not configured.' }, { status: 503 });
  }

  let envelope: {
    event?: string;
    reference?: string;
    transaction?: {
      id?: string | number;
      reference?: string;
      status?: string;
      currency?: string;
      amount?: number | string;
    };
  };
  try { envelope = JSON.parse(raw.toString('utf8')); } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  const eventName = String(envelope.event || '');
  const reference = String(envelope.reference || '');
  const tx = envelope.transaction;
  if (!/^VELO_(?:[a-f0-9]{32}|SUPER_[a-f0-9]{32})$/i.test(reference) || tx?.reference !== reference) {
    return NextResponse.json({ error: 'Invalid VELO transaction reference.' }, { status: 400 });
  }
  if (eventName !== 'charge.success' && eventName !== 'charge.failed') {
    return NextResponse.json({ received: true, ignored: true });
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: intentRows, error: lookupError } = await admin.rpc('get_velo_payment_intent', {
    p_reference: reference,
  });
  const intent = Array.isArray(intentRows) ? intentRows[0] : null;

  if (lookupError) {
    console.error('VELO payment intent lookup failed', lookupError.message);
    return NextResponse.json({ error: 'Payment lookup failed.' }, { status: 503 });
  }
  if (!intent) return NextResponse.json({ received: true, unmatched: true });

  const verification = { status: true, data: tx };
  const matchesReference = tx?.reference === reference;

  if (eventName === 'charge.failed') {
    if (verification.status && matchesReference && ['failed', 'abandoned', 'reversed'].includes(String(tx?.status || ''))) {
      await admin.rpc('mark_velo_payment_failed', { p_reference: reference });
    }
    return NextResponse.json({ received: true, verified: true, failed: true });
  }

  const matches =
    verification.status === true &&
    tx?.status === 'success' &&
    matchesReference &&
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

  const { data: settled, error: settlementError } = await admin.rpc('settle_velo_paystack_payment', {
    p_reference: reference,
    p_transaction_id: String(tx.id || ''),
  });

  if (settlementError || settled !== true) {
    console.error('VELO payment settlement failed', settlementError?.message || 'intent_not_settleable');
    return NextResponse.json({ error: 'Payment settlement failed.' }, { status: 503 });
  }

  return NextResponse.json({ received: true, verified: true, entitlementActivated: true });
}
