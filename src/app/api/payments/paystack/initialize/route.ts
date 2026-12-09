import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { COUNTRY_CURRENCY } from '@/lib/country-currency';
import {
  BOOST_AMOUNTS_MINOR,
  CALL_CREDIT_AMOUNTS_MINOR,
  FIRST_IMPRESSION_AMOUNTS_MINOR,
  MEMBERSHIP_PLANS,
  SUPER_LIKE_AMOUNTS_MINOR,
  WEEKEND_BUNDLE_AMOUNT_MINOR,
  applyServerPppMinor,
  isMembershipDuration,
  isMembershipTier,
  resolveServerPppTier,
} from '@/lib/pricing';
import {
  createAddonIntent,
  createBoostIntentWithFallback,
  createMembershipIntentWithFallback,
  createSuperLikeIntentWithFallback,
  formatIntentRpcError,
  type IntentRpcError,
} from '@/lib/payment-intents-server';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';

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

  const limit = checkRateLimit(`paystack-init:${user.id}:${getClientIp(request.headers)}`, 12, 10 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many checkout attempts. Please wait a few minutes and retry.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  let body: {
    tier?: string;
    durationDays?: number;
    email?: string;
    fullName?: string;
    phoneNumber?: string;
    paymentMethod?: PaymentMethod;
    superLikesCount?: number;
    boostCount?: number;
    firstImpressionsCount?: number;
    callCreditsCount?: number;
    autoRenew?: boolean;
  };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: 'Invalid checkout request.' }, { status: 400 });
  }

  const tier = body.tier;
  const durationDays = body.durationDays;
  const isSuperLikes = tier === 'super_likes' && (durationDays === undefined || durationDays === 7);
  const isBoosts = tier === 'boosts' && (durationDays === undefined || durationDays === 7 || durationDays === 30);
  const isFirstImpressions = tier === 'first_impressions';
  const isWeekendBundle = tier === 'weekend_bundle';
  const isCallCredits = tier === 'call_credits';
  const superLikesCount = body.superLikesCount ?? 3;
  const boostCount = body.boostCount ?? 1;
  const firstImpressionsCount = body.firstImpressionsCount ?? 1;
  const callCreditsCount = body.callCreditsCount ?? 1;
  const paymentMethod: PaymentMethod = body.paymentMethod || 'card';
  const autoRenew = Boolean(body.autoRenew) && paymentMethod === 'card';
  const customerEmail = String(body.email || user.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    return NextResponse.json({ error: 'Enter a valid email address for your receipt.' }, { status: 400 });
  }
  if (!['card', 'airtel', 'pesalink'].includes(paymentMethod)) {
    return NextResponse.json({ error: 'Choose a supported payment method.' }, { status: 400 });
  }
  const isMembership = isMembershipTier(tier) && isMembershipDuration(durationDays);
  if (!isSuperLikes && !isBoosts && !isFirstImpressions && !isWeekendBundle && !isCallCredits && !isMembership) {
    return NextResponse.json({ error: 'Choose a valid VELO purchase.' }, { status: 400 });
  }
  if (isSuperLikes && !SUPER_LIKE_AMOUNTS_MINOR[superLikesCount]) {
    return NextResponse.json({ error: 'Choose a valid Super Likes pack.' }, { status: 400 });
  }
  if (isBoosts && !BOOST_AMOUNTS_MINOR[boostCount]) {
    return NextResponse.json({ error: 'Choose a valid Boost pack.' }, { status: 400 });
  }
  if (isFirstImpressions && !FIRST_IMPRESSION_AMOUNTS_MINOR[firstImpressionsCount]) {
    return NextResponse.json({ error: 'Choose a valid Priority First Impression pack.' }, { status: 400 });
  }
  if (isCallCredits && !CALL_CREDIT_AMOUNTS_MINOR[callCreditsCount]) {
    return NextResponse.json({ error: 'Choose a valid Call Credits pack.' }, { status: 400 });
  }
  if (paymentMethod === 'airtel' && !/^\+?254[17][0-9]{8}$/.test(String(body.phoneNumber || '').replace(/[\s-]/g, ''))) {
    return NextResponse.json({ error: 'Enter a valid Kenyan Airtel Money phone number (2547… or 2541…).' }, { status: 400 });
  }

  const baseAmount = isBoosts
    ? BOOST_AMOUNTS_MINOR[boostCount]
    : isSuperLikes
      ? SUPER_LIKE_AMOUNTS_MINOR[superLikesCount]
      : isFirstImpressions
        ? FIRST_IMPRESSION_AMOUNTS_MINOR[firstImpressionsCount]
        : isCallCredits
          ? CALL_CREDIT_AMOUNTS_MINOR[callCreditsCount]
          : isWeekendBundle
            ? WEEKEND_BUNDLE_AMOUNT_MINOR
            : MEMBERSHIP_PLANS[tier as keyof typeof MEMBERSHIP_PLANS][String(durationDays) as '1' | '3' | '7' | '30' | '180'];

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: profile } = await admin.from('profiles').select('country_code').eq('id', user.id).maybeSingle();
  const countryCode = String(profile?.country_code || user.user_metadata?.country_code || 'KE').toUpperCase();
  const displayCurrency = COUNTRY_CURRENCY[countryCode] || 'USD';

  // Regional PPP applies strictly server-side for international card purchases; Kenyan local rails remain base KES.
  const serverPpp = paymentMethod === 'card'
    ? resolveServerPppTier(countryCode)
    : { tier: 'standard' as const, multiplier: 1.0 };
  const amount = applyServerPppMinor(baseAmount, serverPpp.multiplier);

  const refPrefix = isBoosts
    ? 'BOOST_'
    : isSuperLikes
      ? 'SUPER_'
      : isFirstImpressions
        ? 'IMPRESSION_'
        : isCallCredits
          ? 'CALL_'
          : isWeekendBundle
            ? 'BUNDLE_'
            : '';
  const reference = `VELO_${refPrefix}${randomUUID().replace(/-/g, '')}`;

  let insertError: IntentRpcError | null = null;
  let finalAmountMinor = amount;

  if (isBoosts) {
    const res = await createBoostIntentWithFallback(admin, {
      userId: user.id,
      reference,
      provider: 'paystack',
      boostCount,
      amountMinor: amount,
      pppTier: serverPpp.tier,
    });
    insertError = res.error;
    finalAmountMinor = res.effectiveAmountMinor;
  } else if (isSuperLikes) {
    const res = await createSuperLikeIntentWithFallback(admin, {
      userId: user.id,
      reference,
      provider: 'paystack',
      superLikesCount,
      amountMinor: amount,
      pppTier: serverPpp.tier,
    });
    insertError = res.error;
    finalAmountMinor = res.effectiveAmountMinor;
  } else if (isFirstImpressions || isWeekendBundle || isCallCredits) {
    const res = await createAddonIntent(admin, {
      userId: user.id,
      reference,
      provider: 'paystack',
      tier: isFirstImpressions ? 'first_impressions' : isCallCredits ? 'call_credits' : 'weekend_bundle',
      count: isFirstImpressions ? firstImpressionsCount : isCallCredits ? callCreditsCount : 1,
      amountMinor: amount,
      pppTier: serverPpp.tier,
    });
    insertError = res.error;
  } else {
    const res = await createMembershipIntentWithFallback(admin, {
      userId: user.id,
      reference,
      provider: 'paystack',
      tier: String(tier),
      amountMinor: amount,
      durationDays: Number(durationDays),
      pppTier: serverPpp.tier,
      autoRenew,
    });
    insertError = res.error;
  }

  if (insertError) {
    console.error('VELO payment intent creation failed', {
      code: insertError.code || null,
      message: insertError.message,
      tier,
      durationDays: durationDays ?? null,
    });
    const mapped = formatIntentRpcError(insertError, {
      provider: 'paystack',
      tier: String(tier),
      durationDays,
    });
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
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
    duration_days: isWeekendBundle ? 3 : isCallCredits ? 30 : isFirstImpressions ? 7 : durationDays,
    product_type: isBoosts
      ? 'boosts'
      : isSuperLikes
        ? 'super_likes'
        : isFirstImpressions
          ? 'first_impressions'
          : isCallCredits
            ? 'call_credits'
            : isWeekendBundle
              ? 'weekend_bundle'
              : 'membership',
    super_likes_count: isSuperLikes ? superLikesCount : null,
    boost_count: isBoosts ? boostCount : null,
    first_impressions_count: isFirstImpressions ? firstImpressionsCount : null,
    call_credits_count: isCallCredits ? callCreditsCount : null,
    ppp_tier: serverPpp.tier,
    auto_renew: autoRenew,
  };
  let paystackBody: Record<string, unknown>;

  if (paymentMethod === 'card') {
    const planCodeEnv = isMembership
      ? process.env[`PAYSTACK_PLAN_${String(tier).toUpperCase()}_${durationDays}`]
      : undefined;
    paystackBody = {
      email: customerEmail,
      amount: finalAmountMinor,
      currency: 'KES',
      reference,
      callback_url: callbackUrl,
      channels: ['card'],
      metadata: productMetadata,
      ...(autoRenew && planCodeEnv ? { plan: planCodeEnv } : {}),
    };
  } else if (paymentMethod === 'airtel') {
    const rawPhone = String(body.phoneNumber || '').replace(/[\s-]/g, '').replace(/^\+/, '');
    const airtelPhone = rawPhone.startsWith('0') ? `254${rawPhone.slice(1)}` : rawPhone;
    paystackBody = {
      email: customerEmail,
      amount: finalAmountMinor,
      currency: 'KES',
      reference,
      mobile_money: { phone: airtelPhone, provider: 'atl' },
      metadata: productMetadata,
    };
  } else {
    const expiresAt = new Date(Date.now() + 25 * 60 * 1000).toISOString();
    paystackBody = {
      email: customerEmail,
      amount: finalAmountMinor,
      currency: 'KES',
      reference,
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

  let validAuthUrl = false;
  if (paymentMethod === 'card' && typeof data.authorization_url === 'string') {
    try {
      const parsed = new URL(data.authorization_url);
      validAuthUrl = parsed.protocol === 'https:';
    } catch {
      validAuthUrl = false;
    }
  }

  const methodReady = paymentMethod === 'card'
    ? Boolean(validAuthUrl && data.reference === reference)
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
    authorizationUrl: validAuthUrl ? data.authorization_url : null,
    status: data.status || null,
    displayText: data.display_text || null,
    bankName: data.bank?.name || null,
    accountName: data.account_name || null,
    accountNumber: data.account_number || null,
    transactionReference: data.transaction_reference || reference,
    accountExpiresAt: data.account_expires_at || null,
    instructions: data.display_text || null,
    reference,
    amountMinor: finalAmountMinor,
    currency: 'KES',
    chargeCurrency: 'KES',
    pppTier: serverPpp.tier,
    autoRenew,
    countryCode,
    displayCurrency,
  });
}
