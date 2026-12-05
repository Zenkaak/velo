import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const authorization = request.headers.get('authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const checkoutRequestId = request.nextUrl.searchParams.get('checkoutRequestId') || '';
  if (!/^ws_CO_[A-Za-z0-9]+$/.test(checkoutRequestId)) {
    return NextResponse.json({ error: 'Invalid payment tracking reference.' }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return NextResponse.json({ error: 'Payment status service is unavailable.' }, { status: 503 });
  }

  const auth = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error } = await auth.auth.getUser(token);
  if (error || !user) return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error: lookupError } = await admin.rpc('get_velo_daraja_payment_status', {
    p_checkout_request_id: checkoutRequestId,
  });
  if (lookupError) {
    console.error('VELO Daraja status lookup failed', lookupError.message);
    return NextResponse.json({ error: 'Could not check payment status.' }, { status: 503 });
  }

  const intent = Array.isArray(data) ? data[0] : null;
  if (!intent || intent.user_id !== user.id) {
    return NextResponse.json({ error: 'Payment transaction not found.' }, { status: 404 });
  }

  return NextResponse.json({
    status: intent.status,
    providerResultCode: intent.provider_result_code ?? null,
    providerResultDescription: intent.provider_result_description ?? null,
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
