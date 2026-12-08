import { createClient } from '@supabase/supabase-js';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

export const OTP_TTL_MS = 10 * 60_000;
export const GENERIC_RESET_MESSAGE =
  'If an account exists for that email, a verification code has been sent to its registered phone.';

const RAW_HTML_OR_PARSE_RE = /unexpected token\s*['"]?<|<!doctype|<html\b|is not valid json/i;

export function getSmsOtpConfigStatus() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
  const token = process.env.OTS_TOKEN?.trim() || '';
  const senderId = process.env.SMS_SENDER_ID?.trim() || '';
  const hasAdmin = Boolean(url && serviceKey);
  const hasSms = Boolean(token && senderId);
  return {
    hasAdmin,
    hasSms,
    ready: hasAdmin && hasSms,
  };
}

export function sanitizeServerAuthError(error: unknown, fallback: string): string {
  const raw =
    error instanceof Error
      ? error.message.trim()
      : error && typeof error === 'object' && typeof (error as { message?: unknown }).message === 'string'
        ? String((error as { message?: unknown }).message).trim()
        : '';

  if (!raw || RAW_HTML_OR_PARSE_RE.test(raw)) {
    return fallback;
  }
  return raw;
}

export function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) throw new Error('Authentication service is not configured.');
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function normalizePhone(input: string): string {
  let value = String(input || '').trim().replace(/[\s().-]/g, '');
  if (value.startsWith('00')) value = `+${value.slice(2)}`;
  if (value.startsWith('0')) value = `+254${value.slice(1)}`;
  if (/^254[17]\d{8}$/.test(value)) value = `+${value}`;
  if (!/^\+[1-9]\d{7,14}$/.test(value)) {
    throw new Error('Enter a valid phone number with country code, e.g. +254712345678.');
  }
  return value;
}

export function createOtp(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashOtp(code: string): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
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
  if (!token || !senderId) {
    throw new Error('SMS verification is not configured on this server.');
  }
  const label = purpose === 'signup' ? 'VELO signup' : 'VELO password reset';
  const startedAt = Date.now();
  const response = await fetch('https://sms.ots.co.ke/api/v3/sms/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      recipient: phone.replace(/^\+/, ''),
      sender_id: senderId,
      type: 'plain',
      message: `Your ${label} code is ${code}. It expires in 10 minutes. Do not share this code.`,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  const providerLatencyMs = Date.now() - startedAt;
  type SmsProviderPayload = {
    status?: unknown;
    message?: unknown;
    success?: unknown;
    error?: { message?: unknown } | null;
    uid?: unknown;
    id?: unknown;
    data?: { uid?: unknown; id?: unknown } | null;
  } | null;

  let payload: SmsProviderPayload = null;
  try {
    const text = await response.text();
    const trimmed = text.trim();
    if (trimmed && !trimmed.startsWith('<')) {
      payload = JSON.parse(trimmed) as SmsProviderPayload;
    }
  } catch {
    payload = null;
  }

  const providerStatus = String(payload?.status || '').toLowerCase();
  const providerMessage = String(payload?.message || payload?.error?.message || '').slice(0, 160);
  const accepted = response.ok && (providerStatus === 'success' || payload?.success === true);

  // OTS/OpenSMS may return HTTP 200 for an application-level failure.
  // Never tell the user the OTP was sent unless the provider confirms acceptance.
  if (!accepted) {
    console.error('[VELO SMS] Provider did not accept message', {
      httpStatus: response.status,
      providerLatencyMs,
      providerStatus: providerStatus || 'missing',
      providerMessage: providerMessage || 'No provider message',
      hasData: Boolean(payload?.data),
    });
    throw new Error('The SMS provider did not accept your message. Please try again shortly.');
  }

  // Provider acceptance is not handset delivery; retain only non-sensitive diagnostics.
  console.info('[VELO SMS] Provider accepted OTP message', {
    httpStatus: response.status,
    providerLatencyMs,
    providerStatus,
    hasMessageReference: Boolean(
      payload?.data?.uid || payload?.data?.id || payload?.uid || payload?.id
    ),
  });
}
