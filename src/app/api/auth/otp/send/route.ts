import { NextRequest, NextResponse } from 'next/server';
import {
  getAdminClient,
  getSmsOtpConfigStatus,
  normalizePhone,
  createOtp,
  hashOtp,
  sendOtpSms,
  sanitizeServerAuthError,
  OTP_TTL_MS,
  GENERIC_RESET_MESSAGE,
} from '@/lib/server/auth-otp';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function findUserByEmail(admin: ReturnType<typeof getAdminClient>, email: string) {
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw error;
    const user = data.users.find(item => item.email?.toLowerCase() === email);
    if (user) return user;
    if (data.users.length < 100) break;
  }
  return null;
}

export async function POST(request: NextRequest) {
  const limit = checkRateLimit(`auth-otp-send:${getClientIp(request.headers)}`, 8, 10 * 60_000);
  if (!limit.allowed) {
    return json({ error: 'Too many requests. Please wait a few minutes.' }, 429);
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json({ error: 'Invalid request payload.' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: 'Invalid JSON request payload.' }, 400);
  }

  try {
    const purpose = body.purpose as 'signup' | 'password_reset';
    const email = String(body.email || '').trim().toLowerCase();
    if (
      !['signup', 'password_reset'].includes(purpose) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 320
    ) {
      return json({ error: 'Enter a valid email address.' }, 400);
    }

    const rawCountry = String(body.countryCode || 'KE').trim().toUpperCase();
    const countryCode = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : 'KE';

    let password = '';
    let phone = '';
    if (purpose === 'signup') {
      password = String(body.password || '');
      if (password.length < 8 || password.length > 128) {
        return json({ error: 'Use a password with at least 8 characters.' }, 400);
      }
      phone = normalizePhone(String(body.phone || ''));
    }

    const configStatus = getSmsOtpConfigStatus();
    if (!configStatus.ready) {
      // Return HTTP 422 (never 503) so upstream reverse proxies pass JSON intact
      // instead of swapping in an HTML error page.
      return json(
        {
          error: 'SMS verification is not configured on this server.',
          code: 'SMS_OTP_UNAVAILABLE',
        },
        422
      );
    }

    const admin = getAdminClient();
    let user = await findUserByEmail(admin, email);

    if (purpose === 'signup') {
      const { data: phoneOwner, error: phoneLookupError } = await admin
        .from('profiles')
        .select('id')
        .eq('phone', phone)
        .eq('phone_verified', true)
        .limit(1)
        .maybeSingle();

      if (phoneLookupError) {
        console.error('[VELO OTP] Verified-phone lookup failed', {
          code: phoneLookupError.code,
          message: phoneLookupError.message,
        });
        throw new Error('We could not validate this phone number right now. Please try again.');
      }
      if (phoneOwner && phoneOwner.id !== user?.id) {
        return json(
          { error: 'This phone number is already verified on another VELO account.' },
          409
        );
      }
      if (user?.email_confirmed_at) {
        return json(
          { error: 'An account already exists with this email. Please sign in or reset your password.' },
          409
        );
      }
      if (user && String(user.user_metadata?.phone || '') !== phone) {
        return json(
          { error: 'A signup is already pending for this email. Use the same phone number or contact support.' },
          409
        );
      }
      if (!user) {
        const { data, error } = await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: false,
          user_metadata: { phone, country_code: countryCode, phone_verified: false },
        });
        if (error || !data.user) {
          console.error('[VELO OTP] Signup user creation failed', error?.message);
          return json({ error: 'Could not create your account. Check your details and try again.' }, 400);
        }
        user = data.user;
      }
    } else {
      // Do not disclose whether an email is registered.
      if (!user?.email_confirmed_at) return json({ ok: true, message: GENERIC_RESET_MESSAGE });
      const { data: profile } = await admin
        .from('profiles')
        .select('phone,country_code,phone_verified')
        .eq('id', user.id)
        .maybeSingle();
      const rawPhone = profile?.phone_verified ? String(profile.phone || '') : '';
      if (!rawPhone) return json({ ok: true, message: GENERIC_RESET_MESSAGE });
      try {
        phone = normalizePhone(rawPhone);
      } catch {
        return json({ ok: true, message: GENERIC_RESET_MESSAGE });
      }
    }

    const { count, error: countError } = await admin
      .from('auth_phone_otps')
      .select('id', { count: 'exact', head: true })
      .eq('email', email)
      .eq('purpose', purpose)
      .gte('created_at', new Date(Date.now() - 10 * 60_000).toISOString());
    if (countError) throw countError;
    if ((count || 0) >= 4) {
      return json({ error: 'Too many codes requested. Try again in 10 minutes.' }, 429);
    }

    const code = createOtp();
    await admin
      .from('auth_phone_otps')
      .update({ consumed_at: new Date().toISOString() })
      .eq('email', email)
      .eq('purpose', purpose)
      .is('consumed_at', null);

    const { error: insertError } = await admin.from('auth_phone_otps').insert({
      user_id: user?.id || null,
      email,
      phone,
      purpose,
      code_hash: hashOtp(code),
      expires_at: new Date(Date.now() + OTP_TTL_MS).toISOString(),
    });
    if (insertError) throw insertError;

    try {
      await sendOtpSms(phone, code, purpose);
    } catch (smsError) {
      await admin
        .from('auth_phone_otps')
        .update({ consumed_at: new Date().toISOString() })
        .eq('email', email)
        .eq('purpose', purpose)
        .is('consumed_at', null);
      if (purpose === 'password_reset') return json({ ok: true, message: GENERIC_RESET_MESSAGE });
      throw smsError;
    }

    return json({
      ok: true,
      message: purpose === 'signup' ? 'Verification code sent by SMS.' : GENERIC_RESET_MESSAGE,
    });
  } catch (error) {
    const message = sanitizeServerAuthError(
      error,
      'Could not send your verification code right now. Please try again.'
    );
    const isClientError =
      /valid phone|password with|valid email|account already|signup is already/i.test(message);
    return json({ error: message }, isClientError ? 400 : 500);
  }
}
