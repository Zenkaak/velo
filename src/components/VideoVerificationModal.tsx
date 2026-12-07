'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import type { FaceLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { createClient } from '@/lib/supabase/client';
import { VeloInlineSpinner } from '@/components/VeloLoader';

type ChallengeStep = 'center' | 'turnLeft' | 'turnRight' | 'smile';
type ModalStage = 'intro' | 'requesting' | 'loadingModel' | 'scanning' | 'analyzing' | 'verified' | 'failed';
type FaceLockStatus = 'locked' | 'missing' | 'warning';

type Props = {
  open: boolean;
  alreadyVerified?: boolean;
  verifiedAt?: string;
  onClose: () => void;
  onVerified: (result: { verifiedAt: string; livenessScore: number }) => void;
};

const CANVAS_W = 160;
const CANVAS_H = 120;
const DETECTOR_ENGINE = 'mediapipe_face_landmarker';
const VERIFIER_VERSION = 2;
const REQUIRED_LANDMARKS = 478;
const TASKS_VISION_VERSION = '1.3.0';
const WASM_CDN_BASES = [
  `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/wasm`,
  `https://unpkg.com/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/wasm`,
];
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const STEP_PROMPTS: Record<ChallengeStep, { title: string; subtitle: string; arrow?: 'left' | 'right' }> = {
  center: {
    title: 'Center your face',
    subtitle: 'Look straight ahead with a relaxed, neutral expression.',
  },
  turnLeft: {
    title: 'Turn head left',
    subtitle: 'Slowly turn your face toward the left arrow and hold.',
    arrow: 'left',
  },
  turnRight: {
    title: 'Turn head right',
    subtitle: 'Slowly turn your face toward the right arrow and hold.',
    arrow: 'right',
  },
  smile: {
    title: 'Look forward & smile',
    subtitle: 'Face the camera directly and give a clear, natural smile.',
  },
};

