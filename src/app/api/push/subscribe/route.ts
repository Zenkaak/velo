import { NextRequest, NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

function getBearerToken(request: NextRequest): string {
  const authorization = request.headers.get('authorization') ?? '';
  return authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
}

function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
  return { url, anonKey, serviceKey };
}

function createAuthClient(url: string, anonKey: string, token: string) {
  return createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getMissingPushEnv(): string[] {
  const missing: string[] = [];
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) missing.push('NEXT_PUBLIC_SUPABASE_URL');
  if (!process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()) {
    missing.push('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  }
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim()) missing.push('NEXT_PUBLIC_VAPID_PUBLIC_KEY');
  if (!process.env.VAPID_PRIVATE_KEY?.trim()) missing.push('VAPID_PRIVATE_KEY');
  if (!process.env.VAPID_SUBJECT?.trim()) missing.push('VAPID_SUBJECT');
  return missing;
}

function endpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).hostname;
  } catch {
    return 'unknown';
  }
}

async function ensurePushAlertsEnabled(dbClient: SupabaseClient, userId: string) {
  try {
    const { data: existingRow } = await dbClient
      .from('member_settings')
      .select('settings')
      .eq('user_id', userId)
      .maybeSingle();
    const currentSettings =
      existingRow?.settings && typeof existingRow.settings === 'object'
        ? (existingRow.settings as Record<string, unknown>)
        : {};
    if (currentSettings.pushAlerts === false) {
      await dbClient.from('member_settings').upsert(
        {
          user_id: userId,
          settings: { ...currentSettings, pushAlerts: true },
        },
        { onConflict: 'user_id' }
      );
    }
  } catch {
    // Non-fatal: do not block device subscription registration
  }
}

export async function GET(request: NextRequest) {
  const token = getBearerToken(request);
  if (!token) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { url, anonKey, serviceKey } = getSupabaseConfig();
  if (!url || !anonKey) {
    return NextResponse.json(
      {
        error: 'Backend is not configured.',
        serverConfigured: false,
        missingConfig: getMissingPushEnv(),
      },
      { status: 503 }
    );
  }

  const authClient = createAuthClient(url, anonKey, token);
  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser(token);
  if (authError || !user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }

  const dbClient = serviceKey
    ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    : authClient;

  const [{ data: rows, error: listError }, { data: settingsRow }] = await Promise.all([
    dbClient
      .from('push_subscriptions')
      .select('endpoint, created_at')
      .eq('user_id', user.id),
    dbClient.from('member_settings').select('settings').eq('user_id', user.id).maybeSingle(),
  ]);

  if (listError) {
    console.error('[VELO Push Subscribe] Failed to read subscriptions:', {
      userId: user.id,
      code: listError.code,
      message: listError.message,
    });
    return NextResponse.json(
      { error: 'Could not read push subscription status.' },
      { status: 500 }
    );
  }

  const missingConfig = getMissingPushEnv();
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? '';
  const settingsObj =
    settingsRow?.settings && typeof settingsRow.settings === 'object'
      ? (settingsRow.settings as { pushAlerts?: boolean })
      : {};

  return NextResponse.json({
    ok: true,
    serverConfigured: missingConfig.length === 0,
    hasServiceRole: Boolean(serviceKey),
    missingConfig,
    vapidPublicKeyPrefix: vapidPublicKey ? vapidPublicKey.slice(0, 12) : '',
    subscriptionCount: rows?.length ?? 0,
    pushAlertsEnabled: settingsObj.pushAlerts !== false,
    devices: (rows ?? []).map(row => ({
      host: endpointHost(String(row.endpoint ?? '')),
      createdAt: row.created_at ?? null,
    })),
  });
}

