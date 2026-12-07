import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';

const REQUIRED_ENGINE = 'mediapipe_face_landmarker';
const REQUIRED_VERIFIER_VERSION = 2;
const REQUIRED_LANDMARKS = 478;
const EPHEMERAL_VERIFY_SECRET = randomBytes(32).toString('hex');
const usedChallengeNonces = new Map<string, number>();

type PoseStep = 'center' | 'turnLeft' | 'turnRight' | 'smile';

function getVerifySigningSecret(): string {
  return (
    process.env.VIDEO_VERIFY_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    EPHEMERAL_VERIFY_SECRET
  );
}

function signChallengePayload(payloadB64: string): string {
  return createHmac('sha256', getVerifySigningSecret()).update(payloadB64).digest('base64url');
}

function verifyChallengeToken(
  token: string,
  expectedUserId: string
): { nonce: string; poseOrder: PoseStep[]; issuedAt: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = signChallengePayload(payloadB64);
  const a = Buffer.from(expectedSig, 'utf8');
  const b = Buffer.from(sigB64, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: string;
      nonce?: string;
      issuedAt?: number;
      expiresAt?: number;
      poseOrder?: PoseStep[];
    };
    const now = Date.now();
    if (
      parsed.sub !== expectedUserId ||
      typeof parsed.nonce !== 'string' ||
      !/^[a-f0-9]{32}$/.test(parsed.nonce) ||
      typeof parsed.issuedAt !== 'number' ||
      typeof parsed.expiresAt !== 'number' ||
      now > parsed.expiresAt ||
      !Array.isArray(parsed.poseOrder) ||
      parsed.poseOrder.length !== 4
    ) {
      return null;
    }
    const existing = usedChallengeNonces.get(parsed.nonce);
    if (existing && existing > now) return null;
    return {
      nonce: parsed.nonce,
      poseOrder: parsed.poseOrder,
      issuedAt: parsed.issuedAt,
    };
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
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

  const limit = checkRateLimit(`verify-challenge:${user.id}:${getClientIp(request.headers)}`, 20, 10 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many verification attempts. Please wait a few minutes.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  const turnLeftFirst = randomBytes(1)[0] >= 128;
  const poseOrder: PoseStep[] = turnLeftFirst
    ? ['center', 'turnLeft', 'turnRight', 'smile']
    : ['center', 'turnRight', 'turnLeft', 'smile'];
  const issuedAt = Date.now();
  const expiresAt = issuedAt + 180_000;
  const nonce = randomBytes(16).toString('hex');
  const payloadB64 = Buffer.from(
    JSON.stringify({ sub: user.id, nonce, issuedAt, expiresAt, poseOrder }),
    'utf8'
  ).toString('base64url');
  const challengeToken = `${payloadB64}.${signChallengePayload(payloadB64)}`;

  return NextResponse.json(
    { challengeToken, poseOrder, expiresAt },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}

type VerificationPayload = {
  challengeToken?: string;
  poseOrder?: string[];
  startedAt?: number;
  durationMs?: number;
  framesSampled?: number;
  lightingScore?: number;
  sharpnessScore?: number;
  facePresenceScore?: number;
  motionLeftScore?: number;
  motionRightScore?: number;
  smileScore?: number;
  baselineSmile?: number;
  smileDelta?: number;
  blinkScore?: number;
  frameVariance?: number;
  usedFaceDetector?: boolean;
  detectorEngine?: string;
  verifierVersion?: number;
  landmarkCount?: number;
  validFaceFrames?: number;
  acceptedStepFrames?: number;
  faceFramesRatio?: number;
  irisFramesRatio?: number;
  centeredYawDeg?: number;
  leftYawDeg?: number;
  rightYawDeg?: number;
  yawSweepDeg?: number;
  noseDepthScore?: number;
  cheekDepthSwing?: number;
  geometryContinuity?: number;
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

function clampRange(value: unknown, min: number, max: number, decimals = 3): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < min || value > max) return null;
  return Number(value.toFixed(decimals));
}

function clampInt(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  if (rounded < min || rounded > max) return null;
  return rounded;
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

  const verifyLimit = checkRateLimit(`verify-submit:${user.id}:${getClientIp(request.headers)}`, 12, 10 * 60_000);
  if (!verifyLimit.allowed) {
    return NextResponse.json(
      { verified: false, reason: 'Too many verification attempts. Please wait a few minutes and retry.' },
      { status: 429, headers: { 'Retry-After': String(verifyLimit.retryAfterSeconds) } }
    );
  }

  let body: VerificationPayload;
  try {
    body = (await request.json()) as VerificationPayload;
  } catch {
    return NextResponse.json({ error: 'Invalid verification payload.' }, { status: 400 });
  }

  const challenge = typeof body.challengeToken === 'string'
    ? verifyChallengeToken(body.challengeToken.trim(), user.id)
    : null;
  if (!challenge) {
    return NextResponse.json(
      { verified: false, reason: 'Verification challenge expired or invalid. Please start a fresh live check.' },
      { status: 422 }
    );
  }
  const submittedOrder = Array.isArray(body.poseOrder) ? body.poseOrder : [];
  if (
    submittedOrder.length !== 4 ||
    submittedOrder.some((step, idx) => step !== challenge.poseOrder[idx])
  ) {
    return NextResponse.json(
      { verified: false, reason: 'Pose sequence did not match the issued live check. Please retry.' },
      { status: 422 }
    );
  }

  const nowTs = Date.now();
  if (usedChallengeNonces.size > 2000) {
    for (const [k, exp] of usedChallengeNonces.entries()) {
      if (exp <= nowTs) usedChallengeNonces.delete(k);
    }
  }
  usedChallengeNonces.set(challenge.nonce, nowTs + 300_000);

  const startedAt = typeof body.startedAt === 'number' && Number.isFinite(body.startedAt) ? body.startedAt : 0;
  const durationMs = clampInt(body.durationMs, 0, 600_000);
  const framesSampled = clampInt(body.framesSampled, 0, 5000);
  const lightingScore = clampUnit(body.lightingScore);
  const sharpnessScore = clampUnit(body.sharpnessScore);
  const facePresenceScore = clampUnit(body.facePresenceScore);
  const motionLeftScore = clampUnit(body.motionLeftScore);
  const motionRightScore = clampUnit(body.motionRightScore);
  const smileScore = clampUnit(body.smileScore);
  const baselineSmile = clampUnit(body.baselineSmile);
  const blinkScore = body.blinkScore === undefined ? 0 : clampUnit(body.blinkScore);
  const frameVariance = clampUnit(body.frameVariance);
  const usedFaceDetector = body.usedFaceDetector === true;
  const detectorEngine = typeof body.detectorEngine === 'string' ? body.detectorEngine.trim() : '';
  const verifierVersion = clampInt(body.verifierVersion, 1, 20);
  const landmarkCount = clampInt(body.landmarkCount, 0, 2000);
  const validFaceFrames = clampInt(body.validFaceFrames, 0, 5000);
  const acceptedStepFrames = clampInt(body.acceptedStepFrames, 0, 5000);
  const faceFramesRatio = clampUnit(body.faceFramesRatio);
  const irisFramesRatio = clampUnit(body.irisFramesRatio);
  const centeredYawDeg = clampRange(body.centeredYawDeg, -90, 90, 2);
  const leftYawDeg = clampRange(body.leftYawDeg, -90, 90, 2);
  const rightYawDeg = clampRange(body.rightYawDeg, -90, 90, 2);
  const noseDepthScore = clampRange(body.noseDepthScore, 0, 1, 4);
  const cheekDepthSwing = clampRange(body.cheekDepthSwing, 0, 1, 4);
  const geometryContinuity = clampUnit(body.geometryContinuity);
  const frameHash = typeof body.frameHash === 'string' ? body.frameHash.trim().toLowerCase() : '';
  const challenges = body.challenges && typeof body.challenges === 'object' ? body.challenges : null;

  if (
    durationMs === null ||
    framesSampled === null ||
    lightingScore === null ||
    sharpnessScore === null ||
    facePresenceScore === null ||
    motionLeftScore === null ||
    motionRightScore === null ||
    smileScore === null ||
    baselineSmile === null ||
    blinkScore === null ||
    frameVariance === null ||
    verifierVersion === null ||
    landmarkCount === null ||
    validFaceFrames === null ||
    acceptedStepFrames === null ||
    faceFramesRatio === null ||
    irisFramesRatio === null ||
    centeredYawDeg === null ||
    leftYawDeg === null ||
    rightYawDeg === null ||
    noseDepthScore === null ||
    cheekDepthSwing === null ||
    geometryContinuity === null ||
    !challenges ||
    !/^[a-f0-9]{64}$/.test(frameHash)
  ) {
    return NextResponse.json(
      { verified: false, reason: 'Incomplete 3D face verification data. Please run the live check again.' },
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

  // Recompute key deltas strictly on the server rather than trusting client deltas
  const yawSweepDeg = Number((rightYawDeg - leftYawDeg).toFixed(2));
  const smileDelta = Number(Math.max(0, smileScore - baselineSmile).toFixed(4));

  const yawScore = Math.min(1, Math.max(0, yawSweepDeg / 44));
  const exprScore = Math.min(1, smileScore * 0.55 + Math.min(1, smileDelta / 0.35) * 0.45);
  const depthScore = Math.min(
    1,
    Math.min(1, noseDepthScore / 0.08) * 0.65 + Math.min(1, cheekDepthSwing / 0.12) * 0.35
  );
  const motionScore = Number(
    Math.min(1, yawScore * 0.48 + exprScore * 0.34 + frameVariance * 0.18).toFixed(4)
  );

  const livenessScore = Number(
    Math.min(
      1,
      lightingScore * 0.12 +
        sharpnessScore * 0.1 +
        facePresenceScore * 0.2 +
        geometryContinuity * 0.16 +
        depthScore * 0.12 +
        motionScore * 0.3
    ).toFixed(3)
  );

  // Strict server-side fail-closed gates: never approve non-human, flat, or heuristic checks
  let failureReason: string | null = null;
  if (!usedFaceDetector || detectorEngine !== REQUIRED_ENGINE || verifierVersion < REQUIRED_VERIFIER_VERSION) {
    failureReason = 'A verified 3D human face scan is required. Please refresh and retry.';
  } else if (landmarkCount < REQUIRED_LANDMARKS) {
    failureReason = 'Complete 478-point human face and eye landmarks were not detected. Place your face inside the oval.';
  } else if (durationMs < 2500 || durationMs > 120_000) {
    failureReason = 'Recording was too brief or timed out. Follow each prompt at a natural pace.';
  } else if (
    framesSampled < 20 ||
    validFaceFrames < 20 ||
    acceptedStepFrames < 20 ||
    validFaceFrames > framesSampled ||
    acceptedStepFrames > validFaceFrames
  ) {
    failureReason = 'Keep your face clearly visible inside the oval through all four steps.';
  } else if (faceFramesRatio < 0.48) {
    failureReason = 'Your face left the frame too often during the check. Stay centered and retry.';
  } else if (irisFramesRatio < 0.65) {
    failureReason = 'Both eyes must remain clearly visible. Remove sunglasses or obstructions and retry.';
  } else if (!centered || !turnLeft || !turnRight || !smileHold) {
    failureReason = 'Please finish all guided poses: center face, turn left, turn right, and smile.';
  } else if (Math.abs(centeredYawDeg) > 13) {
    failureReason = 'Start by looking straight ahead at the camera.';
  } else if (leftYawDeg > -13 || rightYawDeg < 13 || yawSweepDeg < 28) {
    failureReason = 'Head turns were too small. Clearly turn left and right when prompted.';
  } else if (baselineSmile > 0.38) {
    failureReason = 'Keep a relaxed neutral expression during the first centering step.';
  } else if (smileScore < 0.38 || smileDelta < 0.18) {
    failureReason = 'Smile change was too small to confirm live expression. Give a clear natural smile.';
  } else if (noseDepthScore < 0.018 || cheekDepthSwing < 0.035) {
    failureReason = 'Could not confirm a real 3D human head turning. Flat images, screens, or objects cannot be verified.';
  } else if (geometryContinuity < 0.7) {
    failureReason = 'Face consistency changed during the check. Only one person should stay in frame.';
  } else if (lightingScore < 0.42) {
    failureReason = 'Lighting was too dim or harsh. Move to brighter, even light and retry.';
  } else if (sharpnessScore < 0.25) {
    failureReason = 'Video appeared too blurry or covered. Clean your front lens and retry.';
  } else if (frameVariance < 0.04 || motionScore < 0.42) {
    failureReason = 'Not enough natural live movement detected. Static photos cannot be verified.';
  } else if (livenessScore < 0.7) {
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
    baselineSmile,
    smileDelta,
    blinkScore,
    frameVariance,
    motionScore,
    framesSampled,
    validFaceFrames,
    acceptedStepFrames,
    faceFramesRatio,
    irisFramesRatio,
    centeredYawDeg,
    leftYawDeg,
    rightYawDeg,
    yawSweepDeg,
    noseDepthScore,
    cheekDepthSwing,
    geometryContinuity,
    landmarkCount,
    usedFaceDetector,
    detectorEngine,
    verifierVersion,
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

  // Fail closed when the database verification RPC has not been applied yet
  const isMissingRpc =
    rpcError?.code === 'PGRST202' ||
    rpcError?.code === '42883' ||
    /could not find the function.*complete_video_verification/i.test(rpcError?.message ?? '');

  if (isMissingRpc) {
    return NextResponse.json(
      {
        verified: false,
        reason: 'Video verification database setup is pending. Please apply the latest verification migration and try again.',
      },
      { status: 503 }
    );
  }

  const safeMessage =
    rpcError?.message && /too many|duplicate|authentication|duration|pose|human face|landmark/i.test(rpcError.message)
      ? rpcError.message
      : 'Could not complete verification right now. Please try again.';
  return NextResponse.json({ verified: false, reason: safeMessage }, { status: 422 });
}
