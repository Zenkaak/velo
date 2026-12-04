'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { VeloInlineSpinner } from '@/components/VeloLoader';

type ChallengeStep = 'center' | 'turnLeft' | 'turnRight' | 'smile';
type ModalStage = 'intro' | 'requesting' | 'scanning' | 'analyzing' | 'verified' | 'failed';

type BrowserFaceDetector = {
  detect: (source: CanvasImageSource) => Promise<Array<{ boundingBox: DOMRectReadOnly }>>;
};

type Props = {
  open: boolean;
  alreadyVerified?: boolean;
  verifiedAt?: string;
  onClose: () => void;
  onVerified: (result: { verifiedAt: string; livenessScore: number }) => void;
};

const CANVAS_W = 160;
const CANVAS_H = 120;
const STEP_PROMPTS: Record<ChallengeStep, { title: string; subtitle: string }> = {
  center: {
    title: 'Center your face',
    subtitle: 'Look straight at the camera inside the oval in good light.',
  },
  turnLeft: {
    title: 'Turn head slightly left',
    subtitle: 'Slowly turn your face to your left and hold briefly.',
  },
  turnRight: {
    title: 'Turn head slightly right',
    subtitle: 'Now gently turn your face to your right.',
  },
  smile: {
    title: 'Look forward & smile',
    subtitle: 'Return to center with a natural smile to finish.',
  },
};

