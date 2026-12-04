import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

type VerificationPayload = {
  startedAt?: number;
  durationMs?: number;
  framesSampled?: number;
  lightingScore?: number;
  sharpnessScore?: number;
  facePresenceScore?: number;
  motionLeftScore?: number;
  motionRightScore?: number;
  smileScore?: number;
  frameVariance?: number;
  usedFaceDetector?: boolean;
  frameHash?: string;
  challenges?: {
    centered?: boolean;
    turnLeft?: boolean;
    turnRight?: boolean;
    smileHold?: boolean;
  };
};

function clampUnit(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < 0 || value > 1) return null;
  return Number(value.toFixed(4));
}

export async function POST(request: NextRequest) {
  const authorization = request.headers.get('authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    return NextResponse.json({ error: 'Verification service is not configured.' }, { status: 503 });
  }

  const supabase = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser(token);
  if (authError || !user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }

  let body: VerificationPayload;
  try {
    body = (await request.json()) as VerificationPayload;
  } catch {
    return NextResponse.json({ error: 'Invalid verification payload.' }, { status: 400 });
  }

  const startedAt = typeof body.startedAt === 'number' && Number.isFinite(body.startedAt) ? body.startedAt : 0;
  const durationMs = typeof body.durationMs === 'number' && Number.isFinite(body.durationMs) ? Math.round(body.durationMs) : 0;
  const framesSampled = typeof body.framesSampled === 'number' && Number.isFinite(body.framesSampled) ? Math.round(body.framesSampled) : 0;
  const lightingScore = clampUnit(body.lightingScore);
  const sharpnessScore = clampUnit(body.sharpnessScore);
  const facePresenceScore = clampUnit(body.facePresenceScore);
  const motionLeftScore = clampUnit(body.motionLeftScore);
  const motionRightScore = clampUnit(body.motionRightScore);
  const smileScore = clampUnit(body.smileScore);
  const frameVariance = clampUnit(body.frameVariance);
  const frameHash = typeof body.frameHash === 'string' ? body.frameHash.trim().toLowerCase() : '';
  const challenges = body.challenges && typeof body.challenges === 'object' ? body.challenges : null;

  if (
    lightingScore === null ||
    sharpnessScore === null ||
    facePresenceScore === null ||
    motionLeftScore === null ||
    motionRightScore === null ||
    smileScore === null ||
    frameVariance === null ||
    !challenges ||
    !/^[a-f0-9]{64}$/.test(frameHash)
  ) {
    return NextResponse.json(
      { verified: false, reason: 'Incomplete verification data. Please run the live camera check again.' },
      { status: 400 }
    );
  }

  const now = Date.now();
  if (startedAt <= 0 || Math.abs(now - startedAt) > 180_000) {
    return NextResponse.json(
      { verified: false, reason: 'This verification session expired. Please record a fresh check.' },
      { status: 422 }
    );
  }

  const centered = challenges.centered === true;
  const turnLeft = challenges.turnLeft === true;
  const turnRight = challenges.turnRight === true;
  const smileHold = challenges.smileHold === true;

  const motionScore = Number(
    Math.min(1, motionLeftScore * 0.36 + motionRightScore * 0.36 + smileScore * 0.16 + frameVariance * 0.12).toFixed(4)
  );

  const livenessScore = Number(
    Math.min(
      1,
      lightingScore * 0.16 +
        sharpnessScore * 0.14 +
        facePresenceScore * 0.24 +
        motionScore * 0.46
    ).toFixed(3)
  );

  // Server-side automated checks before calling database RPC
  let failureReason: string | null = null;
  if (durationMs < 2500 || durationMs > 120_000) {
    failureReason = 'Recording was too brief or timed out. Follow each prompt at a natural pace.';
  } else if (framesSampled < 12) {
    failureReason = 'Too few live camera frames were captured. Keep your camera active and try again.';
  } else if (!centered || !turnLeft || !turnRight || !smileHold) {
    failureReason = 'Please finish all guided poses: center face, turn left, turn right, and smile.';
  } else if (lightingScore < 0.42) {
    failureReason = 'Lighting was too dim or harsh. Move to brighter, even light and retry.';
  } else if (sharpnessScore < 0.25) {
    failureReason = 'Video appeared too blurry or covered. Clean your front lens and retry.';
  } else if (facePresenceScore < 0.45) {
    failureReason = 'Could not clearly detect your face inside the oval guide. Center yourself and retry.';
  } else if (frameVariance < 0.12 || motionScore < 0.42) {
    failureReason = 'Not enough natural live movement detected. Static photos cannot be verified.';
  } else if (livenessScore < 0.68) {
    failureReason = 'Automatic verification score was too low. Please repeat the check slowly.';
  }

  const challengeSummary = {
    centered,
    turnLeft,
    turnRight,
    smileHold,
    lightingScore,
    sharpnessScore,
    facePresenceScore,
    motionLeftScore,
    motionRightScore,
    smileScore,
    frameVariance,
    motionScore,
    framesSampled,
    usedFaceDetector: Boolean(body.usedFaceDetector),
  };

  if (failureReason) {
    return NextResponse.json(
      {
        verified: false,
        status: 'rejected',
        livenessScore,
        reason: failureReason,
      },
      { status: 422 }
    );
  }

  const { data: rpcData, error: rpcError } = await supabase.rpc('complete_video_verification', {
    p_liveness_score: livenessScore,
    p_challenge_summary: challengeSummary,
    p_frame_hash: frameHash,
    p_duration_ms: durationMs,
  });

  if (!rpcError && rpcData && typeof rpcData === 'object') {
    const result = rpcData as {
      verified?: boolean;
      status?: string;
      verified_at?: string;
      liveness_score?: number;
      reason?: string;
    };
    return NextResponse.json(
      {
        verified: Boolean(result.verified),
        status: result.status ?? (result.verified ? 'verified' : 'rejected'),
        verifiedAt: result.verified_at ?? new Date().toISOString(),
        livenessScore: result.liveness_score ?? livenessScore,
        reason: result.reason,
      },
      { status: result.verified ? 200 : 422 }
    );
  }

  // Graceful fallback if the new SQL migration hasn't been applied on Supabase yet
  const isMissingRpc =
    rpcError?.code === 'PGRST202' ||
    rpcError?.code === '42883' ||
    /could not find the function.*complete_video_verification/i.test(rpcError?.message ?? '');

  if (isMissingRpc) {
    const verifiedAt = new Date().toISOString();
    const { data: existingSettings } = await supabase
      .from('member_settings')
      .select('profile_extras')
      .eq('user_id', user.id)
      .maybeSingle();

    const currentExtras =
      existingSettings?.profile_extras && typeof existingSettings.profile_extras === 'object'
        ? (existingSettings.profile_extras as Record<string, unknown>)
        : {};

    const nextExtras = {
      ...currentExtras,
      isVerified: true,
      verifiedAt,
    };

    const { data: updatedRow, error: updateErr } = await supabase
      .from('member_settings')
      .update({ profile_extras: nextExtras })
      .eq('user_id', user.id)
      .select('user_id')
      .maybeSingle();

    if (updateErr) {
      return NextResponse.json({ error: 'Could not save verification status.' }, { status: 500 });
    }
    if (!updatedRow) {
      const { error: insertErr } = await supabase
        .from('member_settings')
        .insert({ user_id: user.id, profile_extras: nextExtras });
      if (insertErr) {
        return NextResponse.json({ error: 'Could not save verification status.' }, { status: 500 });
      }
    }

    return NextResponse.json({
      verified: true,
      status: 'verified',
      verifiedAt,
      livenessScore,
      migrationPending: true,
    });
  }

  const safeMessage =
    rpcError?.message && /too many|duplicate|authentication|duration|pose/i.test(rpcError.message)
      ? rpcError.message
      : 'Could not complete verification right now. Please try again.';
  return NextResponse.json({ verified: false, reason: safeMessage }, { status: 422 });
}
