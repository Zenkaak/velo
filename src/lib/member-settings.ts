'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  audienceToInterestedIn,
  normalizeProfileExtras,
  type VeloPrefsState,
  type VeloProfileExtras,
  type VeloSettingsState,
  type VeloFriend,
} from '@/lib/velo-local';

export type MemberSettingsRecord = {
  preferences: Partial<VeloPrefsState>;
  settings: Partial<VeloSettingsState>;
  profile_extras: Partial<VeloProfileExtras>;
  double_date_friends: VeloFriend[];
};

export function cleanProfileExtras(extras: Partial<VeloProfileExtras> | VeloProfileExtras): VeloProfileExtras {
  const safe = normalizeProfileExtras(extras);
  const durableCaptions: Record<string, string> = {};
  for (const [url, text] of Object.entries(safe.photoCaptions ?? {})) {
    if (/^(\/[^/]|https?:\/\/)/i.test(url) && text.trim()) {
      durableCaptions[url] = text.trim().slice(0, 120);
    }
  }
  return {
    ...safe,
    // Data URLs and blob URLs are device-local payloads, not durable profile assets.
    extraPhotos: safe.extraPhotos.filter(url => /^(\/[^/]|https?:\/\/)/i.test(url)),
    photoCaptions: durableCaptions,
    voicePromptTitle: (safe.voicePromptTitle ?? '').trim().slice(0, 80) || 'A quick voice intro from me',
    voiceAudioUrl: /^https?:\/\//i.test(safe.voiceAudioUrl ?? '') ? safe.voiceAudioUrl.trim() : '',
  };
}

export async function loadMemberSettings(client: SupabaseClient, userId: string) {
  const { data, error } = await client
    .from('member_settings')
    .select('preferences, settings, profile_extras, double_date_friends')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as MemberSettingsRecord | null;
}

// Serialize writes per member. Settings screens can fire several full-object
// preference saves quickly; without ordering, an older request may finish last
// and replace the newest selection in the JSON column.
const memberSettingsWriteQueues = new Map<string, Promise<void>>();

export async function saveMemberSettings(
  client: SupabaseClient,
  userId: string,
  patch: Partial<MemberSettingsRecord>
) {
  const previous = memberSettingsWriteQueues.get(userId) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(async () => {
    // Never write settings for a stale or different browser session.
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError) throw authError;
    if (!user || user.id !== userId) {
      throw new Error('Your session changed before preferences could be saved. Please sign in again.');
    }

    // Upsert the exact member row and require a returned row. A zero-row
    // UPDATE followed by a duplicate INSERT must never be reported as success.
    const { data, error } = await client
      .from('member_settings')
      .upsert({ user_id: userId, ...patch }, { onConflict: 'user_id' })
      .select('user_id')
      .single();
    if (error) throw error;
    if (!data || data.user_id !== userId) {
      throw new Error('Preferences were not confirmed as saved. Please try again.');
    }
  });
  memberSettingsWriteQueues.set(userId, current);
  try {
    await current;
  } finally {
    if (memberSettingsWriteQueues.get(userId) === current) {
      memberSettingsWriteQueues.delete(userId);
    }
  }
}

export async function syncAudienceToProfile(
  client: SupabaseClient,
  userId: string,
  lookingForAudience: string
) {
  const normalized = audienceToInterestedIn(lookingForAudience);
  const { error } = await client
    .from('profiles')
    .update({ interested_in: [normalized], updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (error) throw error;
}

export async function syncMemberLocation(
  client: SupabaseClient,
  latitude: number,
  longitude: number
) {
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new Error('Invalid location coordinates.');
  }
  const { error } = await client.rpc('update_member_presence', {
    p_latitude: latitude,
    p_longitude: longitude,
  });
  if (error) throw error;
}
