import { createClient } from '@supabase/supabase-js';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

export const OTP_TTL_MS = 10 * 60_000;
export const GENERIC_RESET_MESSAGE = 'If an account exists for that email, a verification code has been sent to its registered phone.';

export function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error('Authentication service is not configured.');
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function normalizePhone(input: string): string {
  let value = String(input || '').trim().replace(/[\s().-]/g, '');
  if (value.startsWith('00')) value = `+${value.slice(2)}`;
  if (value.startsWith('0')) value = `+254${value.slice(1)}`;
  if (/^254[17]\d{8}$/.test(value)) value = `+${value}`;
  if (!/^\+[1-9]\d{7,14}$/.test(value)) throw new Error('Enter a valid phone number with country code, e.g. +254712345678.');
  return value;
}

export function createOtp(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashOtp(code: string): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('Authentication service is not configured.');
  return createHmac('sha256', key).update(code).digest('hex');
}

export function otpMatches(code: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashOtp(code), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function sendOtpSms(phone: string, code: string, purpose: 'signup' | 'password_reset') {
  const token = process.env.OTS_TOKEN?.trim();
  const senderId = process.env.SMS_SENDER_ID?.trim();
  if (!token || !senderId) throw new Error('SMS service is not configured. Add OTS_TOKEN and SMS_SENDER_ID in Vercel.');
  const label = purpose === 'signup' ? 'VELO signup' : 'VELO password reset';
  const response = await fetch('https://sms.ots.co.ke/api/v3/sms/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ recipient: phone.replace(/^\\+/, ''), sender_id: senderId, type: 'plain', message: `Your ${label} code is ${code}. It expires in 10 minutes. Do not share this code.` }),
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error('[VELO SMS] Provider rejected message', { status: response.status, message: String(payload?.message || '').slice(0, 160) });
    throw new Error('We could not send your SMS right now. Check the phone number and try again.');
  }
}
