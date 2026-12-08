'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  audienceToInterestedIn,
  hasExplicitAudience,
  interestedInToAudience,
  normalizePrefs,
  normalizeProfileExtras,
  normalizeSettings,
  registerVeloCacheClearer,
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

export type PersistedMemberSettingsRow = MemberSettingsRecord & {
  user_id: string;
  updated_at?: string;
};

export function resolveInitialPrefs(
  rawPreferences: unknown,
  profileInterestedIn?: string[] | null
): VeloPrefsState {
  const normalized = normalizePrefs(rawPreferences);
  if (!hasExplicitAudience(rawPreferences) && Array.isArray(profileInterestedIn) && profileInterestedIn.length > 0) {
    return {
      ...normalized,
      lookingForAudience: interestedInToAudience(profileInterestedIn),
    };
  }
  return normalized;
}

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

const SETTINGS_CACHE_TTL_MS = 15_000;
const memberSettingsCache = new Map<string, { data: MemberSettingsRecord | null; expiresAt: number }>();
const memberSettingsInFlight = new Map<string, Promise<MemberSettingsRecord | null>>();

export function invalidateMemberSettingsCache(userId?: string) {
  if (userId) {
    memberSettingsCache.delete(userId);
    memberSettingsInFlight.delete(userId);
    return;
  }
  memberSettingsCache.clear();
  memberSettingsInFlight.clear();
}

registerVeloCacheClearer(() => {
  memberSettingsCache.clear();
  memberSettingsInFlight.clear();
});

