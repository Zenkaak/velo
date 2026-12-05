import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const authorization = request.headers.get('authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const routerSecret = process.env.VELO_PAYSTACK_ROUTER_SECRET || '';
  if (!url || !anonKey || !serviceKey || !/^[a-f0-9]{64}$/i.test(routerSecret)) {
    return NextResponse.json({ error: 'Payment service is not configured.' }, { status: 503 });
  }

  const reference = String(request.nextUrl.searchParams.get('reference') || '');
  if (!/^VELO_(?:[a-f0-9]{32}|SUPER_[a-f0-9]{32})$/i.test(reference)) {
    return NextResponse.json({ error: 'Invalid payment reference.' }, { status: 400 });
  }

  const authClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await authClient.auth.getUser(token);
  if (authError || !user) return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: intentRows, error: lookupError } = await admin.rpc('get_velo_payment_intent', {
    p_reference: reference,
  });
  const intent = Array.isArray(intentRows) ? intentRows[0] : null;
  if (lookupError) return NextResponse.json({ error: 'Could not check payment status.' }, { status: 503 });
  if (!intent || intent.user_id !== user.id) return NextResponse.json({ error: 'Payment not found.' }, { status: 404 });
  if (intent.status === 'succeeded' || intent.status === 'failed' || intent.status === 'cancelled') {
    return NextResponse.json({ status: intent.status });
  }

  const response = await fetch('https://dasmarket.co.ke/api/paystack/velo-initialize?reference=' + encodeURIComponent(reference), {
    method: 'GET',
    headers: { 'x-velo-router-secret': routerSecret, Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  const payload = response ? await response.json().catch(() => ({})) : {};
  if (!response?.ok) {
    return NextResponse.json({ error: payload.error || 'Payment status is temporarily unavailable.' }, { status: 503 });
  }

  const status = String(payload.status || 'pending').toLowerCase();
  const matches = payload.reference === reference
    && String(payload.currency || '').toUpperCase() === String(intent.currency || 'KES').toUpperCase()
    && Number(payload.amount) === Number(intent.amount_minor);

  if (status === 'success' && matches) {
    const { data: settled, error: settlementError } = await admin.rpc('settle_velo_paystack_payment', {
      p_reference: reference,
      p_transaction_id: String(payload.transactionId || ''),
    });
    if (settlementError || settled !== true) {
      return NextResponse.json({ error: 'Payment was confirmed but the purchase is still being applied. Please retry shortly.' }, { status: 503 });
    }
    return NextResponse.json({ status: 'succeeded' });
  }

  if (['failed', 'abandoned', 'reversed'].includes(status) && matches) {
    await admin.rpc('mark_velo_payment_failed', { p_reference: reference });
    return NextResponse.json({ status: 'failed' });
  }

  if (status === 'success' && !matches) {
    console.error('VELO Paystack status verification mismatch', { reference, currency: payload.currency, amount: payload.amount });
    return NextResponse.json({ error: 'Payment details did not match this checkout. Contact support.' }, { status: 409 });
  }

  return NextResponse.json({ status: 'pending' });
}
