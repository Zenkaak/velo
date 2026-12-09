import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import {
  BOOST_AMOUNTS_MINOR,
  CALL_CREDIT_AMOUNTS_MINOR,
  FIRST_IMPRESSION_AMOUNTS_MINOR,
  MEMBERSHIP_PLANS,
  SUPER_LIKE_AMOUNTS_MINOR,
  WEEKEND_BUNDLE_AMOUNT_MINOR,
  isMembershipDuration,
  isMembershipTier,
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

function normalizeKenyanPhone(value: unknown) {
  const digits = String(value ?? '').replace(/[^0-9]/g, '');
  if (/^254[17][0-9]{8}$/.test(digits)) return digits;
  if (/^0[17][0-9]{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^[17][0-9]{8}$/.test(digits)) return `254${digits}`;
  return null;
}

function darajaTimestamp() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}${values.month}${values.day}${values.hour}${values.minute}${values.second}`;
}

async function getAccessToken(consumerKey: string, consumerSecret: string, baseUrl: string) {
  const credentials = Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64');
  const response = await fetch(`${baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${credentials}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.access_token) throw new Error('Daraja authentication failed');
  return String(payload.access_token);
}

export async function POST(request: NextRequest) {
  const authorization = request.headers.get('authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const consumerKey = process.env.DARAJA_CONSUMER_KEY;
  const consumerSecret = process.env.DARAJA_CONSUMER_SECRET;
  const passkey = process.env.DARAJA_PASSKEY;
  const shortcode = process.env.DARAJA_BUSINESS_SHORTCODE;
  const tillNumber = process.env.DARAJA_TILL_NUMBER || shortcode;
  const environment = process.env.DARAJA_ENVIRONMENT === 'sandbox' ? 'sandbox' : 'production';
  const baseUrl = environment === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';

  if (!supabaseUrl || !anonKey || !serviceKey || !consumerKey || !consumerSecret || !passkey || !shortcode || !tillNumber) {
    return NextResponse.json({ error: 'M-Pesa is not configured yet.' }, { status: 503 });
  }

  const authClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await authClient.auth.getUser(token);
  if (authError || !user) return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });

  const limit = checkRateLimit(`daraja-init:${user.id}:${getClientIp(request.headers)}`, 10, 10 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many M-Pesa requests. Please wait a few minutes and retry.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  let body: {
    tier?: string;
    durationDays?: number;
    phoneNumber?: string;
    superLikesCount?: number;
    boostCount?: number;
    firstImpressionsCount?: number;
    callCreditsCount?: number;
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
  const phone = normalizeKenyanPhone(body.phoneNumber);
  if (!phone) return NextResponse.json({ error: 'Enter a valid Kenyan M-Pesa number.' }, { status: 400 });

  // Daraja M-Pesa STK always charges local base KES pricing (1.0x).
  const amountMinor = isBoosts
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
  const reference = `VELO_MPESA_${refPrefix}${randomUUID().replace(/-/g, '')}`;
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let intentError: IntentRpcError | null = null;
  let finalAmountMinor = amountMinor;

  if (isBoosts) {
    const res = await createBoostIntentWithFallback(admin, {
      userId: user.id,
      reference,
      provider: 'mpesa_daraja',
      customerPhone: phone,
      boostCount,
      amountMinor,
      pppTier: 'standard',
    });
    intentError = res.error;
    finalAmountMinor = res.effectiveAmountMinor;
  } else if (isSuperLikes) {
    const res = await createSuperLikeIntentWithFallback(admin, {
      userId: user.id,
      reference,
      provider: 'mpesa_daraja',
      customerPhone: phone,
      superLikesCount,
      amountMinor,
      pppTier: 'standard',
    });
    intentError = res.error;
    finalAmountMinor = res.effectiveAmountMinor;
  } else if (isFirstImpressions || isWeekendBundle || isCallCredits) {
    const res = await createAddonIntent(admin, {
      userId: user.id,
      reference,
      provider: 'mpesa_daraja',
      tier: isFirstImpressions ? 'first_impressions' : isCallCredits ? 'call_credits' : 'weekend_bundle',
      count: isFirstImpressions ? firstImpressionsCount : isCallCredits ? callCreditsCount : 1,
      customerPhone: phone,
      amountMinor,
      pppTier: 'standard',
    });
    intentError = res.error;
  } else {
    const res = await createMembershipIntentWithFallback(admin, {
      userId: user.id,
      reference,
      provider: 'mpesa_daraja',
      tier: String(tier),
      amountMinor,
      durationDays: Number(durationDays),
      customerPhone: phone,
    });
    intentError = res.error;
  }

  if (intentError) {
    console.error('VELO Daraja intent creation failed', {
      code: intentError.code || null,
      message: intentError.message,
      tier,
      durationDays: durationDays ?? null,
    });
    const mapped = formatIntentRpcError(intentError, {
      provider: 'mpesa_daraja',
      tier: String(tier),
      durationDays,
    });
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }

  const effectiveAmountKes = Math.round(finalAmountMinor / 100);

  try {
    const accessToken = await getAccessToken(consumerKey, consumerSecret, baseUrl);
    const timestamp = darajaTimestamp();
    const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin).replace(/\/$/, '');
    const callbackUrl = process.env.DARAJA_CALLBACK_URL || `${siteUrl}/api/payments/daraja/callback`;

    const response = await fetch(`${baseUrl}/mpesa/stkpush/v1/processrequest`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        BusinessShortCode: shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: 'CustomerBuyGoodsOnline',
        Amount: effectiveAmountKes,
        PartyA: phone,
        PartyB: tillNumber,
        PhoneNumber: phone,
        CallBackURL: callbackUrl,
        AccountReference: `VELO${randomUUID().replace(/-/g, '').slice(0, 8)}`,
        TransactionDesc: isBoosts
          ? `VELO ${boostCount} Boosts`
          : isSuperLikes
            ? `VELO ${superLikesCount} Super Likes`
            : isFirstImpressions
              ? `VELO ${firstImpressionsCount} First Impressions`
              : isCallCredits
                ? `VELO ${callCreditsCount} Call Credit${callCreditsCount === 1 ? '' : 's'}`
                : isWeekendBundle
                  ? 'VELO Weekend Date Bundle'
                  : 'VELO membership',
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || String(result.ResponseCode) !== '0' || !result.CheckoutRequestID) {
      await admin.rpc('mark_velo_payment_initialization_failed', { p_reference: reference });
      console.error('Daraja STK Push rejected', { environment, status: response.status, errorCode: result.errorCode || null, reason: String(result.errorMessage || result.ResponseDescription || 'unknown_error').slice(0, 180) });
      return NextResponse.json({ error: result.errorMessage || result.ResponseDescription || 'Safaricom could not send the payment prompt.' }, { status: 502 });
    }

    const { data: saved, error: saveError } = await admin.rpc('set_velo_daraja_checkout', {
      p_reference: reference,
      p_checkout_request_id: String(result.CheckoutRequestID),
      p_merchant_request_id: String(result.MerchantRequestID || ''),
    });
    if (saveError || saved !== true) {
      console.error('Could not save Daraja checkout identifiers', saveError?.message);
      return NextResponse.json({ error: 'Payment was initiated but could not be tracked. Contact support before retrying.' }, { status: 503 });
    }

    return NextResponse.json({
      accepted: true,
      provider: 'mpesa_daraja',
      reference,
      checkoutRequestId: result.CheckoutRequestID,
      amount: effectiveAmountKes,
      currency: 'KES',
      message: 'A payment prompt has been sent to your phone. Enter your M-Pesa PIN to complete your request.',
    });
  } catch (error) {
    await admin.rpc('mark_velo_payment_initialization_failed', { p_reference: reference });
    console.error('Daraja initialization error', error instanceof Error ? error.message : 'unknown_error');
    return NextResponse.json({ error: 'Could not connect to M-Pesa. Please try again.' }, { status: 502 });
  }
}