export async function POST(request: NextRequest) {
  const token = getBearerToken(request);
  if (!token) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { url, anonKey, serviceKey } = getSupabaseConfig();
  if (!url || !anonKey) {
    return NextResponse.json({ error: 'Backend is not configured.' }, { status: 503 });
  }

  const authClient = createAuthClient(url, anonKey, token);
  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser(token);
  if (authError || !user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }

  let body: { endpoint?: string; p256dh?: string; auth?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid subscription payload.' }, { status: 400 });
  }

  const endpoint = String(body.endpoint ?? '').trim();
  const p256dh = String(body.p256dh ?? '').trim();
  const auth = String(body.auth ?? '').trim();

  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(endpoint);
  } catch {
    parsedUrl = null;
  }

  if (!parsedUrl || parsedUrl.protocol !== 'https:' || endpoint.length > 2048) {
    return NextResponse.json({ error: 'Invalid push endpoint URL.' }, { status: 400 });
  }
  if (p256dh.length < 16 || p256dh.length > 512 || auth.length < 8 || auth.length > 256) {
    return NextResponse.json({ error: 'Invalid push encryption keys.' }, { status: 400 });
  }

  // Prefer service role so switching accounts on the same Android device/endpoint cleanly reassigns ownership.
  if (serviceKey) {
    const adminClient = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: upsertError } = await adminClient.from('push_subscriptions').upsert(
      {
        user_id: user.id,
        endpoint,
        p256dh,
        auth,
      },
      { onConflict: 'endpoint' }
    );
    if (upsertError) {
      console.error('[VELO Push Subscribe] Admin upsert failed:', {
        userId: user.id,
        host: parsedUrl.hostname,
        code: upsertError.code,
        message: upsertError.message,
      });
      return NextResponse.json({ error: upsertError.message || 'Could not save push subscription.' }, { status: 500 });
    }
    await ensurePushAlertsEnabled(adminClient, user.id);
    return NextResponse.json({ ok: true, host: parsedUrl.hostname });
  }

  // Fallback without service role: try security-definer RPC first, then direct RLS upsert.
  const { error: rpcError } = await authClient.rpc('upsert_push_subscription', {
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
  });

  if (!rpcError) {
    await ensurePushAlertsEnabled(authClient, user.id);
    return NextResponse.json({ ok: true, host: parsedUrl.hostname });
  }

  const { error: directError } = await authClient.from('push_subscriptions').upsert(
    {
      user_id: user.id,
      endpoint,
      p256dh,
      auth,
    },
    { onConflict: 'endpoint' }
  );

  if (directError) {
    console.error('[VELO Push Subscribe] Direct upsert failed:', {
      userId: user.id,
      host: parsedUrl.hostname,
      rpcMessage: rpcError.message,
      code: directError.code,
      message: directError.message,
    });
    return NextResponse.json({ error: directError.message || 'Could not save push subscription.' }, { status: 500 });
  }

  await ensurePushAlertsEnabled(authClient, user.id);
  return NextResponse.json({ ok: true, host: parsedUrl.hostname });
}

export async function DELETE(request: NextRequest) {
  const token = getBearerToken(request);
  if (!token) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { url, anonKey, serviceKey } = getSupabaseConfig();
  if (!url || !anonKey) {
    return NextResponse.json({ error: 'Backend is not configured.' }, { status: 503 });
  }

  const authClient = createAuthClient(url, anonKey, token);
  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser(token);
  if (authError || !user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }

  let body: { endpoint?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid unsubscribe payload.' }, { status: 400 });
  }

  const endpoint = String(body.endpoint ?? '').trim();
  if (!endpoint) {
    return NextResponse.json({ error: 'Missing subscription endpoint.' }, { status: 400 });
  }

  const dbClient = serviceKey
    ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    : authClient;

  const { error: deleteError } = await dbClient
    .from('push_subscriptions')
    .delete()
    .eq('user_id', user.id)
    .eq('endpoint', endpoint);

  if (deleteError) {
    console.error('[VELO Push Subscribe] Delete failed:', {
      userId: user.id,
      host: endpointHost(endpoint),
      code: deleteError.code,
      message: deleteError.message,
    });
    return NextResponse.json({ error: 'Could not remove push subscription.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
