import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';

type GiphyItem = {
  id: string;
  title?: string;
  images?: {
    fixed_width?: { url?: string; width?: string; height?: string };
    fixed_width_small?: { url?: string; width?: string; height?: string };
  };
};

function isSafeHttpsUrl(raw?: string): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const authorization = request.headers.get('authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.json({ enabled: false, results: [] });
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) {
    return NextResponse.json({ error: 'Invalid session.' }, { status: 401 });
  }

  const limit = checkRateLimit(`gifs:${user.id}:${getClientIp(request.headers)}`, 40, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many GIF searches. Slow down for a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  const apiKey = process.env.GIPHY_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({ enabled: false, results: [] });
  }

  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 60);
  const endpoint = q ? 'https://api.giphy.com/v1/gifs/search' : 'https://api.giphy.com/v1/gifs/trending';
  const params = new URLSearchParams({
    api_key: apiKey,
    limit: '12',
    rating: 'pg-13',
  });
  if (q) params.set('q', q);

  try {
    const upstream = await fetch(`${endpoint}?${params.toString()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!upstream.ok) {
      return NextResponse.json({ enabled: true, results: [] });
    }
    const payload = (await upstream.json()) as { data?: GiphyItem[] };
    const results = (payload.data ?? [])
      .map(item => {
        const url = item.images?.fixed_width?.url || item.images?.fixed_width_small?.url;
        if (!isSafeHttpsUrl(url)) return null;
        return {
          id: item.id,
          title: (item.title ?? 'GIF').slice(0, 60),
          url,
        };
      })
      .filter((item): item is { id: string; title: string; url: string } => Boolean(item));

    return NextResponse.json({ enabled: true, results });
  } catch {
    return NextResponse.json({ enabled: true, results: [] });
  }
}