function computeOvalMetrics(
  curr: Uint8ClampedArray,
  prev: Uint8ClampedArray | null,
  width: number,
  height: number
) {
  const cx = width * 0.5;
  const cy = height * 0.48;
  const rx = width * 0.27;
  const ry = height * 0.37;

  let lumaSum = 0;
  let lumaSqSum = 0;
  let gradSum = 0;
  let ovalCount = 0;
  let outerLumaSum = 0;
  let outerCount = 0;

  let diffTotal = 0;
  let diffLeft = 0;
  let diffRight = 0;
  let diffLower = 0;
  let leftCount = 0;
  let rightCount = 0;
  let lowerCount = 0;

  let weightedX = 0;
  let weightSum = 0;

  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      const idx = (y * width + x) * 4;
      const luma = curr[idx] * 0.299 + curr[idx + 1] * 0.587 + curr[idx + 2] * 0.114;
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      const inOval = nx * nx + ny * ny <= 1;

      if (inOval) {
        ovalCount += 1;
        lumaSum += luma;
        lumaSqSum += luma * luma;

        const rIdx = idx + 4;
        const dIdx = idx + width * 4;
        const gx = Math.abs(luma - (curr[rIdx] * 0.299 + curr[rIdx + 1] * 0.587 + curr[rIdx + 2] * 0.114));
        const gy = Math.abs(luma - (curr[dIdx] * 0.299 + curr[dIdx + 1] * 0.587 + curr[dIdx + 2] * 0.114));
        const g = gx + gy;
        gradSum += g;

        weightedX += nx * (g + 4);
        weightSum += g + 4;

        if (prev) {
          const pLuma = prev[idx] * 0.299 + prev[idx + 1] * 0.587 + prev[idx + 2] * 0.114;
          const d = Math.abs(luma - pLuma);
          diffTotal += d;
          if (nx < 0) {
            diffLeft += d;
            leftCount += 1;
          } else {
            diffRight += d;
            rightCount += 1;
          }
          if (ny > 0.12) {
            diffLower += d;
            lowerCount += 1;
          }
        }
      } else {
        outerCount += 1;
        outerLumaSum += luma;
      }
    }
  }

  const meanLuma = ovalCount ? lumaSum / ovalCount : 0;
  const variance = ovalCount ? Math.max(0, lumaSqSum / ovalCount - meanLuma * meanLuma) : 0;
  const stdLuma = Math.sqrt(variance);
  const meanGrad = ovalCount ? gradSum / ovalCount : 0;
  const outerMean = outerCount ? outerLumaSum / outerCount : meanLuma;
  const fgContrast = Math.abs(meanLuma - outerMean);
  const centroidX = weightSum ? weightedX / weightSum : 0;

  return {
    meanLuma,
    stdLuma,
    meanGrad,
    fgContrast,
    centroidX,
    motionAvg: prev && ovalCount ? diffTotal / ovalCount : 0,
    motionLeft: prev && leftCount ? diffLeft / leftCount : 0,
    motionRight: prev && rightCount ? diffRight / rightCount : 0,
    motionLower: prev && lowerCount ? diffLower / lowerCount : 0,
  };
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
  const [errorReason, setErrorReason] = useState('');
  const [verifiedTimestamp, setVerifiedTimestamp] = useState(verifiedAt);
  const [scoreDisplay, setScoreDisplay] = useState<number | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<number | null>(null);
  const detectorRef = useRef<BrowserFaceDetector | null>(null);
  const stepOrderRef = useRef<ChallengeStep[]>(['center', 'turnLeft', 'turnRight', 'smile']);
  const stepIndexRef = useRef(0);
  const submittingRef = useRef(false);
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
    framesSampled: 0,
    lightingSamples: [] as number[],
    sharpnessSamples: [] as number[],
    presenceSamples: [] as number[],
    motionSamples: [] as number[],
    baselineCentroidX: 0,
    baselineSamples: 0,
    holdTicks: 0,
    peakLeft: 0,
    peakRight: 0,
    peakSmile: 0,
    usedFaceDetector: false,
    lastFaceCheckMs: 0,
    lastFaceInOval: false,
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
    setStage('intro');
    setStepIndex(0);
    setStepProgress(0);
    setErrorReason('');
    setLiveHint('Position your face inside the oval guide.');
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
      const lightingScore = Math.min(1, Math.max(0, avg(t.lightingSamples)));
      const sharpnessScore = Math.min(1, Math.max(0, avg(t.sharpnessSamples)));
      const facePresenceScore = Math.min(1, Math.max(0, avg(t.presenceSamples)));
      const motionLeftScore = Math.min(1, Math.max(0, t.peakLeft));
      const motionRightScore = Math.min(1, Math.max(0, t.peakRight));
      const smileScore = Math.min(1, Math.max(0, t.peakSmile));

      const meanMotion = avg(t.motionSamples);
      const motionVar = t.motionSamples.length
        ? t.motionSamples.reduce((acc, m) => acc + Math.pow(m - meanMotion, 2), 0) / t.motionSamples.length
        : 0;
      const frameVariance = Math.min(1, Math.sqrt(motionVar) * 4 + meanMotion * 0.5);

      const saltBytes = new TextEncoder().encode(`velo-v1:${t.startedAt}:${Date.now()}:${Math.random()}`);
      const frameHash = await sha256Hex([...t.proofSnapshots, saltBytes]);
      // Immediately clear captured frame bytes from memory
      t.proofSnapshots = [];
      t.prevFrame = null;

      const durationMs = Math.max(1000, Date.now() - t.startedAt);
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
          startedAt: t.startedAt,
          durationMs,
          framesSampled: t.framesSampled,
          lightingScore,
          sharpnessScore,
          facePresenceScore,
          motionLeftScore,
          motionRightScore,
          smileScore,
          frameVariance,
          usedFaceDetector: t.usedFaceDetector,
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
          payload.reason || payload.error || 'Automatic verification could not confirm liveness. Please try again.'
        );
        setStage('failed');
        return;
      }

      const finalTime = payload.verifiedAt || new Date().toISOString();
      const finalScore = typeof payload.livenessScore === 'number' ? payload.livenessScore : 0.92;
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

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErrorReason('This browser does not support live camera access. Please open VELO in a modern browser.');
      setStage('failed');
      return;
    }

    // Randomize left/right turn sequence each session
    const order: ChallengeStep[] =
      Math.random() > 0.5
        ? ['center', 'turnLeft', 'turnRight', 'smile']
        : ['center', 'turnRight', 'turnLeft', 'smile'];
    stepOrderRef.current = order;
    stepIndexRef.current = 0;
    setStepOrder(order);
    setStepIndex(0);
    setStepProgress(0);
    setStage('requesting');

    // Initialize optional native FaceDetector API when browser supports it
    const win = window as unknown as { FaceDetector?: new (opts: { fastMode?: boolean; maxDetectedFaces?: number }) => BrowserFaceDetector };
    if (typeof win.FaceDetector === 'function') {
      try {
        detectorRef.current = new win.FaceDetector({ fastMode: true, maxDetectedFaces: 1 });
      } catch {
        detectorRef.current = null;
      }
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
      });
      streamRef.current = stream;
      setStage('scanning');

      telemetryRef.current = {
        startedAt: Date.now(),
        framesSampled: 0,
        lightingSamples: [],
        sharpnessSamples: [],
        presenceSamples: [],
        motionSamples: [],
        baselineCentroidX: 0,
        baselineSamples: 0,
        holdTicks: 0,
        peakLeft: 0,
        peakRight: 0,
        peakSmile: 0,
        usedFaceDetector: false,
        lastFaceCheckMs: 0,
        lastFaceInOval: false,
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
        if (!video || !streamRef.current) return;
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
          if (!v || v.readyState < 2 || v.videoWidth === 0) return;

          const t = telemetryRef.current;
          // Auto-timeout after 55 seconds so camera is never left running indefinitely
          if (Date.now() - t.startedAt > 55_000) {
            stopCamera();
            setErrorReason('Verification timed out. Make sure you are in good lighting and follow each prompt slowly.');
            setStage('failed');
            return;
          }

          ctx.drawImage(v, 0, 0, CANVAS_W, CANVAS_H);
          const imageData = ctx.getImageData(0, 0, CANVAS_W, CANVAS_H);
          const curr = imageData.data;
          const m = computeOvalMetrics(curr, t.prevFrame, CANVAS_W, CANVAS_H);

          // Copy current frame for next diff
          t.prevFrame = new Uint8ClampedArray(curr);
          t.framesSampled += 1;

          // Optional native FaceDetector check every ~450ms
          const nowMs = performance.now();
          if (detectorRef.current && nowMs - t.lastFaceCheckMs > 420) {
            t.lastFaceCheckMs = nowMs;
            void detectorRef.current
              .detect(canvas)
              .then(faces => {
                t.usedFaceDetector = true;
                if (faces.length > 0) {
                  const box = faces[0].boundingBox;
                  const fcx = box.x + box.width / 2;
                  const fcy = box.y + box.height / 2;
                  const inBounds =
                    fcx > CANVAS_W * 0.22 &&
                    fcx < CANVAS_W * 0.78 &&
                    fcy > CANVAS_H * 0.16 &&
                    fcy < CANVAS_H * 0.84 &&
                    box.width > CANVAS_W * 0.18;
                  t.lastFaceInOval = inBounds;
                } else {
                  t.lastFaceInOval = false;
                }
              })
              .catch(() => {
                detectorRef.current = null;
              });
          }

          // Normalized lighting quality (ideal mean luma 68..205)
          const lightScore =
            m.meanLuma < 32
              ? m.meanLuma / 64
              : m.meanLuma > 236
                ? Math.max(0, (255 - m.meanLuma) / 38)
                : m.meanLuma < 68
                  ? 0.5 + ((m.meanLuma - 32) / 36) * 0.5
                  : m.meanLuma > 205
                    ? 0.5 + ((236 - m.meanLuma) / 31) * 0.5
                    : 1;

          // Sharpness / detail score (flat covered lens yields near 0)
          const sharpScore = Math.min(1, m.meanGrad / 16 + m.stdLuma / 68);
          const fallbackPresence =
            m.stdLuma > 16 && m.meanGrad > 4.2 && (m.fgContrast > 4 || m.stdLuma > 26)
              ? Math.min(1, 0.58 + m.stdLuma / 95 + m.meanGrad / 45)
              : 0.2;
          const presenceScore = t.usedFaceDetector ? (t.lastFaceInOval ? 0.96 : 0.25) : fallbackPresence;

          const normMotion = Math.min(1, m.motionAvg / 14);
          t.lightingSamples.push(lightScore);
          t.sharpnessSamples.push(sharpScore);
          t.presenceSamples.push(presenceScore);
          if (t.framesSampled > 1) t.motionSamples.push(normMotion);

          // Early quality hints
          if (m.meanLuma < 38) {
            setLiveHint('Too dark — face a window or brighter light.');
            return;
          }
          if (m.meanLuma > 236) {
            setLiveHint('Too bright — avoid direct glare behind or on you.');
            return;
          }
          if (m.stdLuma < 14 || m.meanGrad < 3.6) {
            setLiveHint('Camera looks covered or blurry — hold clearly in frame.');
            return;
          }
          if (presenceScore < 0.45) {
            setLiveHint('Move your face closer into the center of the oval.');
            return;
          }

          const currentStep = stepOrderRef.current[stepIndexRef.current];

          if (currentStep === 'center') {
            setLiveHint('Hold steady inside the oval…');
            t.baselineCentroidX =
              (t.baselineCentroidX * t.baselineSamples + m.centroidX) / (t.baselineSamples + 1);
            t.baselineSamples += 1;
            t.holdTicks += 1;
            const pct = Math.min(100, Math.round((t.holdTicks / 8) * 100));
            setStepProgress(pct);
            if (t.holdTicks >= 8) {
              t.stepCompleted.centered = true;
              t.proofSnapshots.push(new Uint8Array(curr.subarray(0, 1024)));
              t.holdTicks = 0;
              stepIndexRef.current += 1;
              setStepIndex(stepIndexRef.current);
              setStepProgress(0);
            }
          } else if (currentStep === 'turnLeft') {
            // Mirrored selfie preview: user turning to their left shifts texture/motion laterally
            const shift = Math.abs(m.centroidX - t.baselineCentroidX);
            const directionalMotion = Math.max(m.motionLeft, m.motionRight, m.motionAvg);
            const stepStrength = Math.min(1, directionalMotion / 9.5 + shift * 2.4);
            if (stepStrength > t.peakLeft) t.peakLeft = stepStrength;

            if (directionalMotion > 3.2 || shift > 0.045) {
              t.holdTicks += 1;
              setLiveHint('Great — keep turning smoothly…');
            } else {
              setLiveHint('Slowly turn your head to the left.');
            }
            const pct = Math.min(100, Math.round((t.holdTicks / 6) * 100));
            setStepProgress(pct);
            if (t.holdTicks >= 6 && t.peakLeft >= 0.45) {
              t.stepCompleted.turnLeft = true;
              t.proofSnapshots.push(new Uint8Array(curr.subarray(0, 1024)));
              t.holdTicks = 0;
              stepIndexRef.current += 1;
              setStepIndex(stepIndexRef.current);
              setStepProgress(0);
            }
          } else if (currentStep === 'turnRight') {
            const shift = Math.abs(m.centroidX - t.baselineCentroidX);
            const directionalMotion = Math.max(m.motionRight, m.motionLeft, m.motionAvg);
            const stepStrength = Math.min(1, directionalMotion / 9.5 + shift * 2.4);
            if (stepStrength > t.peakRight) t.peakRight = stepStrength;

            if (directionalMotion > 3.2 || shift > 0.045) {
              t.holdTicks += 1;
              setLiveHint('Great — hold that angle a moment…');
            } else {
              setLiveHint('Now gently turn your head to the right.');
            }
            const pct = Math.min(100, Math.round((t.holdTicks / 6) * 100));
            setStepProgress(pct);
            if (t.holdTicks >= 6 && t.peakRight >= 0.45) {
              t.stepCompleted.turnRight = true;
              t.proofSnapshots.push(new Uint8Array(curr.subarray(0, 1024)));
              t.holdTicks = 0;
              stepIndexRef.current += 1;
              setStepIndex(stepIndexRef.current);
              setStepProgress(0);
            }
          } else if (currentStep === 'smile') {
            const smileStrength = Math.min(1, m.motionLower / 6.5 + m.motionAvg / 10 + 0.2);
            if (smileStrength > t.peakSmile) t.peakSmile = smileStrength;
            if (m.motionLower > 1.8 || m.motionAvg > 2.0 || t.holdTicks > 2) {
              t.holdTicks += 1;
              setLiveHint('Nice smile — finishing automatic check…');
            } else {
              setLiveHint('Look back at the camera and give a natural smile.');
            }
            const pct = Math.min(100, Math.round((t.holdTicks / 7) * 100));
            setStepProgress(pct);
            if (t.holdTicks >= 7 && Date.now() - t.startedAt >= 2800) {
              t.stepCompleted.smileHold = true;
              t.proofSnapshots.push(new Uint8Array(curr.subarray(0, 1024)));
              void finishAndSubmit();
            }
          }
        }, 140);
      }, 60);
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
    }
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

  const formattedDate = verifiedTimestamp
    ? new Date(verifiedTimestamp).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : '';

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
              Complete a quick 10-second live camera check. Our system automatically checks real
              movement and updates your verified status right away.
            </p>

            <ol className="vv-steps-list">
              <li>
                <strong>01. Center your face</strong> in bright, even light inside the guide oval.
              </li>
              <li>
                <strong>02. Follow two gentle head turns</strong> (left and right) to confirm live
                presence.
              </li>
              <li>
                <strong>03. Smile naturally</strong> — your raw video is never uploaded or stored
                and stops immediately.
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
                  fill="rgba(10,10,14,0.58)"
                  mask="url(#vv-oval-cutout)"
                />
                <ellipse
                  cx="130"
                  cy="156"
                  rx="92"
                  ry="120"
                  fill="none"
                  stroke="rgba(255,255,255,0.28)"
                  strokeWidth="4"
                />
                <ellipse
                  cx="130"
                  cy="156"
                  rx="92"
                  ry="120"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray="670"
                  strokeDashoffset={670 - (670 * overallProgress) / 100}
                  style={{ transition: 'stroke-dashoffset 180ms ease' }}
                />
              </svg>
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
              Your camera is now off. Confirming your automated check and activating your verified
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
