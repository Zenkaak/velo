import { NextRequest, NextResponse } from 'next/server';
import {
  getAdminClient,
  getSmsOtpConfigStatus,
  otpMatches,
  sanitizeServerAuthError,
} from '@/lib/server/auth-otp';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_OTP_ATTEMPTS = 5;

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const ipLimit = checkRateLimit(`auth-otp-verify-ip:${ip}`, 12, 10 * 60_000);
  if (!ipLimit.allowed) {
    return json({ error: 'Too many verification attempts. Please wait a few minutes.' }, 429);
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
    const code = String(body.code || '').trim();
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (
      !['signup', 'password_reset'].includes(purpose) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 320 ||
      !/^\d{6}$/.test(code)
    ) {
      return json({ error: 'Enter a valid email and 6-digit verification code.' }, 400);
    }

    if (purpose === 'password_reset' && (newPassword.length < 8 || newPassword.length > 128)) {
      return json({ error: 'Use a new password with at least 8 characters.' }, 400);
    }

    const emailLimit = checkRateLimit(`auth-otp-verify-email:${email}:${purpose}`, 6, 10 * 60_000);
    if (!emailLimit.allowed) {
      return json({ error: 'Too many incorrect attempts. Request a new code to continue.' }, 429);
    }

    if (!getSmsOtpConfigStatus().hasAdmin) {
      return json(
        {
          error: 'SMS verification is not configured on this server.',
          code: 'SMS_OTP_UNAVAILABLE',
        },
        422
      );
    }

    const admin = getAdminClient();
    const { data: otpRow, error: lookupError } = await admin
      .from('auth_phone_otps')
      .select('id, user_id, phone, code_hash, attempts, expires_at')
      .eq('email', email)
      .eq('purpose', purpose)
      .is('consumed_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lookupError) {
      console.error('[VELO OTP] Verification lookup failed', lookupError.message);
      return json({ error: 'Could not verify your code right now. Please try again.' }, 500);
    }

    if (!otpRow || new Date(otpRow.expires_at).getTime() < Date.now()) {
      return json({ error: 'Your verification code expired. Request a new code.' }, 400);
    }

    const priorAttempts = Number(otpRow.attempts || 0);
    if (priorAttempts >= MAX_OTP_ATTEMPTS) {
      await admin
        .from('auth_phone_otps')
        .update({ consumed_at: new Date().toISOString() })
        .eq('id', otpRow.id)
        .is('consumed_at', null);
      return json({ error: 'Too many incorrect attempts. Request a new code.' }, 400);
    }

    if (!otpMatches(code, String(otpRow.code_hash || ''))) {
      const nextAttempts = Math.min(MAX_OTP_ATTEMPTS, priorAttempts + 1);
      await admin
        .from('auth_phone_otps')
        .update({
          attempts: nextAttempts,
          ...(nextAttempts >= MAX_OTP_ATTEMPTS ? { consumed_at: new Date().toISOString() } : {}),
        })
        .eq('id', otpRow.id)
        .is('consumed_at', null);
      return json(
        {
          error:
            nextAttempts >= MAX_OTP_ATTEMPTS
              ? 'Too many incorrect attempts. Request a new code.'
              : 'Incorrect 6-digit verification code.',
        },
        400
      );
    }

    const nowIso = new Date().toISOString();
    const { data: consumedRow, error: consumeError } = await admin
      .from('auth_phone_otps')
      .update({ consumed_at: nowIso })
      .eq('id', otpRow.id)
      .is('consumed_at', null)
      .select('id')
      .maybeSingle();

    if (consumeError) {
      throw consumeError;
    }
    if (!consumedRow) {
      return json({ error: 'This verification code has already been used. Request a new code.' }, 400);
    }

    if (purpose === 'signup') {
      if (!otpRow.user_id) {
        return json({ error: 'Pending signup account was not found. Start again.' }, 400);
      }

      const { data: userLookup, error: getUserError } = await admin.auth.admin.getUserById(
        otpRow.user_id
      );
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

      return json({ ok: true, message: 'Phone verified. Signing you in…' });
    }

    // Complete password reset once the single-use OTP has been verified and consumed.
    if (!otpRow.user_id) {
      return json({ error: 'Account recovery record was not found. Request a new code.' }, 400);
    }

    const { error: passwordUpdateError } = await admin.auth.admin.updateUserById(otpRow.user_id, {
      password: newPassword,
    });

    if (passwordUpdateError) {
      console.error('[VELO OTP] Password reset update failed', passwordUpdateError.message);
      return json(
        { error: 'Verified your code, but could not update your password. Please try again.' },
        500
      );
    }

    return json({ ok: true, message: 'Password updated. You can sign in now.' });
  } catch (error) {
    console.error('[VELO OTP] Verify error', error);
    const message = sanitizeServerAuthError(
      error,
      'Could not complete verification right now. Please try again.'
    );
    return json({ error: message }, 500);
  }
}
