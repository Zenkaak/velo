'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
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
  return {
    ...safe,
    // Data URLs and blob URLs are device-local photo payloads, not durable profile assets.
    extraPhotos: safe.extraPhotos.filter(url => /^(\/[^/]|https?:\/\/)/i.test(url)),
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

export async function saveMemberSettings(
  client: SupabaseClient,
  userId: string,
  patch: Partial<MemberSettingsRecord>
) {
  const { data, error } = await client
    .from('member_settings')
    .update(patch)
    .eq('user_id', userId)
    .select('user_id')
    .maybeSingle();
  if (error) throw error;
  if (data) return;

  const { error: insertError } = await client
    .from('member_settings')
    .insert({ user_id: userId, ...patch });
  if (insertError?.code === '23505') {
    const retry = await client.from('member_settings').update(patch).eq('user_id', userId);
    if (retry.error) throw retry.error;
    return;
  }
  if (insertError) throw insertError;
}
