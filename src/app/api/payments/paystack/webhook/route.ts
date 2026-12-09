import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

function safeEqualHex(expected: string, supplied: string) {
  if (!/^[a-f0-9]{128}$/i.test(supplied) || !/^[a-f0-9]{128}$/i.test(expected)) return false;
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(supplied, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

function verifyPaystackSignature(raw: Buffer, request: NextRequest) {
  const signingSecret = process.env.PAYSTACK_WEBHOOK_SECRET || '';
  const secretKey = process.env.PAYSTACK_SECRET_KEY || '';
  const modern = request.headers.get('paystack-signature') || '';
  const legacy = request.headers.get('x-paystack-signature') || '';

  if (modern && signingSecret) {
    const fields = modern.split(',');
    const timestamp = fields.find((field) => field.startsWith('t='))?.slice(2) || '';
    const signatures = fields.filter((field) => field.startsWith('v1=')).map((field) => field.slice(3).split(':').at(-1) || '');
    const seconds = Number(timestamp);
    if (!Number.isFinite(seconds) || Math.abs(Date.now() / 1000 - seconds) > 300) return false;
    const expected = createHmac('sha512', signingSecret).update(timestamp + '.').update(raw).digest('hex');
    if (signatures.some((signature) => safeEqualHex(expected, signature))) return true;
  }

  if (legacy && secretKey) {
    const expected = createHmac('sha512', secretKey).update(raw).digest('hex');
    if (safeEqualHex(expected, legacy)) return true;
  }
  return false;
}

export async function POST(request: NextRequest) {
  const raw = Buffer.from(await request.arrayBuffer());
  if (raw.length === 0 || raw.length > 1024 * 1024) {
    return NextResponse.json({ error: 'Invalid webhook payload.' }, { status: 400 });
  }
  if (!verifyPaystackSignature(raw, request)) {
    return NextResponse.json({ error: 'Invalid Paystack webhook signature.' }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return NextResponse.json({ error: 'Payment processor is not configured.' }, { status: 503 });

  let envelope: {
    event?: string;
    data?: { id?: string | number; reference?: string; status?: string; currency?: string; amount?: number | string };
  };
  try { envelope = JSON.parse(raw.toString('utf8')); } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  const eventName = String(envelope.event || '');
  const tx = envelope.data;
  const reference = String(tx?.reference || '');
  if (!/^VELO_(?:[a-f0-9]{32}|(?:SUPER|BOOST|IMPRESSION|BUNDLE|CALL)_[a-f0-9]{32})$/i.test(reference)) {
    return NextResponse.json({ received: true, ignored: true });
  }
  if (eventName !== 'charge.success' && eventName !== 'charge.failed') {
    return NextResponse.json({ received: true, ignored: true });
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: intentRows, error: lookupError } = await admin.rpc('get_velo_payment_intent', { p_reference: reference });
  const intent = Array.isArray(intentRows) ? intentRows[0] : null;
  if (lookupError) {
    console.error('VELO payment intent lookup failed', lookupError.message);
    return NextResponse.json({ error: 'Payment lookup failed.' }, { status: 503 });
  }
  if (!intent) return NextResponse.json({ received: true, unmatched: true });

  if (eventName === 'charge.failed') {
    await admin.rpc('mark_velo_payment_failed', { p_reference: reference });
    return NextResponse.json({ received: true });
  }

  const matches = tx?.status === 'success'
    && tx.reference === reference
    && String(tx.currency || '').toUpperCase() === String(intent.currency || 'KES').toUpperCase()
    && Number(tx.amount) === Number(intent.amount_minor);
  if (!matches) {
    console.warn('VELO Paystack webhook verification mismatch', { reference, transactionStatus: tx?.status });
    return NextResponse.json({ received: true, reviewRequired: true });
  }

  const { data: settled, error: settlementError } = await admin.rpc('settle_velo_paystack_payment', {
    p_reference: reference, p_transaction_id: String(tx.id || ''),
  });
  if (settlementError || settled !== true) {
    console.error('VELO Paystack settlement failed', settlementError?.message || 'intent_not_settleable');
    return NextResponse.json({ error: 'Payment settlement failed.' }, { status: 503 });
  }
  return NextResponse.json({ received: true, entitlementActivated: true });
}
