import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { COUNTRY_CURRENCY } from '@/lib/country-currency';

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
  const routerSecret = process.env.VELO_PAYSTACK_ROUTER_SECRET || '';
  if (!url || !anonKey || !serviceKey || !/^[a-f0-9]{64}$/i.test(routerSecret)) {
    return NextResponse.json({ error: 'Payment service is not configured.' }, { status: 503 });
  }

  const authClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await authClient.auth.getUser(token);
  if (authError || !user) return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });

  let body: { tier?: string; durationDays?: number; email?: string; fullName?: string; phoneNumber?: string; paymentMethod?: 'card' | 'airtel' | 'pesalink'; superLikesCount?: number };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: 'Invalid checkout request.' }, { status: 400 });
  }

  const tier = body.tier;
  const durationDays = body.durationDays;
  const isSuperLikes = tier === 'super_likes' && durationDays === 7;
  const superLikesCount = body.superLikesCount ?? 3;
  const superLikeAmounts: Record<number, number> = { 3: 130000, 15: 510000, 30: 780000 };
  const paymentMethod = body.paymentMethod || 'card';
  const customerEmail = String(body.email || user.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    return NextResponse.json({ error: 'Enter a valid email address for your receipt.' }, { status: 400 });
  }
  if (!['card', 'airtel', 'pesalink'].includes(paymentMethod)) {
    return NextResponse.json({ error: 'Choose a supported payment method.' }, { status: 400 });
  }
  const isMembership = (tier === 'plus' || tier === 'gold' || tier === 'platinum')
    && (durationDays === 7 || durationDays === 30 || durationDays === 180);
  if (!isSuperLikes && !isMembership) {
    return NextResponse.json({ error: 'Choose a valid VELO purchase.' }, { status: 400 });
  }

  if (isSuperLikes && !superLikeAmounts[superLikesCount]) return NextResponse.json({ error: 'Choose a valid Super Likes pack.' }, { status: 400 });
  const amount = isSuperLikes ? superLikeAmounts[superLikesCount] : PLANS[tier as keyof typeof PLANS][String(durationDays) as '7' | '30' | '180'];
  const reference = `VELO_${isSuperLikes ? 'SUPER_' : ''}${randomUUID().replace(/-/g, '')}`;
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: profile } = await admin.from('profiles').select('country_code').eq('id', user.id).maybeSingle();
  const countryCode = String(profile?.country_code || user.user_metadata?.country_code || 'KE').toUpperCase();
  const displayCurrency = COUNTRY_CURRENCY[countryCode] || 'USD';

  const { error: insertError } = isSuperLikes
    ? await admin.rpc('create_velo_super_like_payment_intent', {
        p_user_id: user.id, p_reference: reference, p_provider: 'paystack', p_super_likes_count: superLikesCount,
      })
    : await admin.rpc('create_velo_payment_intent', {
        p_user_id: user.id, p_reference: reference, p_tier: tier,
        p_amount_minor: amount, p_duration_days: durationDays,
      });
  if (insertError) {
    console.error('VELO payment intent creation failed', insertError.message);
    return NextResponse.json({ error: 'Could not start checkout. Please try again.' }, { status: 500 });
  }

  const response = await fetch('https://dasmarket.co.ke/api/paystack/velo-initialize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${routerSecret}`,
      'x-velo-router-secret': routerSecret,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      email: customerEmail,
      customerName: String(body.fullName || '').trim().slice(0, 120),
      customerPhone: String(body.phoneNumber || '').trim().slice(0, 32),
      amountMinor: amount,
      reference,
      tier,
      durationDays,
      productType: isSuperLikes ? 'super_likes' : 'membership',
      superLikesCount: isSuperLikes ? superLikesCount : undefined,
      paymentMethod,
      phoneNumber: String(body.phoneNumber || '').trim(),
    }),
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);

  const payload = response ? await response.json().catch(() => ({})) : {};
  const methodReady = payload?.paymentMethod === paymentMethod && (
    paymentMethod === 'card'
      ? Boolean(payload?.authorizationUrl)
      : paymentMethod === 'airtel'
        ? Boolean(payload?.reference && payload?.displayText)
        : Boolean(payload?.reference && payload?.accountNumber && payload?.transactionReference)
  );
  if (!response?.ok || !methodReady) {
    await admin.rpc('mark_velo_payment_initialization_failed', { p_reference: reference });
    console.error('VELO Paystack initialization failed', { status: response?.status || null, method: paymentMethod, reason: String(payload?.error || payload?.message || 'router_method_not_ready').slice(0, 180) });
    const reason = String(payload?.error || payload?.message || '').trim();
    return NextResponse.json({
      error: reason
        ? `Paystack: ${reason}`
        : 'This payment route is not active yet. Please use M-Pesa while the payment service update finishes deploying.',
    }, { status: 502 });
  }

  if (paymentMethod === 'card') {
    await admin.rpc('set_velo_payment_authorization_url', {
      p_reference: reference,
      p_authorization_url: payload.authorizationUrl,
    });
  }

  return NextResponse.json({
    paymentMethod,
    authorizationUrl: payload.authorizationUrl || null,
    status: payload.status || null,
    displayText: payload.displayText || null,
    bankName: payload.bankName || null,
    accountName: payload.accountName || null,
    accountNumber: payload.accountNumber || null,
    transactionReference: payload.transactionReference || reference,
    accountExpiresAt: payload.accountExpiresAt || null,
    instructions: payload.instructions || null,
    reference,
    amountMinor: amount,
    currency: 'KES',
    chargeCurrency: 'KES',
    countryCode,
    displayCurrency,
  });
}