// Cache the initialized FaceLandmarker across retries so subsequent attempts open immediately.
let cachedLandmarkerPromise: Promise<FaceLandmarker> | null = null;

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      value => {
        window.clearTimeout(timer);
        resolve(value);
      },
      err => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function loadFaceLandmarker(): Promise<FaceLandmarker> {
  if (cachedLandmarkerPromise) {
    return cachedLandmarkerPromise;
  }

  cachedLandmarkerPromise = (async () => {
    const { FilesetResolver, FaceLandmarker: FaceLandmarkerCtor } = await import('@mediapipe/tasks-vision');

    let lastError: unknown = null;
    for (const wasmBase of WASM_CDN_BASES) {
      try {
        const vision = await withTimeout(
          FilesetResolver.forVisionTasks(wasmBase),
          16_000,
          'Timed out loading the face verification runtime.'
        );

        // Prefer GPU delegate, automatically falling back to CPU for restricted WebGL browsers (e.g., Brave/mobile).
        for (const delegate of ['GPU', 'CPU'] as const) {
          try {
            const landmarker = await withTimeout(
              FaceLandmarkerCtor.createFromOptions(vision, {
                baseOptions: {
                  modelAssetPath: MODEL_URL,
                  delegate,
                },
                runningMode: 'VIDEO',
                numFaces: 2,
                minFaceDetectionConfidence: 0.78,
                minFacePresenceConfidence: 0.78,
                minTrackingConfidence: 0.72,
                outputFaceBlendshapes: true,
                outputFacialTransformationMatrixes: true,
              }),
              20_000,
              'Timed out loading the 3D human face model.'
            );
            return landmarker;
          } catch (delegateErr) {
            lastError = delegateErr;
          }
        }
      } catch (wasmErr) {
        lastError = wasmErr;
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Could not initialize the human face verification model.');
  })().catch(err => {
    cachedLandmarkerPromise = null;
    throw err;
  });

  return cachedLandmarkerPromise;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function computeFrameQuality(
  curr: Uint8ClampedArray,
  prev: Uint8ClampedArray | null,
  width: number,
  height: number
) {
  const cx = width * 0.5;
  const cy = height * 0.48;
  const rx = width * 0.28;
  const ry = height * 0.38;

  let lumaSum = 0;
  let lumaSqSum = 0;
  let gradSum = 0;
  let ovalCount = 0;
  let diffTotal = 0;

  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      if (nx * nx + ny * ny > 1) continue;

      const idx = (y * width + x) * 4;
      const luma = curr[idx] * 0.299 + curr[idx + 1] * 0.587 + curr[idx + 2] * 0.114;
      ovalCount += 1;
      lumaSum += luma;
      lumaSqSum += luma * luma;

      const rIdx = idx + 4;
      const dIdx = idx + width * 4;
      const gx = Math.abs(luma - (curr[rIdx] * 0.299 + curr[rIdx + 1] * 0.587 + curr[rIdx + 2] * 0.114));
      const gy = Math.abs(luma - (curr[dIdx] * 0.299 + curr[dIdx + 1] * 0.587 + curr[dIdx + 2] * 0.114));
      gradSum += gx + gy;

      if (prev) {
        const pLuma = prev[idx] * 0.299 + prev[idx + 1] * 0.587 + prev[idx + 2] * 0.114;
        diffTotal += Math.abs(luma - pLuma);
      }
    }
  }

  const meanLuma = ovalCount ? lumaSum / ovalCount : 0;
  const variance = ovalCount ? Math.max(0, lumaSqSum / ovalCount - meanLuma * meanLuma) : 0;
  const stdLuma = Math.sqrt(variance);
  const meanGrad = ovalCount ? gradSum / ovalCount : 0;
  const motionAvg = prev && ovalCount ? diffTotal / ovalCount : 0;

  return { meanLuma, stdLuma, meanGrad, motionAvg };
}

type FaceGeometryAnalysis = {
  valid: boolean;
  reason?: string;
  screenYawDeg: number; // negative = turned toward screen LEFT, positive = turned toward screen RIGHT
  pitchDeg: number;
  rollDeg: number;
  noseDepth: number; // positive when nose protrudes toward camera relative to cheeks
  cheekZDelta: number; // leftCheek.z - rightCheek.z; flips sign across left/right 3D head turns
  irisValid: boolean; // true when both human iris centers sit inside their eye sockets
  proportionRatio: number; // eye-to-mouth / inter-ocular ratio for same-face continuity
  faceWidthNorm: number;
  faceHeightNorm: number;
};

function invalidGeometry(
  reason: string,
  faceWidthNorm = 0,
  faceHeightNorm = 0
): FaceGeometryAnalysis {
  return {
    valid: false,
    reason,
    screenYawDeg: 0,
    pitchDeg: 0,
    rollDeg: 0,
    noseDepth: 0,
    cheekZDelta: 0,
    irisValid: false,
    proportionRatio: 0,
    faceWidthNorm,
    faceHeightNorm,
  };
}

function analyzeHumanFaceLandmarks(
  lm: NormalizedLandmark[],
  videoWidth: number,
  videoHeight: number,
  matrixData?: number[]
): FaceGeometryAnalysis {
  if (!lm || lm.length < REQUIRED_LANDMARKS) {
    return invalidGeometry('No human face detected — place your face inside the oval.');
  }

  const aspect = videoHeight > 0 ? videoWidth / videoHeight : 4 / 3;

  const forehead = lm[10];
  const chin = lm[152];
  const noseTip = lm[1];
  const noseBridge = lm[168];
  const rightOuterEye = lm[33];
  const rightInnerEye = lm[133];
  const rightUpperEye = lm[159];
  const rightLowerEye = lm[145];
  const leftInnerEye = lm[362];
  const leftOuterEye = lm[263];
  const leftUpperEye = lm[386];
  const leftLowerEye = lm[374];
  const rightIris = lm[468];
  const leftIris = lm[473];
  const rightMouth = lm[61];
  const leftMouth = lm[291];
  const upperLip = lm[13];
  const lowerLip = lm[14];
  const rightCheek = lm[234];
  const leftCheek = lm[454];

  if (
    !forehead || !chin || !noseTip || !noseBridge ||
    !rightOuterEye || !rightInnerEye || !rightUpperEye || !rightLowerEye ||
    !leftInnerEye || !leftOuterEye || !leftUpperEye || !leftLowerEye ||
    !rightIris || !leftIris ||
    !rightMouth || !leftMouth ||
    !upperLip || !lowerLip || !rightCheek || !leftCheek
  ) {
    return invalidGeometry('Keep your entire face clearly visible inside the oval.');
  }

  // Compute full face bounding box from key perimeter landmarks
  const minX = Math.min(rightCheek.x, leftCheek.x, forehead.x, chin.x);
  const maxX = Math.max(rightCheek.x, leftCheek.x, forehead.x, chin.x);
  const minY = Math.min(forehead.y, rightOuterEye.y, leftOuterEye.y);
  const maxY = Math.max(chin.y, lowerLip.y);

  const faceWidthNorm = maxX - minX;
  const faceHeightNorm = maxY - minY;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  // Enforce human vertical anatomy ordering (forehead -> eyes -> nose -> mouth -> chin)
  const midEyeX = (rightOuterEye.x + leftOuterEye.x) / 2;
  const midEyeY = (rightOuterEye.y + leftOuterEye.y) / 2;
  const mouthY = (upperLip.y + lowerLip.y) / 2;
  const mouthX = (rightMouth.x + leftMouth.x) / 2;

  const uprightAnatomy =
    forehead.y < midEyeY &&
    midEyeY < noseTip.y &&
    noseTip.y < mouthY &&
    mouthY < chin.y;

  // Enforce monotonic horizontal eye-bridge ordering so twisted/hallucinated meshes on objects are rejected
  const eyeOrderForward =
    rightOuterEye.x < rightInnerEye.x &&
    rightInnerEye.x < noseBridge.x &&
    noseBridge.x < leftInnerEye.x &&
    leftInnerEye.x < leftOuterEye.x;
  const eyeOrderMirrored =
    rightOuterEye.x > rightInnerEye.x &&
    rightInnerEye.x > noseBridge.x &&
    noseBridge.x > leftInnerEye.x &&
    leftInnerEye.x > leftOuterEye.x;

  if (!uprightAnatomy || (!eyeOrderForward && !eyeOrderMirrored)) {
    return invalidGeometry(
      'Hold your device upright with a clear, unobstructed human face.',
      faceWidthNorm,
      faceHeightNorm
    );
  }

  // Confirm both eye iris centers sit anatomically inside their respective eye sockets
  const rightEyeMinX = Math.min(rightOuterEye.x, rightInnerEye.x);
  const rightEyeMaxX = Math.max(rightOuterEye.x, rightInnerEye.x);
  const rightEyeW = Math.max(0.001, rightEyeMaxX - rightEyeMinX);
  const rightEyeMinY = Math.min(rightUpperEye.y, rightLowerEye.y);
  const rightEyeMaxY = Math.max(rightUpperEye.y, rightLowerEye.y);
  const rightEyeH = Math.max(0.001, rightEyeMaxY - rightEyeMinY);
  const rightIrisInside =
    rightIris.x >= rightEyeMinX - rightEyeW * 0.18 &&
    rightIris.x <= rightEyeMaxX + rightEyeW * 0.18 &&
    rightIris.y >= rightEyeMinY - Math.max(rightEyeW * 0.35, rightEyeH * 0.65) &&
    rightIris.y <= rightEyeMaxY + Math.max(rightEyeW * 0.35, rightEyeH * 0.65);

  const leftEyeMinX = Math.min(leftOuterEye.x, leftInnerEye.x);
  const leftEyeMaxX = Math.max(leftOuterEye.x, leftInnerEye.x);
  const leftEyeW = Math.max(0.001, leftEyeMaxX - leftEyeMinX);
  const leftEyeMinY = Math.min(leftUpperEye.y, leftLowerEye.y);
  const leftEyeMaxY = Math.max(leftUpperEye.y, leftLowerEye.y);
  const leftEyeH = Math.max(0.001, leftEyeMaxY - leftEyeMinY);
  const leftIrisInside =
    leftIris.x >= leftEyeMinX - leftEyeW * 0.18 &&
    leftIris.x <= leftEyeMaxX + leftEyeW * 0.18 &&
    leftIris.y >= leftEyeMinY - Math.max(leftEyeW * 0.35, leftEyeH * 0.65) &&
    leftIris.y <= leftEyeMaxY + Math.max(leftEyeW * 0.35, leftEyeH * 0.65);

  const irisValid = rightIrisInside && leftIrisInside;

  // Aspect-corrected anatomical ratios to reject malformed/non-human geometry
  const eyeDist = Math.hypot((leftOuterEye.x - rightOuterEye.x) * aspect, leftOuterEye.y - rightOuterEye.y);
  const cheekDist = Math.hypot((leftCheek.x - rightCheek.x) * aspect, leftCheek.y - rightCheek.y);
  const mouthWidth = Math.hypot((leftMouth.x - rightMouth.x) * aspect, leftMouth.y - rightMouth.y);
  const faceH = Math.hypot((chin.x - forehead.x) * aspect, chin.y - forehead.y);
  const eyeToMouth = Math.hypot((mouthX - midEyeX) * aspect, mouthY - midEyeY);
  const faceAspect = cheekDist > 0.001 ? faceH / cheekDist : 0;
  const eyeToFaceRatio = cheekDist > 0.001 ? eyeDist / cheekDist : 0;
  const mouthToFaceRatio = cheekDist > 0.001 ? mouthWidth / cheekDist : 0;
  const eyeToMouthRatio = eyeDist > 0.001 ? eyeToMouth / eyeDist : 0;

  if (
    faceAspect < 0.85 ||
    faceAspect > 2.2 ||
    eyeToFaceRatio < 0.32 ||
    eyeToFaceRatio > 0.84 ||
    mouthToFaceRatio < 0.22 ||
    mouthToFaceRatio > 0.72 ||
    eyeToMouthRatio < 0.42 ||
    eyeToMouthRatio > 1.25
  ) {
    return invalidGeometry(
      'No valid human face detected — remove masks, sunglasses, or obstructions.',
      faceWidthNorm,
      faceHeightNorm
    );
  }

  // Verify face is properly framed inside the oval guide
  if (faceWidthNorm < 0.18 || faceHeightNorm < 0.23) {
    return invalidGeometry(
      'Move your face closer to the camera inside the oval.',
      faceWidthNorm,
      faceHeightNorm
    );
  }

  if (faceWidthNorm > 0.86 || faceHeightNorm > 0.92) {
    return invalidGeometry(
      'Move slightly back so your whole face fits inside the oval.',
      faceWidthNorm,
      faceHeightNorm
    );
  }

  if (centerX < 0.22 || centerX > 0.78 || centerY < 0.16 || centerY > 0.84) {
    return invalidGeometry(
      'Center your face inside the oval guide.',
      faceWidthNorm,
      faceHeightNorm
    );
  }

  // 3D depth protrusion & cheekbone parallax: closer to camera is more negative z
  const cheekMidZ = (rightCheek.z + leftCheek.z) / 2;
  const noseDepth = cheekMidZ - noseTip.z;
  const cheekZDelta = leftCheek.z - rightCheek.z;

  // Mirrored screen yaw angle:
  // CSS applies scaleX(-1) to the preview <video>.
  // When the user turns toward screen LEFT, raw noseTip.x increases toward cheekMaxX -> negative screenYawDeg.
  // When the user turns toward screen RIGHT, raw noseTip.x decreases toward cheekMinX -> positive screenYawDeg.
  const cheekMinX = Math.min(rightCheek.x, leftCheek.x);
  const cheekMaxX = Math.max(rightCheek.x, leftCheek.x);
  const cheekMidX = (cheekMinX + cheekMaxX) / 2;
  const halfCheekW = Math.max(0.001, (cheekMaxX - cheekMinX) / 2);
  const geoShift = clamp((noseTip.x - cheekMidX) / (halfCheekW * 0.85), -0.96, 0.96);
  const geoYawDeg = -Math.asin(geoShift) * (180 / Math.PI);

  // Blend with MediaPipe 4x4 facial transformation matrix yaw when available (row-major)
  let screenYawDeg = geoYawDeg;
  let pitchDeg = 0;
  let rollDeg =
    Math.atan2(leftOuterEye.y - rightOuterEye.y, (leftOuterEye.x - rightOuterEye.x) * aspect) *
    (180 / Math.PI);

  if (matrixData && matrixData.length >= 16) {
    const r00 = matrixData[0];
    const r10 = matrixData[4];
    const r20 = matrixData[8];
    const r21 = matrixData[9];
    const r22 = matrixData[10];
    const sy = Math.sqrt(r00 * r00 + r10 * r10);
    if (sy > 1e-4) {
      const matPitch = Math.atan2(r21, r22) * (180 / Math.PI);
      const matYawRaw = Math.atan2(-r20, sy) * (180 / Math.PI);
      // Align matrix yaw sign with geometric yaw when both show rotation to handle column/row parity cleanly
      const alignedMatYaw =
        Math.abs(geoYawDeg) > 6 && Math.sign(matYawRaw) !== Math.sign(geoYawDeg)
          ? -matYawRaw
          : matYawRaw;
      screenYawDeg = geoYawDeg * 0.65 + alignedMatYaw * 0.35;
      pitchDeg = matPitch;
    }
  } else {
    const noseVertRatio = (noseTip.y - midEyeY) / Math.max(0.001, chin.y - midEyeY);
    pitchDeg = (noseVertRatio - 0.36) * 90;
  }

  // Normalize roll to [-90, 90]
  if (rollDeg > 90) rollDeg -= 180;
  if (rollDeg < -90) rollDeg += 180;

  const proportionRatio = eyeDist > 0.001 ? eyeToMouth / eyeDist : 0;

  return {
    valid: true,
    screenYawDeg,
    pitchDeg,
    rollDeg,
    noseDepth,
    cheekZDelta,
    irisValid,
    proportionRatio,
    faceWidthNorm,
    faceHeightNorm,
  };
}

function readBlendshape(
  categories: Array<{ categoryName: string; score: number }> | undefined,
  name: string
): number {
  if (!categories) return 0;
  for (const cat of categories) {
    if (cat.categoryName === name) return cat.score;
  }
  return 0;
}

async function sha256Hex(chunks: Uint8Array[]): Promise<string> {
  const totalLen = chunks.reduce((acc, c) => acc + c.byteLength, 0);
  const combined = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const digest = await window.crypto.subtle.digest('SHA-256', combined);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export default function VideoVerificationModal({
  open,
  alreadyVerified = false,
  verifiedAt = '',
  onClose,
  onVerified,
}: Props) {
  const [mounted, setMounted] = useState(false);
  const [stage, setStage] = useState<ModalStage>('intro');
  const [stepOrder, setStepOrder] = useState<ChallengeStep[]>(['center', 'turnLeft', 'turnRight', 'smile']);
  const [stepIndex, setStepIndex] = useState(0);
  const [stepProgress, setStepProgress] = useState(0);
  const [liveHint, setLiveHint] = useState('Position your face inside the oval guide.');
  const [faceLock, setFaceLock] = useState<FaceLockStatus>('missing');
  const [lockBadge, setLockBadge] = useState('Looking for human face…');
  const [errorReason, setErrorReason] = useState('');
  const [verifiedTimestamp, setVerifiedTimestamp] = useState(verifiedAt);
  const [scoreDisplay, setScoreDisplay] = useState<number | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<number | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const lastVideoTsRef = useRef(0);
  const stepOrderRef = useRef<ChallengeStep[]>(['center', 'turnLeft', 'turnRight', 'smile']);
  const challengeTokenRef = useRef<string>('');
  const stepIndexRef = useRef(0);
  const submittingRef = useRef(false);
  const cancelledRef = useRef(false);
  const stageRef = useRef<ModalStage>('intro');
  const onCloseRef = useRef(onClose);
  const verifiedAtRef = useRef(verifiedAt);

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    verifiedAtRef.current = verifiedAt;
  }, [verifiedAt]);

  const telemetryRef = useRef({
    startedAt: 0,
    firstFaceAt: 0,
    framesSampled: 0,
    framesSinceFirstFace: 0,
    validFaceFrames: 0,
    irisValidFrames: 0,
    acceptedStepFrames: 0,
    missingStreak: 0,
    landmarkCount: 0,
    lightingSamples: [] as number[],
    sharpnessSamples: [] as number[],
    motionSamples: [] as number[],
    noseDepthSamples: [] as number[],
    minCheekZDelta: Number.POSITIVE_INFINITY,
    maxCheekZDelta: Number.NEGATIVE_INFINITY,
    centerYawSamples: [] as number[],
    centerSmileSamples: [] as number[],
    centerPropSamples: [] as number[],
    stepPropSamples: [] as number[],
    baselineYawDeg: 0,
    baselineSmile: 0,
    baselineProp: 0,
    minDeltaYawDeg: 0, // negative = left turn peak
    maxDeltaYawDeg: 0, // positive = right turn peak
    peakSmile: 0,
    peakBlink: 0,
    holdTicks: 0,
    prevFrame: null as Uint8ClampedArray | null,
    proofSnapshots: [] as Uint8Array[],
    stepCompleted: {
      centered: false,
      turnLeft: false,
      turnRight: false,
      smileHold: false,
    },
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  const stopCamera = useCallback(() => {
    cancelledRef.current = true;
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      submittingRef.current = false;
      return;
    }
    cancelledRef.current = false;
    setStage('intro');
    setStepIndex(0);
    setStepProgress(0);
    setErrorReason('');
    setLiveHint('Position your face inside the oval guide.');
    setFaceLock('missing');
    setLockBadge('Looking for human face…');
    setVerifiedTimestamp(verifiedAtRef.current);
    setScoreDisplay(null);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && stageRef.current !== 'analyzing') {
        stopCamera();
        onCloseRef.current();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      stopCamera();
    };
  }, [open, stopCamera]);

  const finishAndSubmit = useCallback(async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    const t = telemetryRef.current;
    stopCamera();
    setStage('analyzing');

    try {
      const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
      const lightingScore = clamp(avg(t.lightingSamples), 0, 1);
      const sharpnessScore = clamp(avg(t.sharpnessSamples), 0, 1);
      const faceFramesRatio =
        t.framesSinceFirstFace > 0 ? clamp(t.validFaceFrames / t.framesSinceFirstFace, 0, 1) : 0;
      const facePresenceScore = clamp(
        faceFramesRatio * 0.7 + clamp(t.acceptedStepFrames / 22, 0, 1) * 0.3,
        0,
        1
      );

      const leftYawDeg = Number(t.minDeltaYawDeg.toFixed(2));
      const rightYawDeg = Number(t.maxDeltaYawDeg.toFixed(2));
      const centeredYawDeg = Number(avg(t.centerYawSamples).toFixed(2));
      const yawSweepDeg = Number((rightYawDeg - leftYawDeg).toFixed(2));

      const motionLeftScore = clamp(Math.abs(Math.min(0, leftYawDeg)) / 24, 0, 1);
      const motionRightScore = clamp(Math.max(0, rightYawDeg) / 24, 0, 1);
      const baselineSmile = clamp(t.baselineSmile, 0, 1);
      const smileScore = clamp(t.peakSmile, 0, 1);
      const smileDelta = clamp(smileScore - baselineSmile, 0, 1);
      const noseDepthScore = Number(clamp(avg(t.noseDepthSamples), 0, 0.5).toFixed(4));
      const irisFramesRatio =
        t.validFaceFrames > 0 ? Number(clamp(t.irisValidFrames / t.validFaceFrames, 0, 1).toFixed(4)) : 0;
      const cheekDepthSwing =
        Number.isFinite(t.minCheekZDelta) && Number.isFinite(t.maxCheekZDelta)
          ? Number(clamp(t.maxCheekZDelta - t.minCheekZDelta, 0, 1).toFixed(4))
          : 0;

      // Compute facial proportion continuity across steps vs center baseline
      const baseProp = t.baselineProp || avg(t.centerPropSamples);
      let geometryContinuity = 0;
      if (baseProp > 0.05 && t.stepPropSamples.length > 0) {
        const avgRelDiff = avg(t.stepPropSamples.map(p => Math.abs(p - baseProp) / baseProp));
        geometryContinuity = clamp(1 - avgRelDiff * 1.6, 0, 1);
      }

      const meanMotion = avg(t.motionSamples);
      const motionVar = t.motionSamples.length
        ? t.motionSamples.reduce((acc, m) => acc + Math.pow(m - meanMotion, 2), 0) / t.motionSamples.length
        : 0;
      const frameVariance = clamp(Math.sqrt(motionVar) * 4 + meanMotion * 0.55, 0, 1);

      const saltBytes = new TextEncoder().encode(
        `velo-v2:${DETECTOR_ENGINE}:${t.startedAt}:${Date.now()}:${Math.random()}`
      );
      const frameHash = await sha256Hex([...t.proofSnapshots, saltBytes]);
      // Immediately wipe all temporary frame bytes from memory
      t.proofSnapshots = [];
      t.prevFrame = null;

      const durationMs = Math.max(1000, Date.now() - (t.firstFaceAt || t.startedAt));
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        setErrorReason('Your session expired. Please sign in again and retry verification.');
        setStage('failed');
        return;
      }

      const response = await fetch('/api/verify/video', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          challengeToken: challengeTokenRef.current,
          poseOrder: stepOrderRef.current,
          startedAt: t.startedAt,
          durationMs,
          framesSampled: t.framesSampled,
          lightingScore,
          sharpnessScore,
          facePresenceScore,
          motionLeftScore,
          motionRightScore,
          smileScore,
          baselineSmile,
          smileDelta,
          blinkScore: clamp(t.peakBlink, 0, 1),
          frameVariance,
          usedFaceDetector: true,
          detectorEngine: DETECTOR_ENGINE,
          verifierVersion: VERIFIER_VERSION,
          landmarkCount: t.landmarkCount,
          validFaceFrames: t.validFaceFrames,
          acceptedStepFrames: t.acceptedStepFrames,
          faceFramesRatio,
          irisFramesRatio,
          centeredYawDeg,
          leftYawDeg,
          rightYawDeg,
          yawSweepDeg,
          noseDepthScore,
          cheekDepthSwing,
          geometryContinuity,
          frameHash,
          challenges: t.stepCompleted,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        verified?: boolean;
        verifiedAt?: string;
        livenessScore?: number;
        reason?: string;
        error?: string;
      };

      if (!response.ok || !payload.verified) {
        setErrorReason(
          payload.reason ||
            payload.error ||
            'Could not confirm a live human face. Make sure your face is clearly lit and follow each prompt.'
        );
        setStage('failed');
        return;
      }

      const finalTime = payload.verifiedAt || new Date().toISOString();
      const finalScore = typeof payload.livenessScore === 'number' ? payload.livenessScore : 0.94;
      setVerifiedTimestamp(finalTime);
      setScoreDisplay(Math.round(finalScore * 100));
      setStage('verified');
      onVerified({ verifiedAt: finalTime, livenessScore: finalScore });
    } catch {
      setErrorReason('Network issue while updating verification status. Please check your connection and try again.');
      setStage('failed');
    } finally {
      submittingRef.current = false;
    }
  }, [onVerified, stopCamera]);

  const startVerification = useCallback(async () => {
    setErrorReason('');
    submittingRef.current = false;
    cancelledRef.current = false;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErrorReason('This browser does not support live camera access. Please open VELO in a modern browser.');
      setStage('failed');
      return;
    }

    setStage('requesting');
    challengeTokenRef.current = '';

    // Request a server-signed pose sequence challenge & warm up face landmarker
    let serverOrder: ChallengeStep[] | null = null;
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) {
        setErrorReason('Please sign in to complete live video verification.');
        setStage('failed');
        return;
      }
      const chRes = await fetch('/api/verify/video', {
        method: 'GET',
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      });
      const chData = (await chRes.json().catch(() => ({}))) as {
        challengeToken?: string;
        poseOrder?: ChallengeStep[];
        error?: string;
      };
      if (!chRes.ok || !chData.challengeToken || !Array.isArray(chData.poseOrder)) {
        setErrorReason(chData.error || 'Could not start verification challenge. Please retry.');
        setStage('failed');
        return;
      }
      challengeTokenRef.current = chData.challengeToken;
      serverOrder = chData.poseOrder;
    } catch {
      setErrorReason('Network issue starting live verification. Please retry.');
      setStage('failed');
      return;
    }

    const order: ChallengeStep[] = serverOrder ?? ['center', 'turnLeft', 'turnRight', 'smile'];
    stepOrderRef.current = order;
    stepIndexRef.current = 0;
    setStepOrder(order);
    setStepIndex(0);
    setStepProgress(0);
    setFaceLock('missing');
    setLockBadge('Looking for human face…');
    setLiveHint('Place your face inside the oval guide.');

    // Start warming up the on-device 3D face landmarker in parallel with camera permission prompt
    const landmarkerPromise = loadFaceLandmarker();

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
      });
    } catch (err) {
      const domName = err instanceof DOMException ? err.name : '';
      if (domName === 'NotAllowedError' || domName === 'PermissionDeniedError') {
        setErrorReason(
          'Camera permission was denied. Allow camera access in your browser address bar, then retry.'
        );
      } else if (domName === 'NotFoundError' || domName === 'DevicesNotFoundError') {
        setErrorReason('No front-facing camera was detected on this device.');
      } else {
        setErrorReason('Could not start your camera. Close other apps using the camera and try again.');
      }
      setStage('failed');
      return;
    }

    if (cancelledRef.current) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }

    streamRef.current = stream;
    setStage('loadingModel');

    // FAIL CLOSED: never run verification without the real 478-landmark neural human face model!
    let landmarker: FaceLandmarker;
    try {
      landmarker = await landmarkerPromise;
    } catch {
      stopCamera();
      setErrorReason(
        'Could not load the on-device human face scanner. Check your internet connection (or disable strict script blocking for this page) and try again.'
      );
      setStage('failed');
      return;
    }

    if (cancelledRef.current) {
      stopCamera();
      return;
    }

    landmarkerRef.current = landmarker;
    setStage('scanning');

    telemetryRef.current = {
      startedAt: Date.now(),
      firstFaceAt: 0,
      framesSampled: 0,
      framesSinceFirstFace: 0,
      validFaceFrames: 0,
      irisValidFrames: 0,
      acceptedStepFrames: 0,
      missingStreak: 0,
      landmarkCount: 0,
      lightingSamples: [],
      sharpnessSamples: [],
      motionSamples: [],
      noseDepthSamples: [],
      minCheekZDelta: Number.POSITIVE_INFINITY,
      maxCheekZDelta: Number.NEGATIVE_INFINITY,
      centerYawSamples: [],
      centerSmileSamples: [],
      centerPropSamples: [],
      stepPropSamples: [],
      baselineYawDeg: 0,
      baselineSmile: 0,
      baselineProp: 0,
      minDeltaYawDeg: 0,
      maxDeltaYawDeg: 0,
      peakSmile: 0,
      peakBlink: 0,
      holdTicks: 0,
      prevFrame: null,
      proofSnapshots: [],
      stepCompleted: {
        centered: false,
        turnLeft: false,
        turnRight: false,
        smileHold: false,
      },
    };

    // Attach stream once <video> mounts
    window.setTimeout(() => {
      const video = videoRef.current;
      if (!video || !streamRef.current || cancelledRef.current) return;
      video.srcObject = streamRef.current;
      void video.play().catch(() => undefined);

      const canvas = canvasRef.current ?? document.createElement('canvas');
      canvas.width = CANVAS_W;
      canvas.height = CANVAS_H;
      canvasRef.current = canvas;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      intervalRef.current = window.setInterval(() => {
        const v = videoRef.current;
        const lmEngine = landmarkerRef.current;
        if (!v || !lmEngine || v.readyState < 2 || v.videoWidth === 0 || submittingRef.current) return;

        const t = telemetryRef.current;
        // Auto-timeout after 60 seconds so the camera never stays active indefinitely
        if (Date.now() - t.startedAt > 60_000) {
          stopCamera();
          setErrorReason(
            'Verification timed out. Make sure a real human face is clearly lit inside the oval and follow each prompt.'
          );
          setStage('failed');
          return;
        }

        // Sample lightweight pixel quality & motion metrics (lighting, focus, frame diff)
        ctx.drawImage(v, 0, 0, CANVAS_W, CANVAS_H);
        const imageData = ctx.getImageData(0, 0, CANVAS_W, CANVAS_H);
        const curr = imageData.data;
        const q = computeFrameQuality(curr, t.prevFrame, CANVAS_W, CANVAS_H);
        t.prevFrame = new Uint8ClampedArray(curr);
        t.framesSampled += 1;
        if (t.firstFaceAt > 0) {
          t.framesSinceFirstFace += 1;
        }

        // Run MediaPipe 478-point 3D human face landmarker with strictly monotonic timestamp
        const rawTs = Math.floor(performance.now());
        const ts = Math.max(rawTs, lastVideoTsRef.current + 1);
        lastVideoTsRef.current = ts;

        let detection;
        try {
          detection = lmEngine.detectForVideo(v, ts);
        } catch {
          return;
        }

        const faceCount = detection.faceLandmarks?.length ?? 0;

        // Helper to smoothly decay hold progress when face drops out or pose is wrong
        const decayProgress = (stepTarget: number, rate = 1) => {
          t.holdTicks = Math.max(0, t.holdTicks - rate);
          setStepProgress(Math.min(100, Math.round((t.holdTicks / stepTarget) * 100)));
        };

        const currentStep = stepOrderRef.current[stepIndexRef.current];
        const stepTarget = currentStep === 'center' ? 7 : currentStep === 'smile' ? 5 : 5;

        // 1. Lighting & focus gate
        if (q.meanLuma < 36) {
          setFaceLock('warning');
          setLockBadge('Too dark');
          setLiveHint('Too dark — face a window or brighter light.');
          decayProgress(stepTarget, 1);
          return;
        }
        if (q.meanLuma > 240) {
          setFaceLock('warning');
          setLockBadge('Too bright');
          setLiveHint('Too bright — avoid strong glare directly behind or on you.');
          decayProgress(stepTarget, 1);
          return;
        }
        if (q.stdLuma < 12 || q.meanGrad < 3.0) {
          setFaceLock('warning');
          setLockBadge('Lens unclear');
          setLiveHint('Camera looks covered or blurry — hold clearly in frame.');
          decayProgress(stepTarget, 1);
          return;
        }

        // 2. Strict single human face requirement
        if (faceCount === 0) {
          t.missingStreak += 1;
          setFaceLock('missing');
          setLockBadge('No face detected');
          setLiveHint('No human face detected — place your face inside the oval.');
          decayProgress(stepTarget, t.missingStreak >= 3 ? 2 : 1);
          return;
        }

        if (faceCount > 1) {
          t.missingStreak += 1;
          setFaceLock('warning');
          setLockBadge('Multiple faces');
          setLiveHint('Only one person should be in front of the camera.');
          decayProgress(stepTarget, 2);
          return;
        }

        const landmarks = detection.faceLandmarks[0];
        const matrixData = detection.facialTransformationMatrixes?.[0]?.data;
        const geom = analyzeHumanFaceLandmarks(landmarks, v.videoWidth, v.videoHeight, matrixData);

        if (!geom.valid) {
          t.missingStreak += 1;
          setFaceLock('warning');
          setLockBadge('Adjust position');
          setLiveHint(geom.reason || 'Center your face clearly inside the oval.');
          decayProgress(stepTarget, 1);
          return;
        }

        // Enforce 3D depth protrusion (helps reject flat cutouts / distorted textures)
        if (geom.noseDepth < 0.018) {
          t.missingStreak += 1;
          setFaceLock('warning');
          setLockBadge('Move naturally');
          setLiveHint('Could not confirm a 3D human face — look naturally into your live camera.');
          decayProgress(stepTarget, 1);
          return;
        }

        // Enforce visible human eyes / irises before counting a frame
        if (!geom.irisValid) {
          t.missingStreak += 1;
          setFaceLock('warning');
          setLockBadge('Eyes not clear');
          setLiveHint('Keep both eyes clearly visible — remove sunglasses or obstructions.');
          decayProgress(stepTarget, 1);
          return;
        }

        // Real single human face with 478 3D landmarks & valid iris geometry confirmed on this frame
        t.missingStreak = 0;
        if (t.firstFaceAt === 0) {
          t.firstFaceAt = Date.now();
          t.framesSinceFirstFace = 1;
        }
        t.validFaceFrames += 1;
        t.irisValidFrames += 1;
        t.landmarkCount = Math.max(t.landmarkCount, landmarks.length);
        t.noseDepthSamples.push(geom.noseDepth);
        if (geom.cheekZDelta < t.minCheekZDelta) t.minCheekZDelta = geom.cheekZDelta;
        if (geom.cheekZDelta > t.maxCheekZDelta) t.maxCheekZDelta = geom.cheekZDelta;

        const lightScore =
          q.meanLuma < 65
            ? 0.5 + ((q.meanLuma - 36) / 29) * 0.5
            : q.meanLuma > 210
              ? 0.5 + ((240 - q.meanLuma) / 30) * 0.5
              : 1;
        const sharpScore = clamp(q.meanGrad / 15 + q.stdLuma / 68, 0, 1);
        t.lightingSamples.push(clamp(lightScore, 0, 1));
        t.sharpnessSamples.push(sharpScore);
        if (t.framesSampled > 1) {
          t.motionSamples.push(clamp(q.motionAvg / 12, 0, 1));
        }

        // Read neural facial expression blendshapes
        const blendCategories = detection.faceBlendshapes?.[0]?.categories;
        const smileL = readBlendshape(blendCategories, 'mouthSmileLeft');
        const smileR = readBlendshape(blendCategories, 'mouthSmileRight');
        const smileNow = (smileL + smileR) / 2;
        const blinkL = readBlendshape(blendCategories, 'eyeBlinkLeft');
        const blinkR = readBlendshape(blendCategories, 'eyeBlinkRight');
        t.peakBlink = Math.max(t.peakBlink, (blinkL + blinkR) / 2);

        setFaceLock('locked');

        if (currentStep === 'center') {
          if (Math.abs(geom.screenYawDeg) > 12) {
            setLockBadge('Look straight');
            setLiveHint('Turn slightly so you are looking straight at the camera.');
            decayProgress(stepTarget, 1);
            return;
          }
          if (Math.abs(geom.rollDeg) > 16 || Math.abs(geom.pitchDeg) > 22) {
            setLockBadge('Keep head level');
            setLiveHint('Hold your head straight and level inside the oval.');
            decayProgress(stepTarget, 1);
            return;
          }
          if (smileNow > 0.36) {
            setLockBadge('Relax face');
            setLiveHint('Relax into a neutral expression first — we’ll smile at the end.');
            decayProgress(stepTarget, 1);
            return;
          }

          setLockBadge('Face locked');
          setLiveHint('Great — hold steady looking straight ahead…');
          t.centerYawSamples.push(geom.screenYawDeg);
          t.centerSmileSamples.push(smileNow);
          t.centerPropSamples.push(geom.proportionRatio);
          t.acceptedStepFrames += 1;
          t.holdTicks += 1;

          const pct = Math.min(100, Math.round((t.holdTicks / stepTarget) * 100));
          setStepProgress(pct);

          if (t.holdTicks >= stepTarget) {
            const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
            t.baselineYawDeg = avg(t.centerYawSamples);
            t.baselineSmile = avg(t.centerSmileSamples);
            t.baselineProp = avg(t.centerPropSamples);
            t.stepCompleted.centered = true;
            t.proofSnapshots.push(new Uint8Array(curr.subarray(0, 1024)));
            t.holdTicks = 0;
            stepIndexRef.current += 1;
            setStepIndex(stepIndexRef.current);
            setStepProgress(0);
          }
        } else if (currentStep === 'turnLeft') {
          const deltaYaw = geom.screenYawDeg - t.baselineYawDeg;
          if (deltaYaw < t.minDeltaYawDeg) t.minDeltaYawDeg = deltaYaw;

          if (deltaYaw <= -14) {
            setLockBadge('← Left turn detected');
            setLiveHint('Perfect — hold that angle briefly…');
            t.stepPropSamples.push(geom.proportionRatio);
            t.acceptedStepFrames += 1;
            t.holdTicks += 1;
          } else if (deltaYaw > 11) {
            setLockBadge('Wrong direction');
            setLiveHint('That’s right — turn toward the left arrow instead.');
            t.holdTicks = Math.max(0, t.holdTicks - 1);
          } else {
            setLockBadge('← Turn left');
            setLiveHint('Slowly turn your head further to the left.');
            t.holdTicks = Math.max(0, t.holdTicks - 0.5);
          }

          const pct = Math.min(100, Math.round((t.holdTicks / stepTarget) * 100));
          setStepProgress(pct);

          if (t.holdTicks >= stepTarget && t.minDeltaYawDeg <= -14) {
            t.stepCompleted.turnLeft = true;
            t.proofSnapshots.push(new Uint8Array(curr.subarray(0, 1024)));
            t.holdTicks = 0;
            stepIndexRef.current += 1;
            setStepIndex(stepIndexRef.current);
            setStepProgress(0);
          }
        } else if (currentStep === 'turnRight') {
          const deltaYaw = geom.screenYawDeg - t.baselineYawDeg;
          if (deltaYaw > t.maxDeltaYawDeg) t.maxDeltaYawDeg = deltaYaw;

          if (deltaYaw >= 14) {
            setLockBadge('Right turn detected →');
            setLiveHint('Perfect — hold that angle briefly…');
            t.stepPropSamples.push(geom.proportionRatio);
            t.acceptedStepFrames += 1;
            t.holdTicks += 1;
          } else if (deltaYaw < -11) {
            setLockBadge('Wrong direction');
            setLiveHint('That’s left — turn toward the right arrow instead.');
            t.holdTicks = Math.max(0, t.holdTicks - 1);
          } else {
            setLockBadge('Turn right →');
            setLiveHint('Slowly turn your head further to the right.');
            t.holdTicks = Math.max(0, t.holdTicks - 0.5);
          }

          const pct = Math.min(100, Math.round((t.holdTicks / stepTarget) * 100));
          setStepProgress(pct);

          if (t.holdTicks >= stepTarget && t.maxDeltaYawDeg >= 14) {
            t.stepCompleted.turnRight = true;
            t.proofSnapshots.push(new Uint8Array(curr.subarray(0, 1024)));
            t.holdTicks = 0;
            stepIndexRef.current += 1;
            setStepIndex(stepIndexRef.current);
            setStepProgress(0);
          }
        } else if (currentStep === 'smile') {
          const deltaYaw = geom.screenYawDeg - t.baselineYawDeg;
          if (Math.abs(deltaYaw) > 16) {
            setLockBadge('Face forward');
            setLiveHint('Turn back to face the camera straight before smiling.');
            decayProgress(stepTarget, 1);
            return;
          }

          if (smileNow > t.peakSmile && smileL >= 0.26 && smileR >= 0.26) {
            t.peakSmile = smileNow;
          }
          const smileGain = smileNow - t.baselineSmile;

          if (smileNow >= 0.4 && smileGain >= 0.19 && smileL >= 0.26 && smileR >= 0.26) {
            setLockBadge('Smile detected');
            setLiveHint('Great smile — finishing automatic check…');
            t.stepPropSamples.push(geom.proportionRatio);
            t.acceptedStepFrames += 1;
            t.holdTicks += 1;
          } else {
            setLockBadge('Face locked · Smile');
            setLiveHint('Give a slightly bigger, natural smile facing the camera.');
            t.holdTicks = Math.max(0, t.holdTicks - 0.5);
          }

          const pct = Math.min(100, Math.round((t.holdTicks / stepTarget) * 100));
          setStepProgress(pct);

          if (
            t.holdTicks >= stepTarget &&
            t.peakSmile >= 0.4 &&
            t.peakSmile - t.baselineSmile >= 0.19 &&
            Date.now() - (t.firstFaceAt || t.startedAt) >= 2800
          ) {
            t.stepCompleted.smileHold = true;
            t.proofSnapshots.push(new Uint8Array(curr.subarray(0, 1024)));
            void finishAndSubmit();
          }
        }
      }, 130);
    }, 60);
  }, [finishAndSubmit, stopCamera]);

  if (!open || !mounted) return null;

  const activeStep = stepOrder[Math.min(stepIndex, stepOrder.length - 1)];
  const promptCopy = STEP_PROMPTS[activeStep];
  const overallProgress =
    stage === 'verified'
      ? 100
      : stage === 'analyzing'
        ? 96
        : Math.round(((stepIndex + stepProgress / 100) / stepOrder.length) * 100);

  const formattedDate = (() => {
    if (!verifiedTimestamp) return '';
    const d = new Date(verifiedTimestamp);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  })();

  const ringStroke =
    faceLock === 'locked' ? '#38bdf8' : faceLock === 'warning' ? '#f59e0b' : '#f43f5e';
  const trackStroke =
    faceLock === 'locked'
      ? 'rgba(255,255,255,0.28)'
      : faceLock === 'warning'
        ? 'rgba(245,158,11,0.55)'
        : 'rgba(244,63,94,0.6)';

  return createPortal(
    <div
      className="vv-backdrop"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget && stage !== 'analyzing') {
          stopCamera();
          onClose();
        }
      }}
    >
      <section
        className="vv-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vv-modal-title"
      >
        <div className="vv-topbar">
          <div className="vv-title-group">
            <span className="vv-blue-tick" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2l2.4 2.1 3.1-.4.9 3 2.7 1.6-.6 3.1 1.6 2.7-2.1 2.4.4 3.1-3 .9-1.6 2.7-3.1-.6-2.7 1.6-2.4-2.1-3.1.4-.9-3-2.7-1.6.6-3.1L2 12l2.1-2.4-.4-3.1 3-.9 1.6-2.7 3.1.6L12 2zm-1.1 13.4l5.2-5.2-1.4-1.4-3.8 3.8-1.8-1.8-1.4 1.4 3.2 3.2z" />
              </svg>
            </span>
            <h2 id="vv-modal-title">Video Verification</h2>
          </div>
          <button
            type="button"
            className="vv-close"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            disabled={stage === 'analyzing'}
            aria-label="Close video verification"
          >
            ×
          </button>
        </div>

        {stage === 'intro' && (
          <div className="vv-body">
            <div className="vv-intro-icon" aria-hidden="true">
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14" />
                <rect x="3" y="6" width="12" height="12" rx="2.5" />
              </svg>
            </div>
            <h3>
              {alreadyVerified ? 'Re-verify your VELO profile' : 'Earn your blue verified tick'}
            </h3>
            <p className="vv-lead">
              Complete a quick 10-second live 3D face check. Our on-device scanner confirms a real
              human face, head movement, and expression before activating your blue tick.
            </p>

            <ol className="vv-steps-list">
              <li>
                <strong>01. Center your face</strong> straight ahead with a relaxed expression in
                even light.
              </li>
              <li>
                <strong>02. Turn left and right</strong> following the on-screen arrows to confirm
                3D head movement.
              </li>
              <li>
                <strong>03. Smile naturally</strong> — camera frames stay on your device and are
                never uploaded or stored.
              </li>
            </ol>

            {alreadyVerified && formattedDate && (
              <p className="vv-meta-note">Currently verified since {formattedDate}.</p>
            )}

            <button
              type="button"
              className="vv-primary-btn"
              onClick={() => void startVerification()}
            >
              Start live video check
            </button>

            <p className="vv-privacy-note">
              Camera frames stay on your device and are discarded instantly. Read our{' '}
              <Link href="/privacy" onClick={onClose}>
                Privacy Policy
              </Link>
              .
            </p>
          </div>
        )}

        {stage === 'requesting' && (
          <div className="vv-body is-centered">
            <div className="vv-spinner-stage">
              <VeloInlineSpinner size={28} />
            </div>
            <h3>Waiting for camera permission</h3>
            <p className="vv-lead">
              Tap <strong>Allow</strong> when your browser asks to use your front camera.
            </p>
          </div>
        )}

        {stage === 'loadingModel' && (
          <div className="vv-body is-centered">
            <div className="vv-spinner-stage">
              <VeloInlineSpinner size={28} />
            </div>
            <h3>Preparing 3D face scanner</h3>
            <p className="vv-lead">
              Loading the private on-device human face model. This only takes a moment on your first
              check.
            </p>
            <button
              type="button"
              className="vv-ghost-btn"
              onClick={() => {
                stopCamera();
                setStage('intro');
              }}
            >
              Cancel
            </button>
          </div>
        )}

        {stage === 'scanning' && (
          <div className="vv-body is-scanning">
            <div className="vv-step-dots" aria-label={`Step ${stepIndex + 1} of ${stepOrder.length}`}>
              {stepOrder.map((key, idx) => (
                <span
                  key={key}
                  className={
                    idx < stepIndex ? 'is-done' : idx === stepIndex ? 'is-active' : ''
                  }
                />
              ))}
            </div>

            <div className="vv-camera-shell">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="vv-video"
              />
              <svg className="vv-oval-ring" viewBox="0 0 260 320" aria-hidden="true">
                <defs>
                  <mask id="vv-oval-cutout">
                    <rect width="260" height="320" fill="white" />
                    <ellipse cx="130" cy="156" rx="92" ry="120" fill="black" />
                  </mask>
                </defs>
                <rect
                  width="260"
                  height="320"
                  fill="rgba(10,10,14,0.6)"
                  mask="url(#vv-oval-cutout)"
                />
                <ellipse
                  cx="130"
                  cy="156"
                  rx="92"
                  ry="120"
                  fill="none"
                  stroke={trackStroke}
                  strokeWidth="4"
                  style={{ transition: 'stroke 180ms ease' }}
                />
                <ellipse
                  cx="130"
                  cy="156"
                  rx="92"
                  ry="120"
                  fill="none"
                  stroke={ringStroke}
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray="670"
                  strokeDashoffset={670 - (670 * overallProgress) / 100}
                  style={{ transition: 'stroke-dashoffset 160ms ease, stroke 180ms ease' }}
                />
              </svg>
              <span className={`vv-lock-pill is-${faceLock}`}>{lockBadge}</span>
              {promptCopy.arrow === 'left' && faceLock === 'locked' && (
                <span className="vv-dir-arrow is-left" aria-hidden="true">‹</span>
              )}
              {promptCopy.arrow === 'right' && faceLock === 'locked' && (
                <span className="vv-dir-arrow is-right" aria-hidden="true">›</span>
              )}
              <span className="vv-percent tabular-nums">{overallProgress}%</span>
            </div>

            <div className="vv-prompt-box" role="status" aria-live="polite">
              <p className="vv-prompt-step tabular-nums">
                Step {stepIndex + 1} of {stepOrder.length}
              </p>
              <h3>{promptCopy.title}</h3>
              <p className="vv-prompt-sub">{liveHint || promptCopy.subtitle}</p>
            </div>

            <button
              type="button"
              className="vv-ghost-btn"
              onClick={() => {
                stopCamera();
                setStage('intro');
              }}
            >
              Cancel check
            </button>
          </div>
        )}

        {stage === 'analyzing' && (
          <div className="vv-body is-centered">
            <div className="vv-spinner-stage">
              <VeloInlineSpinner size={30} />
            </div>
            <h3>Checking liveness &amp; updating status</h3>
            <p className="vv-lead">
              Your camera is now off. Confirming your 3D face proof and activating your verified
              tick…
            </p>
          </div>
        )}

        {stage === 'verified' && (
          <div className="vv-body is-centered">
            <div className="vv-success-badge" aria-hidden="true">
              <svg width="36" height="36" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2l2.4 2.1 3.1-.4.9 3 2.7 1.6-.6 3.1 1.6 2.7-2.1 2.4.4 3.1-3 .9-1.6 2.7-3.1-.6-2.7 1.6-2.4-2.1-3.1.4-.9-3-2.7-1.6.6-3.1L2 12l2.1-2.4-.4-3.1 3-.9 1.6-2.7 3.1.6L12 2zm-1.1 13.4l5.2-5.2-1.4-1.4-3.8 3.8-1.8-1.8-1.4 1.4 3.2 3.2z" />
              </svg>
            </div>
            <h3>You’re video verified</h3>
            <p className="vv-lead">
              Your blue verified tick is now live across Discover, Explore, and your profile. Raw
              camera frames were discarded immediately.
            </p>
            <p className="vv-meta-note tabular-nums">
              {scoreDisplay ? `Liveness confidence: ${scoreDisplay}%` : 'Automated check passed'}
              {formattedDate ? ` · ${formattedDate}` : ''}
            </p>
            <button type="button" className="vv-primary-btn" onClick={onClose}>
              Done
            </button>
          </div>
        )}

        {stage === 'failed' && (
          <div className="vv-body is-centered">
            <div className="vv-fail-badge" aria-hidden="true">
              !
            </div>
            <h3>Verification wasn’t completed</h3>
            <p className="vv-lead">{errorReason}</p>
            <div className="vv-btn-row">
              <button
                type="button"
                className="vv-primary-btn"
                onClick={() => void startVerification()}
              >
                Try again
              </button>
              <button
                type="button"
                className="vv-ghost-btn"
                onClick={() => {
                  stopCamera();
                  onClose();
                }}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </section>
    </div>,
    document.body
  );
}
