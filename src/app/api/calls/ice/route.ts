import { createHmac } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';

const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  {
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun2.l.google.com:19302',
      'stun:stun.cloudflare.com:3478',
    ],
  },
];

function isValidHttpsEndpoint(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2[0-9]|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const authorization = request.headers.get('authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !anonKey) {
    return NextResponse.json(
      { iceServers: DEFAULT_STUN_SERVERS, hasTurnRelay: false, iceCandidatePoolSize: 4 },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const authClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser(token);
  if (authError || !user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }

  const ip = getClientIp(request.headers);
  const limit = checkRateLimit(`ice:${user.id}:${ip}`, 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many call setup requests.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  const iceServers: RTCIceServer[] = [...DEFAULT_STUN_SERVERS];
  let hasTurnRelay = false;

  const turnUrls = (process.env.TURN_URLS ?? '')
    .split(',')
    .map(v => v.trim())
    .filter(Boolean);
  const turnSecret = process.env.TURN_SHARED_SECRET?.trim();
  const turnUsername = process.env.TURN_USERNAME?.trim();
  const turnCredential = process.env.TURN_CREDENTIAL?.trim();

  if (turnUrls.length > 0) {
    if (turnSecret) {
      // Ephemeral coturn/REST HMAC credential valid for 1 hour
      const expiry = Math.floor(Date.now() / 1000) + 3600;
      const username = `${expiry}:${user.id.slice(0, 16)}`;
      const credential = createHmac('sha1', turnSecret).update(username).digest('base64');
      iceServers.push({ urls: turnUrls, username, credential });
      hasTurnRelay = true;
    } else if (turnUsername && turnCredential) {
      iceServers.push({ urls: turnUrls, username: turnUsername, credential: turnCredential });
      hasTurnRelay = true;
    }
  }

  // Optional external TURN REST provider (e.g., Metered / Cloudflare Calls) configured solely via env
  const turnRestUrl = process.env.TURN_REST_URL?.trim();
  const turnRestKey = process.env.TURN_REST_KEY?.trim();
  if (!hasTurnRelay && turnRestUrl && isValidHttpsEndpoint(turnRestUrl)) {
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (turnRestKey) headers.Authorization = `Bearer ${turnRestKey}`;
      const res = await fetch(turnRestUrl, {
        method: 'GET',
        headers,
        cache: 'no-store',
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const raw = (await res.json()) as unknown;
        const list = Array.isArray(raw)
          ? raw
          : raw && typeof raw === 'object' && Array.isArray((raw as { iceServers?: unknown[] }).iceServers)
            ? (raw as { iceServers: unknown[] }).iceServers
            : [];
        for (const item of list) {
          if (item && typeof item === 'object' && 'urls' in item) {
            const server = item as RTCIceServer;
            iceServers.push(server);
            const urlText = Array.isArray(server.urls) ? server.urls.join(',') : String(server.urls);
            if (/turns?:/i.test(urlText)) hasTurnRelay = true;
          }
        }
      }
    } catch {
      // Fall back cleanly to redundant STUN servers without breaking call startup
    }
  }

  return NextResponse.json(
    {
      iceServers,
      hasTurnRelay,
      iceCandidatePoolSize: hasTurnRelay ? 6 : 4,
    },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
