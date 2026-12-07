import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient, normalizePhone, otpMatches } from '@/lib/server/auth-otp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function findUserByEmail(admin: ReturnType<typeof getAdminClient>, email: string) {
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw error;
    const user = data.users.find(item => item.email?.toLowerCase() === email);
    if (user) return user;
    if (data.users.length < 1000) break;
  }
  return null;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const purpose = body?.purpose as 'signup' | 'password_reset';
    const email = String(body?.email || '').trim().toLowerCase();
    const code = String(body?.code || '').trim();
    if (!['signup', 'password_reset'].includes(purpose) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(code)) {
      return json({ error: 'Enter your email and the 6-digit SMS code.' }, 400);
    }
    if (purpose === 'password_reset' && (String(body?.newPassword || '').length < 8 || String(body?.newPassword || '').length > 128)) {
      return json({ error: 'Your new password must contain at least 8 characters.' }, 400);
    }
    const admin = getAdminClient();
    const { data: challenge, error: challengeError } = await admin.from('auth_phone_otps')
      .select('id,user_id,email,phone,purpose,code_hash,expires_at,attempts')
      .eq('email', email).eq('purpose', purpose).is('consumed_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (challengeError) throw challengeError;
    if (!challenge) return json({ error: 'The code is invalid or expired. Request a new one.' }, 400);
    if (challenge.attempts >= 5) return json({ error: 'The code is invalid or expired. Request a new one.' }, 400);
    if (!otpMatches(code, challenge.code_hash)) {
      await admin.from('auth_phone_otps').update({ attempts: challenge.attempts + 1 }).eq('id', challenge.id);
      return json({ error: 'The code is invalid or expired. Request a new one.' }, 400);
    }

    const user = await findUserByEmail(admin, email);
    if (!user || (challenge.user_id && challenge.user_id !== user.id)) return json({ error: 'The code is invalid or expired. Request a new one.' }, 400);
    const { error: consumeError } = await admin.from('auth_phone_otps').update({ consumed_at: new Date().toISOString() })
      .eq('id', challenge.id).is('consumed_at', null);
    if (consumeError) throw consumeError;

    if (purpose === 'signup') {
      const phone = normalizePhone(challenge.phone);
      const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
        email_confirm: true,
        user_metadata: { ...user.user_metadata, phone, phone_verified: true, phone_verified_at: new Date().toISOString() },
      });
      if (updateError) throw updateError;
      const { error: profileError } = await admin.from('profiles').upsert({
        id: user.id, country_code: String(user.user_metadata?.country_code || 'KE'),
        phone, phone_verified: true,
      }, { onConflict: 'id' });
      if (profileError) throw profileError;
      return json({ ok: true, message: 'Phone verified. Your account is ready. Sign in to continue.' });
    }

    const { error: passwordError } = await admin.auth.admin.updateUserById(user.id, { password: String(body.newPassword) });
    if (passwordError) throw passwordError;
    return json({ ok: true, message: 'Your password has been reset. You can now sign in.' });
  } catch (error) {
    console.error('[VELO OTP] Verification failed', error instanceof Error ? error.message : 'unknown error');
    return json({ error: error instanceof Error ? error.message : 'Could not verify code. Please try again.' }, 500);
  }
}
