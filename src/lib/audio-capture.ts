'use client';

function isRetryableAudioError(error: unknown): boolean {
  if (!error) return false;
  const name = error instanceof DOMException || error instanceof Error ? error.name : '';
  const msg = error instanceof Error ? error.message : String(error);
  return (
    name === 'NotReadableError' ||
    name === 'AbortError' ||
    name === 'OverconstrainedError' ||
    name === 'TrackStartError' ||
    /could not start audio source|audio source|track start|hardware|notreadable/i.test(msg)
  );
}

export async function requestMicrophoneStream(options?: {
  video?: boolean | MediaTrackConstraints;
}): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone access requires HTTPS in a supported browser.');
  }

  const wantsVideo = Boolean(options?.video);
  const videoConstraint = options?.video ?? false;

  const attempts: Array<{ constraints: MediaStreamConstraints; delayMs: number }> = [
    {
      constraints: {
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: videoConstraint,
      },
      delayMs: 0,
    },
    {
      // Many Android / Chromium audio HAL locks fail when WebRTC audio processing constraints are requested immediately
      // after stopping another stream or audio element; bare `{ audio: true }` succeeds cleanly after a short settle delay.
      constraints: {
        audio: true,
        video: wantsVideo ? true : false,
      },
      delayMs: 280,
    },
  ];

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i += 1) {
    const attempt = attempts[i];
    if (attempt.delayMs > 0) {
      await new Promise(resolve => setTimeout(resolve, attempt.delayMs));
    }
    try {
      return await navigator.mediaDevices.getUserMedia(attempt.constraints);
    } catch (error) {
      lastError = error;
      if (!isRetryableAudioError(error) || i === attempts.length - 1) {
        throw error;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Could not access microphone.');
}

export function formatAudioCaptureError(error: unknown, fallbackMessage: string): string {
  const name = error instanceof DOMException || error instanceof Error ? error.name : '';
  const msg = error instanceof Error ? error.message : '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || /permission denied/i.test(msg)) {
    return 'Microphone permission was blocked. Allow microphone access in your browser site settings and try again.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || /requested device not found/i.test(msg)) {
    return 'No working microphone was detected on this device.';
  }
  if (
    name === 'NotReadableError' ||
    name === 'TrackStartError' ||
    /could not start audio source|notreadable/i.test(msg)
  ) {
    return 'Your microphone is busy in another app or tab. Close other voice/video apps or calls, then tap retry.';
  }
  return msg || fallbackMessage;
}
