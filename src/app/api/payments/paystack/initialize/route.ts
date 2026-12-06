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

type PaymentMethod = 'card' | 'airtel' | 'pesalink';

export async function POST(request: NextRequest) {
  const authorization = request.headers.get('authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
  if (!url || !anonKey || !serviceKey || !paystackSecret) {
    return NextResponse.json({ error: 'Paystack is not configured. Add PAYSTACK_SECRET_KEY.' }, { status: 503 });
  }

  const authClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await authClient.auth.getUser(token);
  if (authError || !user) return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });

  let body: { tier?: string; durationDays?: number; email?: string; fullName?: string; phoneNumber?: string; paymentMethod?: PaymentMethod; superLikesCount?: number; boostCount?: number };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: 'Invalid checkout request.' }, { status: 400 });
  }

  const tier = body.tier;
  const durationDays = body.durationDays;
  const isSuperLikes = tier === 'super_likes' && durationDays === 7;
  const isBoosts = tier === 'boosts' && (durationDays === 7 || durationDays === 30);
  const superLikesCount = body.superLikesCount ?? 3;
  const boostCount = body.boostCount ?? 1;
  const superLikeAmounts: Record<number, number> = { 3: 130000, 15: 510000, 30: 780000 };
  const boostAmounts: Record<number, number> = { 1: 60000, 5: 260000, 10: 520000 };
  const paymentMethod: PaymentMethod = body.paymentMethod || 'card';
  const customerEmail = String(body.email || user.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    return NextResponse.json({ error: 'Enter a valid email address for your receipt.' }, { status: 400 });
  }
  if (!['card', 'airtel', 'pesalink'].includes(paymentMethod)) {
    return NextResponse.json({ error: 'Choose a supported payment method.' }, { status: 400 });
  }
  const isMembership = (tier === 'plus' || tier === 'gold' || tier === 'platinum')
    && (durationDays === 7 || durationDays === 30 || durationDays === 180);
  if (!isSuperLikes && !isBoosts && !isMembership) {
    return NextResponse.json({ error: 'Choose a valid VELO purchase.' }, { status: 400 });
  }
  if (isSuperLikes && !superLikeAmounts[superLikesCount]) {
    return NextResponse.json({ error: 'Choose a valid Super Likes pack.' }, { status: 400 });
  }
  if (isBoosts && !boostAmounts[boostCount]) {
    return NextResponse.json({ error: 'Choose a valid Boost pack.' }, { status: 400 });
  }
  if (paymentMethod === 'airtel' && !/^\+?254[17][0-9]{8}$/.test(String(body.phoneNumber || '').replace(/[\s-]/g, ''))) {
    return NextResponse.json({ error: 'Enter a valid Kenyan Airtel Money phone number (2547… or 2541…).' }, { status: 400 });
  }

  const amount = isBoosts
    ? boostAmounts[boostCount]
    : isSuperLikes
      ? superLikeAmounts[superLikesCount]
      : PLANS[tier as keyof typeof PLANS][String(durationDays) as '7' | '30' | '180'];
  const reference = `VELO_${isBoosts ? 'BOOST_' : isSuperLikes ? 'SUPER_' : ''}${randomUUID().replace(/-/g, '')}`;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: profile } = await admin.from('profiles').select('country_code').eq('id', user.id).maybeSingle();
  const countryCode = String(profile?.country_code || user.user_metadata?.country_code || 'KE').toUpperCase();
  const displayCurrency = COUNTRY_CURRENCY[countryCode] || 'USD';

  const { error: insertError } = isBoosts
    ? await admin.rpc('create_velo_boost_payment_intent', {
        p_user_id: user.id, p_reference: reference, p_provider: 'paystack', p_boost_count: boostCount,
      })
    : isSuperLikes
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

  const headers = {
    Authorization: `Bearer ${paystackSecret}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const callbackUrl = new URL('/payments/return', request.nextUrl.origin).toString();
  const endpoint: 'transaction/initialize' | 'charge' = paymentMethod === 'card' ? 'transaction/initialize' : 'charge';
  const productMetadata = {
    velo_user_id: user.id,
    tier,
    duration_days: durationDays,
    product_type: isBoosts ? 'boosts' : isSuperLikes ? 'super_likes' : 'membership',
    super_likes_count: isSuperLikes ? superLikesCount : null,
    boost_count: isBoosts ? boostCount : null,
  };
  let paystackBody: Record<string, unknown>;

  if (paymentMethod === 'card') {
    paystackBody = {
      email: customerEmail, amount, currency: 'KES', reference, callback_url: callbackUrl,
      channels: ['card'],
      metadata: productMetadata,
    };
  } else if (paymentMethod === 'airtel') {
    const rawPhone = String(body.phoneNumber || '').replace(/[\s-]/g, '').replace(/^\+/, '');
    const airtelPhone = rawPhone.startsWith('0') ? `254${rawPhone.slice(1)}` : rawPhone;
    paystackBody = {
      email: customerEmail, amount, currency: 'KES', reference,
      mobile_money: { phone: airtelPhone, provider: 'atl' },
      metadata: productMetadata,
    };
  } else {
    const expiresAt = new Date(Date.now() + 25 * 60 * 1000).toISOString();
    paystackBody = {
      email: customerEmail, amount, currency: 'KES', reference,
      bank_transfer: { account_expires_at: expiresAt },
      metadata: productMetadata,
    };
  }

  const response = await fetch(`https://api.paystack.co/${endpoint}`, {
    method: 'POST', headers, body: JSON.stringify(paystackBody),
    cache: 'no-store', signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  const payload = response ? await response.json().catch(() => ({})) : {};
  const data = payload?.data || {};
  const methodReady = paymentMethod === 'card'
    ? Boolean(data.authorization_url && data.reference === reference)
    : paymentMethod === 'airtel'
      ? Boolean(data.reference === reference && data.display_text)
      : Boolean(data.reference === reference && data.account_number && data.transaction_reference);

  if (!response?.ok || payload?.status !== true || !methodReady) {
    await admin.rpc('mark_velo_payment_initialization_failed', { p_reference: reference });
    const reason = String(payload?.message || 'Paystack could not initialize this payment.').slice(0, 220);
    console.error('VELO direct Paystack initialization failed', { status: response?.status || null, method: paymentMethod, reason });
    return NextResponse.json({ error: reason }, { status: 502 });
  }

  if (paymentMethod === 'card') {
    await admin.rpc('set_velo_payment_authorization_url', {
      p_reference: reference, p_authorization_url: data.authorization_url,
    });
  }

  return NextResponse.json({
    paymentMethod,
    authorizationUrl: data.authorization_url || null,
    status: data.status || null,
    displayText: data.display_text || null,
    bankName: data.bank?.name || null,
    accountName: data.account_name || null,
    accountNumber: data.account_number || null,
    transactionReference: data.transaction_reference || reference,
    accountExpiresAt: data.account_expires_at || null,
    instructions: data.display_text || null,
    reference,
    amountMinor: amount,
    currency: 'KES',
    chargeCurrency: 'KES',
    countryCode,
    displayCurrency,
  });
}
