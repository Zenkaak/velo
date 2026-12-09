import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { COUNTRY_CURRENCY } from '@/lib/country-currency';
import {
  BOOST_AMOUNTS_MINOR,
  MEMBERSHIP_PLANS,
  SUPER_LIKE_AMOUNTS_MINOR,
} from '@/lib/pricing';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const authorization = request.headers.get('authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) {
    return NextResponse.json({ error: 'Pricing service is not configured.' }, { status: 503 });
  }

  const authClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error } = await authClient.auth.getUser(token);
  if (error || !user) return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });

  const limit = checkRateLimit(`pricing:${user.id}:${getClientIp(request.headers)}`, 40, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many pricing requests.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: profile } = await admin
    .from('profiles')
    .select('country_code, display_name, phone')
    .eq('id', user.id)
    .maybeSingle();
  const countryCode = String(profile?.country_code || user.user_metadata?.country_code || 'KE').toUpperCase();
  const currency = COUNTRY_CURRENCY[countryCode] || 'USD';

  let rate = 1;
  let rateAvailable = currency === 'KES';
  let rateDate: string | null = null;
  if (currency !== 'KES') {
    try {
      const response = await fetch(`https://api.frankfurter.dev/v2/rate/KES/${currency}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
      });
      if (response.ok) {
        const data = await response.json() as { rate?: number; date?: string };
        if (typeof data.rate === 'number' && Number.isFinite(data.rate) && data.rate > 0) {
          rate = data.rate;
          rateAvailable = true;
          rateDate = data.date ?? null;
        }
      }
    } catch {
      // Display safely in KES if the reference-rate service is unavailable.
    }
  }

  const displayCurrency = rateAvailable ? currency : 'KES';
  const formatter = new Intl.NumberFormat('en', { style: 'currency', currency: displayCurrency });
  const fractionDigits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  const factor = 10 ** fractionDigits;

  const formatLocal = (amountMinor: number) => {
    const localAmount = Math.round((amountMinor / 100) * rate * factor) / factor;
    return {
      localAmount,
      formatted: new Intl.NumberFormat('en', {
        style: 'currency',
        currency: displayCurrency,
        maximumFractionDigits: fractionDigits,
      }).format(localAmount),
    };
  };

  const formatUnitLocal = (amountMinor: number, units: number) => {
    const perUnit = Math.round(((amountMinor / 100) * rate / Math.max(1, units)) * factor) / factor;
    return `${new Intl.NumberFormat('en', {
      style: 'currency',
      currency: displayCurrency,
      maximumFractionDigits: fractionDigits,
    }).format(perUnit)}/ea`;
  };

  const plans = Object.entries(MEMBERSHIP_PLANS).map(([tier, durations]) => ({
    tier,
    durations: Object.entries(durations).map(([durationDays, amountMinor]) => {
      const { localAmount, formatted } = formatLocal(amountMinor);
      return {
        durationDays: Number(durationDays),
        amountMinor,
        baseCurrency: 'KES',
        displayAmount: localAmount,
        displayCurrency,
        formatted,
      };
    }),
  }));

  const boostPacks = Object.entries(BOOST_AMOUNTS_MINOR)
    .map(([countKey, amountMinor]) => {
      const count = Number(countKey);
      const { localAmount, formatted } = formatLocal(amountMinor);
      return {
        count,
        amountMinor,
        baseCurrency: 'KES',
        displayAmount: localAmount,
        displayCurrency,
        formatted,
        unitFormatted: count === 1 ? formatted : formatUnitLocal(amountMinor, count),
      };
    })
    .sort((a, b) => b.count - a.count);

  const superLikePacks = Object.entries(SUPER_LIKE_AMOUNTS_MINOR)
    .map(([countKey, amountMinor]) => {
      const count = Number(countKey);
      const { localAmount, formatted } = formatLocal(amountMinor);
      return {
        count,
        amountMinor,
        baseCurrency: 'KES',
        displayAmount: localAmount,
        displayCurrency,
        formatted,
        unitFormatted: formatUnitLocal(amountMinor, count),
      };
    })
    .sort((a, b) => a.count - b.count);

  return NextResponse.json({
    countryCode,
    currency: displayCurrency,
    requestedCurrency: currency,
    rateDate,
    rateAvailable,
    chargeCurrency: 'KES',
    prefill: {
      email: user.email || '',
      phone: String(profile?.phone || user.phone || '').trim(),
      fullName: String(
        profile?.display_name || user.user_metadata?.display_name || user.user_metadata?.full_name || ''
      ).trim(),
    },
    plans,
    boostPacks,
    superLikePacks,
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
