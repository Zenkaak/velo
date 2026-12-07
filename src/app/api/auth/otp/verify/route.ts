import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient, otpMatches } from '@/lib/server/auth-otp';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const ipLimit = checkRateLimit(`auth-otp-verify-ip:${ip}`, 12, 10 * 60_000);
  if (!ipLimit.allowed) {
    return json({ error: 'Too many verification attempts. Please wait a few minutes.' }, 429);
  }

  try {
    const body = await request.json();
    const purpose = body?.purpose as 'signup' | 'password_reset';
    const email = String(body?.email || '').trim().toLowerCase();
    const code = String(body?.code || '').trim();

    if (
      !['signup', 'password_reset'].includes(purpose) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !/^\d{6}$/.test(code)
    ) {
      return json({ error: 'Enter a valid email and 6-digit verification code.' }, 400);
    }

    const emailLimit = checkRateLimit(`auth-otp-verify-email:${email}:${purpose}`, 6, 10 * 60_000);
    if (!emailLimit.allowed) {
      return json({ error: 'Too many incorrect attempts. Request a new code to continue.' }, 429);
    }

    const admin = getAdminClient();
    const { data: otpRow, error: lookupError } = await admin
      .from('auth_phone_otps')
      .select('id, user_id, phone, code_hash, expires_at')
      .eq('email', email)
      .eq('purpose', purpose)
      .is('consumed_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lookupError) {
      console.error('[VELO OTP] Verification lookup failed', lookupError.message);
      return json({ error: 'Could not verify your code right now. Please try again.' }, 503);
    }

    if (!otpRow || new Date(otpRow.expires_at).getTime() < Date.now()) {
      return json({ error: 'Your verification code expired. Request a new code.' }, 400);
    }

    if (!otpMatches(code, String(otpRow.code_hash || ''))) {
      return json({ error: 'Incorrect 6-digit verification code.' }, 400);
    }

    const nowIso = new Date().toISOString();
    const { error: consumeError } = await admin
      .from('auth_phone_otps')
      .update({ consumed_at: nowIso })
      .eq('id', otpRow.id)
      .is('consumed_at', null);

    if (consumeError) {
      throw consumeError;
    }

    if (purpose === 'signup') {
      if (!otpRow.user_id) {
        return json({ error: 'Pending signup account was not found. Start again.' }, 400);
      }

      const { data: userLookup, error: getUserError } = await admin.auth.admin.getUserById(otpRow.user_id);
      if (getUserError || !userLookup?.user) {
        return json({ error: 'Pending signup account could not be loaded.' }, 400);
      }

      const existingMeta = userLookup.user.user_metadata || {};
      const countryCode = String(existingMeta.country_code || 'KE').toUpperCase();

      const { error: confirmError } = await admin.auth.admin.updateUserById(otpRow.user_id, {
        email_confirm: true,
        user_metadata: {
          ...existingMeta,
          phone: otpRow.phone,
          phone_verified: true,
          country_code: countryCode,
        },
      });

      if (confirmError) {
        console.error('[VELO OTP] Confirming signup user failed', confirmError.message);
        return json({ error: 'Verified your code, but could not activate your account.' }, 500);
      }

      const { error: profileError } = await admin.from('profiles').upsert(
        {
          id: otpRow.user_id,
          phone: otpRow.phone,
          phone_verified: true,
          country_code: countryCode,
        },
        { onConflict: 'id' }
      );

      if (profileError) {
        console.error('[VELO OTP] Saving verified phone on profile failed', profileError.message);
      }
    }

    return json({ ok: true });
  } catch (error) {
    console.error('[VELO OTP] Verify error', error);
    return json({ error: 'Could not verify your phone number. Please try again.' }, 500);
  }
}