export async function loadMemberSettings(
  client: SupabaseClient,
  userId: string,
  forceRefresh = false
): Promise<MemberSettingsRecord | null> {
  if (!forceRefresh) {
    const cached = memberSettingsCache.get(userId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const existing = memberSettingsInFlight.get(userId);
    if (existing) {
      return existing;
    }
  }

  const req = (async () => {
    const { data, error } = await client
      .from('member_settings')
      .select('preferences, settings, profile_extras, double_date_friends')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    const record = (data ?? null) as MemberSettingsRecord | null;
    memberSettingsCache.set(userId, {
      data: record,
      expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS,
    });
    return record;
  })().finally(() => {
    memberSettingsInFlight.delete(userId);
  });

  memberSettingsInFlight.set(userId, req);
  return req;
}

// Serialize writes per member. Settings screens can fire several full-object
// preference saves quickly; without ordering, an older request may finish last
// and replace the newest selection in the JSON column.
const memberSettingsWriteQueues = new Map<string, Promise<unknown>>();

function enqueueMemberWrite<T>(userId: string, work: () => Promise<T>): Promise<T> {
  const previous = memberSettingsWriteQueues.get(userId) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(work);
  memberSettingsWriteQueues.set(userId, current);
  return current.finally(() => {
    if (memberSettingsWriteQueues.get(userId) === current) {
      memberSettingsWriteQueues.delete(userId);
    }
  });
}

async function assertActiveSessionUser(client: SupabaseClient, userId: string) {
  // Never write settings for a stale or different browser session.
  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser();
  if (authError) throw authError;
  if (!user || user.id !== userId) {
    throw new Error('Your session changed before preferences could be saved. Please sign in again.');
  }
  return user;
}

export async function ensureMemberSettingsRow(
  client: SupabaseClient,
  userId: string,
  initial: MemberSettingsRecord
): Promise<void> {
  return enqueueMemberWrite(userId, async () => {
    await assertActiveSessionUser(client, userId);
    // Use ignoreDuplicates (ON CONFLICT DO NOTHING) so initial row seeding can
    // never overwrite an existing member's saved preferences or settings.
    const { error } = await client
      .from('member_settings')
      .upsert(
        {
          user_id: userId,
          preferences: normalizePrefs(initial.preferences),
          settings: normalizeSettings(initial.settings),
          profile_extras: cleanProfileExtras(initial.profile_extras),
          double_date_friends: Array.isArray(initial.double_date_friends)
            ? initial.double_date_friends
            : [],
        },
        { onConflict: 'user_id', ignoreDuplicates: true }
      );
    if (error) throw error;
    invalidateMemberSettingsCache(userId);
  });
}

export async function saveMemberSettings(
  client: SupabaseClient,
  userId: string,
  patch: Partial<MemberSettingsRecord>
): Promise<PersistedMemberSettingsRow> {
  return enqueueMemberWrite(userId, async () => {
    await assertActiveSessionUser(client, userId);

    const payload: Record<string, unknown> = { user_id: userId };
    if (patch.preferences !== undefined) {
      payload.preferences = normalizePrefs(patch.preferences);
    }
    if (patch.settings !== undefined) {
      payload.settings = normalizeSettings(patch.settings);
    }
    if (patch.profile_extras !== undefined) {
      payload.profile_extras = cleanProfileExtras(patch.profile_extras);
    }
    if (patch.double_date_friends !== undefined) {
      payload.double_date_friends = Array.isArray(patch.double_date_friends)
        ? patch.double_date_friends
        : [];
    }

    // Upsert only the specified column(s) for the exact member row and require
    // the confirmed persisted row back so triggers and persistence are verified.
    const { data, error } = await client
      .from('member_settings')
      .upsert(payload, { onConflict: 'user_id' })
      .select('user_id, preferences, settings, profile_extras, double_date_friends, updated_at')
      .single();
    if (error) throw error;
    if (!data || data.user_id !== userId) {
      throw new Error('Preferences were not confirmed as saved. Please try again.');
    }
    const saved = data as PersistedMemberSettingsRow;
    memberSettingsCache.set(userId, {
      data: {
        preferences: saved.preferences,
        settings: saved.settings,
        profile_extras: saved.profile_extras,
        double_date_friends: saved.double_date_friends,
      },
      expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS,
    });
    return saved;
  });
}

// Safely update a subset of fields inside preferences and/or settings without
// risking overwriting unrelated keys (such as distanceUnit or discovery filters)
// with stale client state or defaults.
export async function patchMemberSettings(
  client: SupabaseClient,
  userId: string,
  partial: {
    preferences?: Partial<VeloPrefsState>;
    settings?: Partial<VeloSettingsState>;
  }
): Promise<PersistedMemberSettingsRow> {
  return enqueueMemberWrite(userId, async () => {
    await assertActiveSessionUser(client, userId);

    const existing = await loadMemberSettings(client, userId, true);
    const payload: Record<string, unknown> = { user_id: userId };

    if (partial.preferences) {
      const mergedPrefs = normalizePrefs({
        ...(existing?.preferences ?? {}),
        ...partial.preferences,
      });
      payload.preferences = mergedPrefs;
    }

    if (partial.settings) {
      const mergedSettings = normalizeSettings({
        ...(existing?.settings ?? {}),
        ...partial.settings,
      });
      payload.settings = mergedSettings;
    }

    const { data, error } = await client
      .from('member_settings')
      .upsert(payload, { onConflict: 'user_id' })
      .select('user_id, preferences, settings, profile_extras, double_date_friends, updated_at')
      .single();
    if (error) throw error;
    if (!data || data.user_id !== userId) {
      throw new Error('Preferences were not confirmed as saved. Please try again.');
    }
    const saved = data as PersistedMemberSettingsRow;
    memberSettingsCache.set(userId, {
      data: {
        preferences: saved.preferences,
        settings: saved.settings,
        profile_extras: saved.profile_extras,
        double_date_friends: saved.double_date_friends,
      },
      expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS,
    });
    return saved;
  });
}

export async function syncAudienceToProfile(
  client: SupabaseClient,
  userId: string,
  lookingForAudience: string
) {
  await assertActiveSessionUser(client, userId);
  const normalized = audienceToInterestedIn(lookingForAudience);
  const { data, error } = await client
    .from('profiles')
    .update({ interested_in: [normalized], updated_at: new Date().toISOString() })
    .eq('id', userId)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!data || data.id !== userId) {
    throw new Error('Could not sync your audience preference to your profile.');
  }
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
