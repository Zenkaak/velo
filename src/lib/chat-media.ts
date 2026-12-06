'use client';

import type { SupabaseClient } from '@supabase/supabase-js';

export const CHAT_MEDIA_BUCKET = 'chat-media';
export const VOICE_INTROS_BUCKET = 'voice-intros';

const MEDIA_PATH_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[a-zA-Z0-9._-]+\.(?:jpg|jpeg|png|webp|webm|mp4|m4a|ogg|mp3|wav|aac)$/i;

export type ParsedPhotoMessage = {
  path: string;
  caption: string;
};

export type ParsedVoiceMessage = {
  path: string;
  durationSec: number;
};

export function isValidChatMediaPath(rawPath: string, expectedMatchId?: string): boolean {
  const path = rawPath.trim();
  if (!path || path.includes('..') || path.includes('\\') || path.includes('?') || path.includes('#') || path.includes(':')) {
    return false;
  }
  if (!MEDIA_PATH_RE.test(path)) return false;
  if (expectedMatchId && !path.toLowerCase().startsWith(`${expectedMatchId.toLowerCase()}/`)) {
    return false;
  }
  return true;
}

export function isSafeHttpOrRelativeUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeAudioUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (/^(blob:|https?:\/\/)/i.test(trimmed)) {
    if (trimmed.startsWith('blob:')) return true;
    return isSafeHttpOrRelativeUrl(trimmed);
  }
  return false;
}

export function buildPhotoMessageBody(path: string, caption?: string): string {
  const cleanCaption = (caption ?? '').trim().slice(0, 280);
  return cleanCaption ? `[img:${path}]\n${cleanCaption}` : `[img:${path}]`;
}

export function parsePhotoMessage(body: string | null | undefined, expectedMatchId?: string): ParsedPhotoMessage | null {
  if (!body) return null;
  const trimmed = body.trim();
  const match = trimmed.match(/^\[img:([^\]]+)\](?:\n([\s\S]*))?$/i);
  if (!match) return null;
  const path = match[1]?.trim() ?? '';
  if (!isValidChatMediaPath(path, expectedMatchId)) return null;
  return {
    path,
    caption: (match[2] ?? '').trim().slice(0, 280),
  };
}

export function buildVoiceMessageBody(path: string, durationSec: number): string {
  const clamped = Math.max(1, Math.min(120, Math.round(durationSec)));
  return `[audio:${path}|${clamped}]`;
}

export function parseVoiceMessage(body: string | null | undefined, expectedMatchId?: string): ParsedVoiceMessage | null {
  if (!body) return null;
  const trimmed = body.trim();
  const match = trimmed.match(/^\[audio:([^|\]]+)\|(\d{1,3})\]$/i);
  if (!match) return null;
  const path = match[1]?.trim() ?? '';
  if (!isValidChatMediaPath(path, expectedMatchId)) return null;
  const dur = Number(match[2]);
  return {
    path,
    durationSec: Number.isFinite(dur) ? Math.max(1, Math.min(120, dur)) : 1,
  };
}

export function parseGifMessage(body: string | null | undefined): string | null {
  if (!body) return null;
  const trimmed = body.trim();
  if (!trimmed.startsWith('[gif:') || !trimmed.endsWith(']')) return null;
  const inner = trimmed.slice(5, -1).trim();
  return isSafeHttpOrRelativeUrl(inner) ? inner : null;
}

export function formatVoiceDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatChatMessagePreview(body: string | null | undefined): string {
  if (!body) return '';
  if (parsePhotoMessage(body)) {
    const parsed = parsePhotoMessage(body);
    return parsed?.caption ? `Photo · ${parsed.caption}` : 'Sent a photo';
  }
  if (parseVoiceMessage(body)) {
    const parsed = parseVoiceMessage(body);
    return parsed ? `Voice note (${formatVoiceDuration(parsed.durationSec)})` : 'Sent a voice note';
  }
  if (parseGifMessage(body)) {
    return 'Sent a GIF';
  }
  return body.trim();
}

export async function resolveSignedChatMediaUrls(
  client: SupabaseClient,
  paths: string[],
  expectedMatchId?: string
): Promise<Record<string, string>> {
  const uniquePaths = Array.from(
    new Set(
      paths
        .map(p => p.trim())
        .filter(p => isValidChatMediaPath(p, expectedMatchId))
    )
  );
  if (uniquePaths.length === 0) return {};

  const { data, error } = await client.storage
    .from(CHAT_MEDIA_BUCKET)
    .createSignedUrls(uniquePaths, 3600);

  if (error || !data) return {};
  const map: Record<string, string> = {};
  for (const item of data) {
    if (item.path && item.signedUrl && !item.error) {
      map[item.path] = item.signedUrl;
    }
  }
  return map;
}
