'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { getPostSignOutPath } from '@/lib/pwa-install';
import MemberNav from '@/components/MemberNav';
import {
  cleanProfileExtras,
  ensureMemberSettingsRow,
  loadMemberSettings,
  resolveInitialPrefs,
  saveMemberSettings,
  syncAudienceToProfile,
} from '@/lib/member-settings';
import { ProfilePageSkeleton, SettingsSkeleton } from '@/components/VeloLoader';
import { isOptimizableImageUrl, optimizePhotoFile } from '@/lib/image-optimize';
import { VOICE_INTROS_BUCKET, formatVoiceDuration, isSafeAudioUrl } from '@/lib/chat-media';
import { applyAppearanceTheme } from '@/lib/theme';
import { buildWhatsAppShareUrl } from '@/lib/social-helpers';
import { computeBlobSha256 } from '@/lib/safety-filter';
import { formatAudioCaptureError, requestMicrophoneStream } from '@/lib/audio-capture';
import type { HighlightPickerKey, InterestTabKey } from '@/components/InterestTabsSheet';
import {
  DEFAULT_PREFS,
  DEFAULT_PROFILE_EXTRAS,
  DEFAULT_SETTINGS,
  audienceToInterestedIn,
  clearVeloLocalCaches,
  hasExplicitAudience,
  interestedInToAudience,
  isSafeImageUrl,
  normalizePrefs,
  normalizeProfileExtras,
  normalizeSettings,
  safeRandomId,
  type RewardMilestoneStatus,
  type VeloPrefsState,
  type VeloProfileExtras,
  type VeloSettingsState,
} from '@/lib/velo-local';

import { type VeloTierId } from '@/components/SwipeExtrasModals';

const MyPhotosEditor = dynamic(() => import('@/components/MyPhotosEditor'), { ssr: false });

const SettingsView = dynamic(() => import('@/components/SettingsView'), {
  ssr: false,
  loading: () => <SettingsSkeleton />,
});
const PushNotificationToggle = dynamic(() => import('@/components/PushNotificationToggle'), { ssr: false });
const BoostSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.BoostSheet), { ssr: false });
const MyBoostsSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.MyBoostsSheet), { ssr: false });
const SuperLikesSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.SuperLikesSheet), { ssr: false });
const MySubscriptionSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.MySubscriptionSheet), { ssr: false });
const PhotoPromptSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.PhotoPromptSheet), { ssr: false });
const TierPerksSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.TierPerksSheet), { ssr: false });
const InterestTabsSheet = dynamic(() => import('@/components/InterestTabsSheet').then(m => m.InterestTabsSheet), { ssr: false });
const ProfileHighlightPickerSheet = dynamic(
  () => import('@/components/InterestTabsSheet').then(m => m.ProfileHighlightPickerSheet),
  { ssr: false }
);
const VideoVerificationModal = dynamic(() => import('@/components/VideoVerificationModal'), { ssr: false });

type Profile = {
  id: string;
  display_name: string | null;
  birth_date: string | null;
  gender: string | null;
  interested_in: string[] | null;
  city: string | null;
  bio: string | null;
  avatar_url: string | null;
  is_complete: boolean | null;
  is_verified?: boolean | null;
  verified_at?: string | null;
};

type ProfileView = 'main' | 'preview' | 'edit' | 'settings';
type StudioSectionTab = 'all' | 'photos' | 'story' | 'lifestyle';

type ProfileVouchRow = {
  id: string;
  token: string;
  friend_name: string | null;
  relationship: string | null;
  quote: string | null;
  status: 'pending' | 'submitted' | 'approved' | 'hidden';
  created_at: string;
  submitted_at: string | null;
};

type RewardStatusPayload = {
  super_likes_balance: number;
  boost_credits: number;
  weekly_perk: {
    is_verified: boolean;
    recent_messages_7d: number;
    no_shows_90d: number;
    last_claimed_at: string | null;
    next_claim_at: string | null;
    eligible_now: boolean;
  };
  milestones: RewardMilestoneStatus[];
};

const MAX_PHOTO_SIZE = 5 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function eighteenYearsAgo() {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 18);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function computeAge(birthDate: string) {
  if (!birthDate) return null;
  const dob = new Date(birthDate);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const monthDiff = today.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) age -= 1;
  return age >= 18 && age <= 120 ? age : null;
}

function formatInterestedIn(value: string) {
  if (value === 'men') return 'Men';
  if (value === 'women') return 'Women';
  if (value === 'non-binary') return 'Non-binary people';
  if (value === 'everyone') return 'Everyone';
  return 'Set preference';
}

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [userEmail, setUserEmail] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [view, setView] = useState<ProfileView>('main');
  const [studioTab, setStudioTab] = useState<StudioSectionTab>('all');

  useEffect(() => {
    if (!profile?.id || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const reqEdit = params.get('edit') === '1';
    const reqView = params.get('view');
    if (!reqEdit && reqView !== 'settings' && reqView !== 'preview') return;
    if (reqEdit) setView('edit');
    else if (reqView === 'settings') setView('settings');
    else if (reqView === 'preview') setView('preview');
    window.history.replaceState({}, '', window.location.pathname);
  }, [profile?.id]);
  const [name, setName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [gender, setGender] = useState('');
  const [interestedIn, setInterestedIn] = useState('');
  const [city, setCity] = useState('');
  const [bio, setBio] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [previewError, setPreviewError] = useState(false);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [extras, setExtras] = useState<VeloProfileExtras>(DEFAULT_PROFILE_EXTRAS);
  const [prefs, setPrefs] = useState<VeloPrefsState>(DEFAULT_PREFS);
  const [settings, setSettings] = useState<VeloSettingsState>(DEFAULT_SETTINGS);
  const [verifiedTier, setVerifiedTier] = useState<'free' | 'plus' | 'gold' | 'platinum'>('free');
  const [membershipStatus, setMembershipStatus] = useState<{
    tier: 'free' | 'plus' | 'gold' | 'platinum';
    hours_remaining?: number | null;
    is_expiring_soon?: boolean;
    recently_expired?: boolean;
    last_tier?: 'plus' | 'gold' | 'platinum' | null;
  } | null>(null);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsSaveError, setSettingsSaveError] = useState('');

  const profileIdRef = useRef<string | null>(null);
  const latestPrefsRef = useRef<VeloPrefsState>(DEFAULT_PREFS);
  const latestSettingsRef = useRef<VeloSettingsState>(DEFAULT_SETTINGS);
  const prefsHydratedRef = useRef(false);
  const tierHydratedRef = useRef(false);
  const lastSavedAudienceRef = useRef<string>(DEFAULT_PREFS.lookingForAudience);
  const lastSavedProfileInterestedInRef = useRef<string>('');
  const prefsEditRevRef = useRef(0);
  const lastSavedPrefsRevRef = useRef(0);
  const settingsEditRevRef = useRef(0);
  const lastSavedSettingsRevRef = useRef(0);
  const prefsDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settingsDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const accountSaveInFlightRef = useRef<Promise<boolean> | null>(null);
  const activeSaveCountRef = useRef(0);
  const accountRefreshInFlightRef = useRef(false);
  const flushAccountWritesRef = useRef<() => Promise<boolean>>(async () => true);

  const [photoPromptOpen, setPhotoPromptOpen] = useState(false);
  const [photosModalOpen, setPhotosModalOpen] = useState(false);
  const [tierSheetOpen, setTierSheetOpen] = useState(false);
  const [tierSheetInitial, setTierSheetInitial] = useState<VeloTierId>('plus');
  const [superLikesSheetOpen, setSuperLikesSheetOpen] = useState(false);
  const [myBoostsOpen, setMyBoostsOpen] = useState(false);
  const [boostSheetOpen, setBoostSheetOpen] = useState(false);
  const [subscriptionsOpen, setSubscriptionsOpen] = useState(false);
  const [interestSheetTab, setInterestSheetTab] = useState<InterestTabKey | null>(null);
  const [highlightPickerKey, setHighlightPickerKey] = useState<HighlightPickerKey | null>(null);
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [brokenExtraUrls, setBrokenExtraUrls] = useState<Record<string, boolean>>({});
  const [mounted, setMounted] = useState(false);
  const [maxBirthDate, setMaxBirthDate] = useState('2008-01-01');
  const previewAge = useMemo(() => (mounted ? computeAge(birthDate) : null), [birthDate, mounted]);
  const previewObjectUrl = useRef<string | null>(null);

  const [boostCredits, setBoostCredits] = useState(0);
  const [boostExpiresAt, setBoostExpiresAt] = useState<string | null>(null);
  const [boostActivating, setBoostActivating] = useState(false);
  const [superLikesCount, setSuperLikesCount] = useState(0);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [vouches, setVouches] = useState<ProfileVouchRow[]>([]);
  const [vouchBusy, setVouchBusy] = useState(false);
  const [vouchModeratingId, setVouchModeratingId] = useState<string | null>(null);
  const [rewardStatus, setRewardStatus] = useState<RewardStatusPayload | null>(null);
  const [claimingRewardKey, setClaimingRewardKey] = useState<string | null>(null);

  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voiceUploading, setVoiceUploading] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voiceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const voiceSecondsRef = useRef(0);

  const [paymentBanner, setPaymentBanner] = useState<{
    tone: 'pending' | 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
    setMaxBirthDate(eighteenYearsAgo());
    const params = new URLSearchParams(window.location.search);
    if (params.get('verify') === '1') {
      setVerifyModalOpen(true);
    }
    if (params.get('payment') !== 'processing') return;

    const ref = params.get('reference') || '';
    window.history.replaceState({}, '', window.location.pathname);
    setPaymentBanner({
      tone: 'pending',
      text: 'Confirming your VELO payment… Your perks will unlock automatically in a few seconds.',
    });

    let active = true;
    let attempts = 0;
    const poll = async () => {
      attempts += 1;
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!active || !session?.access_token) return;

        if (ref) {
          const res = await fetch(`/api/payments/paystack/status?reference=${encodeURIComponent(ref)}`, {
            headers: { Authorization: `Bearer ${session.access_token}` },
            cache: 'no-store',
          });
          const body = (await res.json().catch(() => ({}))) as { status?: string; error?: string };
          if (!active) return;
          if (body.status === 'succeeded') {
            const { data: tierData } = await supabase.rpc('get_my_membership_tier');
            if (tierData === 'plus' || tierData === 'gold' || tierData === 'platinum') {
              setVerifiedTier(tierData);
            }
            setPaymentBanner({
              tone: 'success',
              text: 'Payment confirmed! Your VELO membership and perks are now active.',
            });
            return;
          }
          if (body.status === 'failed' || body.status === 'cancelled') {
            setPaymentBanner({
              tone: 'error',
              text: 'Payment was not completed. No charges were applied.',
            });
            return;
          }
        } else {
          const { data: tierData } = await supabase.rpc('get_my_membership_tier');
          if (!active) return;
          if (tierData === 'plus' || tierData === 'gold' || tierData === 'platinum') {
            setVerifiedTier(tierData);
            setPaymentBanner({
              tone: 'success',
              text: `VELO ${tierData.charAt(0).toUpperCase() + tierData.slice(1)} is active on your account.`,
            });
            return;
          }
        }

        if (attempts < 6 && active) {
          window.setTimeout(() => void poll(), 2500);
        } else if (active) {
          setPaymentBanner({
            tone: 'pending',
            text: 'Payment is still processing. Refresh this page in a moment if your perks have not updated yet.',
          });
        }
      } catch {
        // Retry quietly
      }
    };
    void poll();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (view !== 'edit') return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setView('main');
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [view]);

  async function saveExtras(next: VeloProfileExtras) {
    if (!profile?.id) {
      setMessage('Sign in again before editing your profile.');
      return false;
    }
    const previous = extras;
    setExtras(next);
    try {
      await saveMemberSettings(createClient(), profile.id, { profile_extras: cleanProfileExtras(next) });
      return true;
    } catch (error) {
      setExtras(previous);
      setMessage(error instanceof Error ? error.message : 'Could not save profile details. Please try again.');
      return false;
    }
  }

  const [photoBusy, setPhotoBusy] = useState(false);

  async function uploadProfilePhotoFile(file: File, folder: 'main' | 'extras'): Promise<string> {
    if (!profile) throw new Error('Sign in again before uploading a photo.');
    if (!PHOTO_TYPES.includes(file.type) || file.size > MAX_PHOTO_SIZE) {
      throw new Error('Choose a JPG, PNG, or WebP photo up to 5 MB.');
    }
    const prepared = await optimizePhotoFile(file, { maxDimension: 1280, quality: 0.82 });
    const supabase = createClient();
    const extension = prepared.type === 'image/png' ? 'png' : prepared.type === 'image/webp' ? 'webp' : 'jpg';
    const path =
      folder === 'main'
        ? `${profile.id}/${safeRandomId()}.${extension}`
        : `${profile.id}/extras/${safeRandomId()}.${extension}`;
    const { data: uploaded, error: uploadError } = await supabase.storage
      .from('profile-photos')
      .upload(path, prepared, { cacheControl: '604800', contentType: prepared.type, upsert: false });
    if (uploadError) throw uploadError;
    const { data: publicData } = supabase.storage.from('profile-photos').getPublicUrl(uploaded.path);
    void computeBlobSha256(prepared).then(hash => {
      if (!hash) return;
      void Promise.resolve(
        supabase.rpc('register_profile_photo_hash', {
          p_sha256: hash,
          p_photo_url: publicData.publicUrl,
        })
      ).catch(() => undefined);
    });
    return publicData.publicUrl;
  }

  async function persistAvatarUrl(nextUrl: string | null) {
    if (!profile) return;
    const supabase = createClient();
    const { error } = await supabase
      .from('profiles')
      .update({ avatar_url: nextUrl, updated_at: new Date().toISOString() })
      .eq('id', profile.id);
    if (error) throw error;
    setProfile(curr => (curr ? { ...curr, avatar_url: nextUrl } : curr));
    setPreview(nextUrl ?? '');
    setPreviewError(false);
    setPhoto(null);
  }

  async function addExtraPhoto(file?: File) {
    if (!file || !profile) return;
    if (!PHOTO_TYPES.includes(file.type) || file.size > MAX_PHOTO_SIZE) {
      setMessage('Choose a JPG, PNG, or WebP photo up to 5 MB.');
      return;
    }
    const normalized = normalizeProfileExtras(extras);
    if (normalized.extraPhotos.length >= 8) {
      setMessage('You can add up to 9 photos total.');
      return;
    }
    const localUrl = URL.createObjectURL(file);
    const prevExtras = normalized;
    const optimistic = { ...normalized, extraPhotos: [...normalized.extraPhotos, localUrl].slice(0, 8) };
    setExtras(optimistic);
    setPhotoBusy(true);
    setMessage('Uploading photo…');
    try {
      const publicUrl = await uploadProfilePhotoFile(file, 'extras');
      const savedPhotos = [...prevExtras.extraPhotos, publicUrl].slice(0, 8);
      await saveExtras({ ...prevExtras, extraPhotos: savedPhotos });
      setMessage('Photo added to your profile.');
    } catch (error) {
      setExtras(prevExtras);
      setMessage(error instanceof Error ? error.message : 'Could not upload photo.');
    } finally {
      setPhotoBusy(false);
      URL.revokeObjectURL(localUrl);
    }
  }

  async function handleEditorAddPhoto(file: File) {
    if (!profile) return;
    const hasMain = Boolean(preview && !previewError && isSafeImageUrl(preview));
    if (!hasMain) {
      setPhotoBusy(true);
      setMessage('Uploading photo…');
      try {
        const publicUrl = await uploadProfilePhotoFile(file, 'main');
        await persistAvatarUrl(publicUrl);
        setMessage('Main photo added.');
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Could not upload photo.');
      } finally {
        setPhotoBusy(false);
      }
      return;
    }
    await addExtraPhoto(file);
  }

  async function handleEditorReplacePhoto(index: number, file: File) {
    if (!profile) return;
    setPhotoBusy(true);
    setMessage('Updating photo…');
    try {
      const hasMain = Boolean(preview && !previewError && isSafeImageUrl(preview));
      const publicUrl = await uploadProfilePhotoFile(file, index === 0 ? 'main' : 'extras');
      if (index === 0 && hasMain) {
        await persistAvatarUrl(publicUrl);
      } else {
        const extraIdx = hasMain ? index - 1 : index;
        const normalized = normalizeProfileExtras(extras);
        const nextExtras = [...normalized.extraPhotos];
        nextExtras[extraIdx] = publicUrl;
        await saveExtras({ ...normalized, extraPhotos: nextExtras.slice(0, 8) });
      }
      setMessage('Photo updated.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not update photo.');
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handleEditorRemovePhoto(index: number) {
    if (!profile) return;
    setPhotoBusy(true);
    setMessage('');
    try {
      const normalized = normalizeProfileExtras(extras);
      const hasMain = Boolean(preview && !previewError && isSafeImageUrl(preview));
      const removedUrl = hasMain ? (index === 0 ? preview : normalized.extraPhotos[index - 1]) : normalized.extraPhotos[index];
      const nextCaptions = { ...(normalized.photoCaptions ?? {}) };
      if (removedUrl) delete nextCaptions[removedUrl];

      if (hasMain && index === 0) {
        const [promoted, ...rest] = normalized.extraPhotos;
        await persistAvatarUrl(promoted ?? null);
        await saveExtras({ ...normalized, extraPhotos: rest, photoCaptions: nextCaptions });
      } else {
        const extraIdx = hasMain ? index - 1 : index;
        await saveExtras({
          ...normalized,
          extraPhotos: normalized.extraPhotos.filter((_, i) => i !== extraIdx),
          photoCaptions: nextCaptions,
        });
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not remove photo.');
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handleEditorReorderPhotos(fromIndex: number, toIndex: number) {
    if (!profile || fromIndex === toIndex) return;
    const normalized = normalizeProfileExtras(extras);
    const hasMain = Boolean(preview && !previewError && isSafeImageUrl(preview));
    const combined = hasMain ? [preview, ...normalized.extraPhotos] : [...normalized.extraPhotos];
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= combined.length || toIndex >= combined.length) return;
    const [moved] = combined.splice(fromIndex, 1);
    combined.splice(toIndex, 0, moved);
    const [nextMain, ...nextRest] = combined;

    setPhotoBusy(true);
    try {
      if (nextMain && nextMain !== preview) {
        await persistAvatarUrl(nextMain);
      }
      await saveExtras({ ...normalized, extraPhotos: nextRest.slice(0, 8) });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not reorder photos.');
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handleEditorSaveCaption(photoUrl: string, caption: string) {
    const normalized = normalizeProfileExtras(extras);
    const nextCaptions = { ...(normalized.photoCaptions ?? {}) };
    if (caption.trim()) {
      nextCaptions[photoUrl] = caption.trim().slice(0, 120);
    } else {
      delete nextCaptions[photoUrl];
    }
    await saveExtras({ ...normalized, photoCaptions: nextCaptions });
  }

  useEffect(
    () => () => {
      if (previewObjectUrl.current) URL.revokeObjectURL(previewObjectUrl.current);
      if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
      if (voiceRecorderRef.current && voiceRecorderRef.current.state !== 'inactive') {
        try {
          voiceRecorderRef.current.stop();
        } catch {
          // Ignore recorder shutdown error
        }
      }
      if (voiceStreamRef.current) {
        for (const track of voiceStreamRef.current.getTracks()) track.stop();
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const supabase = createClient();
        const { data: { session }, error: authError } = await supabase.auth.getSession();
        const user = session?.user;
        if (authError) throw authError;
        if (!user) {
          router.replace('/auth');
          return;
        }

        // Start all independent reads concurrently so Profile never waits on a second effect waterfall.
        const memberSettingsPromise = loadMemberSettings(supabase, user.id);
        const auxPromise = Promise.all([
          Promise.resolve(supabase.rpc('get_my_membership_tier')).catch(() => ({ data: 'free', error: true })),
          Promise.resolve(supabase.rpc('get_velo_boost_wallet')).catch(() => ({ data: 0, error: true })),
          Promise.resolve(supabase.rpc('get_velo_super_like_wallet')).catch(() => ({ data: 0, error: true })),
          Promise.resolve(supabase.rpc('get_my_vouches')).catch(() => ({ data: null, error: true })),
          Promise.resolve(supabase.rpc('get_my_reward_status')).catch(() => ({ data: null, error: true })),
          Promise.resolve(supabase.rpc('get_my_membership_status')).catch(() => ({ data: null, error: true })),
        ]);
        void auxPromise.then(([tierRes, boostRes, superRes, vouchRes, rewardRes, statusRes]) => {
          if (!active) return;
          if (!tierRes.error) {
            tierHydratedRef.current = true;
            const t = tierRes.data;
            setVerifiedTier(t === 'plus' || t === 'gold' || t === 'platinum' ? t : 'free');
          }
          if (!boostRes.error) {
            setBoostCredits(Math.max(0, Number(boostRes.data ?? 0)));
          }
          if (!superRes.error) {
            setSuperLikesCount(Math.max(0, Number(superRes.data ?? 0)));
          }
          if (!vouchRes.error && Array.isArray(vouchRes.data)) {
            setVouches(vouchRes.data as ProfileVouchRow[]);
          }
          if (!rewardRes.error && rewardRes.data && typeof rewardRes.data === 'object') {
            const parsed = rewardRes.data as RewardStatusPayload;
            setRewardStatus(parsed);
            if (typeof parsed.boost_credits === 'number') {
              setBoostCredits(Math.max(0, Number(parsed.boost_credits)));
            }
            if (typeof parsed.super_likes_balance === 'number') {
              setSuperLikesCount(Math.max(0, Number(parsed.super_likes_balance)));
            }
          }
          if (!statusRes?.error && statusRes?.data && typeof statusRes.data === 'object') {
            setMembershipStatus(statusRes.data as {
              tier: 'free' | 'plus' | 'gold' | 'platinum';
              hours_remaining?: number | null;
              is_expiring_soon?: boolean;
              recently_expired?: boolean;
              last_tier?: 'plus' | 'gold' | 'platinum' | null;
            });
          }
        });

        // Load the core profile first (with graceful fallback if video-verification columns are not migrated yet).
        let data: Profile | null = null;
        const withVerify = await supabase
          .from('profiles')
          .select('id, display_name, birth_date, gender, interested_in, city, bio, avatar_url, is_complete, is_verified, verified_at')
          .eq('id', user.id)
          .maybeSingle();
        if (withVerify.error) {
          const msg = (withVerify.error.message || '').toLowerCase();
          const code = withVerify.error.code || '';
          if (code === '42703' || msg.includes('is_verified') || msg.includes('verified_at')) {
            const fallback = await supabase
              .from('profiles')
              .select('id, display_name, birth_date, gender, interested_in, city, bio, avatar_url, is_complete')
              .eq('id', user.id)
              .maybeSingle();
            if (fallback.error) throw fallback.error;
            data = fallback.data as Profile | null;
          } else {
            throw withVerify.error;
          }
        } else {
          data = withVerify.data as Profile | null;
        }
        if (!active) return;

        const current = data ?? {
          id: user.id,
          display_name: '',
          birth_date: '',
          gender: '',
          interested_in: [],
          city: '',
          bio: '',
          avatar_url: '',
          is_complete: false,
          is_verified: false,
          verified_at: null,
        };
        const rawAvatar = isSafeImageUrl(current.avatar_url) ? current.avatar_url : '';
        const normalizedProfile: Profile = {
          ...current,
          interested_in: Array.isArray(current.interested_in) ? current.interested_in : [],
          avatar_url: rawAvatar || null,
        };
        profileIdRef.current = user.id;
        setUserEmail(user.email ?? '');
        setIsAdmin(user.app_metadata?.role === 'admin');
        setProfile(normalizedProfile);
        setName(typeof normalizedProfile.display_name === 'string' ? normalizedProfile.display_name : '');
        setBirthDate(typeof normalizedProfile.birth_date === 'string' ? normalizedProfile.birth_date : '');
        setGender(typeof normalizedProfile.gender === 'string' ? normalizedProfile.gender : '');
        const rawInterestedIn = normalizedProfile.interested_in?.[0] ?? '';
        lastSavedProfileInterestedInRef.current = rawInterestedIn
          ? audienceToInterestedIn(interestedInToAudience([rawInterestedIn]))
          : '';
        setInterestedIn(rawInterestedIn);
        setCity(typeof normalizedProfile.city === 'string' ? normalizedProfile.city : '');
        setBio(typeof normalizedProfile.bio === 'string' ? normalizedProfile.bio : '');
        setPreview(rawAvatar);

        // Resolve durable member state after the profile query; both requests ran concurrently.
        // No browser-local preference fallback: changes must follow the member across devices.
        const memberSettings = await memberSettingsPromise;
        if (!active) return;
        const initialPrefs = resolveInitialPrefs(
          memberSettings?.preferences,
          normalizedProfile.interested_in
        );
        const initialSettings = normalizeSettings(memberSettings?.settings ?? DEFAULT_SETTINGS);
        const initialExtras = normalizeProfileExtras(memberSettings?.profile_extras ?? DEFAULT_PROFILE_EXTRAS);
        latestPrefsRef.current = initialPrefs;
        latestSettingsRef.current = initialSettings;
        lastSavedAudienceRef.current = initialPrefs.lookingForAudience;
        prefsHydratedRef.current = true;
        setPrefs(initialPrefs);
        setSettings(initialSettings);
        setBoostExpiresAt(initialSettings.boostExpiresAt || null);
        if (hasExplicitAudience(memberSettings?.preferences)) {
          setInterestedIn(audienceToInterestedIn(initialPrefs.lookingForAudience));
        }
        applyAppearanceTheme(initialSettings.appearance);
        setExtras(initialExtras);
        setSettingsSaveError('');
        setPreviewError(false);
        setBrokenExtraUrls({});
        setLoading(false);
        if (!memberSettings) {
          await ensureMemberSettingsRow(supabase, user.id, {
            preferences: initialPrefs,
            settings: initialSettings,
            profile_extras: cleanProfileExtras(initialExtras),
            double_date_friends: [],
          });
        }
        // Settings rows are persisted only when the member changes settings.
        // Opening Profile should always show the profile page first.
        // Incomplete members can choose Edit explicitly; do not force-open the completion form.
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : 'Could not load your profile.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [router]);

  async function choosePhoto(file?: File) {
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      setMessage('Choose a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > MAX_PHOTO_SIZE) {
      setMessage('Your photo must be 5 MB or smaller.');
      return;
    }
    if (previewObjectUrl.current) URL.revokeObjectURL(previewObjectUrl.current);
    const objectUrl = URL.createObjectURL(file);
    previewObjectUrl.current = objectUrl;
    setPhoto(file);
    setPreview(objectUrl);
    setPreviewError(false);

    if (!profile?.id) return;
    setMessage('Optimizing & saving your main profile photo…');
    try {
      const prepared = await optimizePhotoFile(file, { maxDimension: 1280, quality: 0.82 });
      const supabase = createClient();
      const extension = prepared.type === 'image/png' ? 'png' : prepared.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `${profile.id}/${safeRandomId()}.${extension}`;
      const { data: uploaded, error: uploadError } = await supabase.storage
        .from('profile-photos')
        .upload(path, prepared, { cacheControl: '604800', contentType: prepared.type, upsert: false });
      if (uploadError) throw uploadError;
      const { data: publicData } = supabase.storage.from('profile-photos').getPublicUrl(uploaded.path);
      const avatarUrl = publicData.publicUrl;
      void computeBlobSha256(prepared).then(hash => {
        if (!hash) return;
        void Promise.resolve(
          supabase.rpc('register_profile_photo_hash', {
            p_sha256: hash,
            p_photo_url: avatarUrl,
          })
        ).catch(() => undefined);
      });
      const complete = Boolean(
        name.trim() && birthDate && gender && interestedIn && city.trim() && bio.trim() && avatarUrl
      );
      const { error: dbError } = await supabase
        .from('profiles')
        .update({
          avatar_url: avatarUrl,
          is_complete: complete,
          updated_at: new Date().toISOString(),
        })
        .eq('id', profile.id);
      if (dbError) throw dbError;
      setProfile(prev => (prev ? { ...prev, avatar_url: avatarUrl, is_complete: complete } : prev));
      setPhoto(null);
      setPreview(avatarUrl);
      setMessage('Main profile photo saved.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Photo selected — click Save Photo to retry upload.');
    }
  }

  async function saveProfileChanges(redirectAfter = false) {
    if (!profile) return;
    if (!birthDate || birthDate > maxBirthDate) {
      setMessage('VELO is for adults aged 18 and over. Please enter a valid date of birth.');
      return;
    }
    if (!gender || !interestedIn) {
      setMessage('Please complete your gender and discovery preference.');
      return;
    }

    setBusy(true);
    setMessage('');
    try {
      const supabase = createClient();
      let avatarUrl = profile.avatar_url ?? '';
      if (photo) {
        const prepared = await optimizePhotoFile(photo, { maxDimension: 1280, quality: 0.82 });
        const extension = prepared.type === 'image/png' ? 'png' : prepared.type === 'image/webp' ? 'webp' : 'jpg';
        const path = `${profile.id}/${safeRandomId()}.${extension}`;
        const { data: uploaded, error: uploadError } = await supabase.storage
          .from('profile-photos')
          .upload(path, prepared, { cacheControl: '604800', contentType: prepared.type, upsert: false });
        if (uploadError) throw uploadError;
        const { data: publicData } = supabase.storage.from('profile-photos').getPublicUrl(uploaded.path);
        avatarUrl = publicData.publicUrl;
        void computeBlobSha256(prepared).then(hash => {
          if (!hash) return;
          void Promise.resolve(
            supabase.rpc('register_profile_photo_hash', {
              p_sha256: hash,
              p_photo_url: avatarUrl,
            })
          ).catch(() => undefined);
        });
      }

      const complete = Boolean(
        name.trim() && birthDate && gender && interestedIn && city.trim() && bio.trim() && avatarUrl
      );
      const { error } = await supabase.from('profiles').upsert({
        id: profile.id,
        display_name: name.trim(),
        birth_date: birthDate,
        gender,
        interested_in: [interestedIn],
        city: city.trim(),
        bio: bio.trim(),
        avatar_url: avatarUrl || null,
        is_complete: complete,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      const syncedAudience = interestedInToAudience(interestedIn);
      lastSavedProfileInterestedInRef.current = audienceToInterestedIn(syncedAudience);
      const currentPrefs = latestPrefsRef.current;
      if (currentPrefs.lookingForAudience !== syncedAudience) {
        const syncedPrefs = normalizePrefs({ ...currentPrefs, lookingForAudience: syncedAudience });
        const rev = ++prefsEditRevRef.current;
        latestPrefsRef.current = syncedPrefs;
        setPrefs(syncedPrefs);
        const confirmed = await saveMemberSettings(supabase, profile.id, { preferences: syncedPrefs });
        const confirmedPrefs = normalizePrefs(confirmed.preferences);
        if (rev > lastSavedPrefsRevRef.current) lastSavedPrefsRevRef.current = rev;
        lastSavedAudienceRef.current = confirmedPrefs.lookingForAudience;
        if (prefsEditRevRef.current === rev) {
          latestPrefsRef.current = confirmedPrefs;
          setPrefs(confirmedPrefs);
        }
      }
      const updatedProfile: Profile = {
        ...profile,
        display_name: name.trim(),
        birth_date: birthDate,
        gender,
        interested_in: [interestedIn],
        city: city.trim(),
        bio: bio.trim(),
        avatar_url: avatarUrl || null,
        is_complete: complete,
      };
      setProfile(updatedProfile);
      setPhoto(null);
      if (previewObjectUrl.current) {
        URL.revokeObjectURL(previewObjectUrl.current);
        previewObjectUrl.current = null;
      }
      setPreview(avatarUrl || '');
      setPreviewError(false);
      setMessage(
        complete
          ? 'Your profile is complete. You’re ready to swipe.'
          : 'Your profile has been saved. Add the remaining details and a photo to appear in Swipe.'
      );
      if (redirectAfter && complete) {
        setView('main');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save your profile. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await saveProfileChanges(true);
  }

  async function shareProfile() {
    const shareText = `${name.trim() || 'Member'} on VELO`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'VELO', text: shareText, url: window.location.origin });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(window.location.origin);
        setMessage('Invite link copied to your clipboard.');
      }
    } catch {
      // User dismissed share sheet
    }
  }

  async function logout() {
    clearVeloLocalCaches();
    try {
      await createClient().auth.signOut();
    } catch {
      // Proceed to home even if session is already cleared or unconfigured
    }
    router.replace(getPostSignOutPath());
  }

  useEffect(() => {
    if (!profile?.id) {
      tierHydratedRef.current = false;
      setVerifiedTier('free');
      setBoostCredits(0);
      setBoostExpiresAt(null);
      setSuperLikesCount(0);
    }
  }, [profile?.id]);

  const commitAccountPatch = useCallback(
    async (opts: {
      prefs?: { value: VeloPrefsState; rev: number };
      settings?: { value: VeloSettingsState; rev: number };
    }): Promise<boolean> => {
      const userId = profileIdRef.current;
      if (!userId || !prefsHydratedRef.current) {
        setSettingsSaveError('Sign in again before changing preferences.');
        return false;
      }
      if (!opts.prefs && !opts.settings) return true;

      activeSaveCountRef.current += 1;
      setSettingsSaving(true);
      setSettingsSaveError('');

      const work = (async () => {
        try {
          const client = createClient();
          const patch: { preferences?: VeloPrefsState; settings?: VeloSettingsState } = {};
          let needsAudienceSync = false;
          let targetAudience = '';

          if (opts.prefs) {
            const normalizedPrefs = normalizePrefs(opts.prefs.value);
            patch.preferences = normalizedPrefs;
            targetAudience = normalizedPrefs.lookingForAudience;
            const targetInterestedIn = audienceToInterestedIn(targetAudience);
            needsAudienceSync =
              targetAudience !== lastSavedAudienceRef.current ||
              targetInterestedIn !== lastSavedProfileInterestedInRef.current;
          }
          if (opts.settings) {
            patch.settings = normalizeSettings(opts.settings.value);
          }

          const [confirmed] = await Promise.all([
            saveMemberSettings(client, userId, patch),
            needsAudienceSync ? syncAudienceToProfile(client, userId, targetAudience) : Promise.resolve(),
          ]);

          if (opts.prefs) {
            const confirmedPrefs = normalizePrefs(confirmed.preferences);
            if (opts.prefs.rev > lastSavedPrefsRevRef.current) {
              lastSavedPrefsRevRef.current = opts.prefs.rev;
            }
            if (needsAudienceSync) {
              const confirmedInterestedIn = audienceToInterestedIn(confirmedPrefs.lookingForAudience);
              lastSavedAudienceRef.current = confirmedPrefs.lookingForAudience;
              lastSavedProfileInterestedInRef.current = confirmedInterestedIn;
              setInterestedIn(confirmedInterestedIn);
              setProfile(prev => (prev ? { ...prev, interested_in: [confirmedInterestedIn] } : prev));
            }
            if (prefsEditRevRef.current === opts.prefs.rev) {
              latestPrefsRef.current = confirmedPrefs;
              setPrefs(confirmedPrefs);
            }
          }

          if (opts.settings) {
            const confirmedSettings = normalizeSettings(confirmed.settings);
            if (opts.settings.rev > lastSavedSettingsRevRef.current) {
              lastSavedSettingsRevRef.current = opts.settings.rev;
            }
            if (settingsEditRevRef.current === opts.settings.rev) {
              latestSettingsRef.current = confirmedSettings;
              setSettings(confirmedSettings);
              applyAppearanceTheme(confirmedSettings.appearance);
            }
          }

          return true;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Could not save preferences. Please retry.';
          setSettingsSaveError(msg);
          setMessage(msg);
          return false;
        } finally {
          activeSaveCountRef.current = Math.max(0, activeSaveCountRef.current - 1);
          setSettingsSaving(activeSaveCountRef.current > 0);
        }
      })();

      accountSaveInFlightRef.current = work;
      void work.finally(() => {
        if (accountSaveInFlightRef.current === work) {
          accountSaveInFlightRef.current = null;
        }
      });
      return work;
    },
    []
  );

  const flushAccountWrites = useCallback(async (): Promise<boolean> => {
    if (!prefsHydratedRef.current) return true;
    if (prefsDebounceTimerRef.current) {
      clearTimeout(prefsDebounceTimerRef.current);
      prefsDebounceTimerRef.current = null;
    }
    if (settingsDebounceTimerRef.current) {
      clearTimeout(settingsDebounceTimerRef.current);
      settingsDebounceTimerRef.current = null;
    }
    if (accountSaveInFlightRef.current) {
      await accountSaveInFlightRef.current.catch(() => false);
    }
    const prefsDirty = prefsEditRevRef.current > lastSavedPrefsRevRef.current;
    const settingsDirty = settingsEditRevRef.current > lastSavedSettingsRevRef.current;
    if (!prefsDirty && !settingsDirty) return true;
    return commitAccountPatch({
      ...(prefsDirty ? { prefs: { value: latestPrefsRef.current, rev: prefsEditRevRef.current } } : {}),
      ...(settingsDirty
        ? { settings: { value: latestSettingsRef.current, rev: settingsEditRevRef.current } }
        : {}),
    });
  }, [commitAccountPatch]);

  useEffect(() => {
    flushAccountWritesRef.current = flushAccountWrites;
  }, [flushAccountWrites]);

  useEffect(() => {
    let disposed = false;
    const refreshFromAccount = async () => {
      if (document.visibilityState === 'hidden' || accountRefreshInFlightRef.current) return;
      if (
        !prefsHydratedRef.current ||
        prefsEditRevRef.current > lastSavedPrefsRevRef.current ||
        settingsEditRevRef.current > lastSavedSettingsRevRef.current ||
        prefsDebounceTimerRef.current ||
        settingsDebounceTimerRef.current ||
        accountSaveInFlightRef.current
      ) {
        return;
      }
      accountRefreshInFlightRef.current = true;
      const prefsRevAtStart = prefsEditRevRef.current;
      const settingsRevAtStart = settingsEditRevRef.current;
      try {
        const client = createClient();
        const { data: { session } } = await client.auth.getSession();
        if (!session?.user || session.user.id !== profileIdRef.current) return;
        const [memberSettings, profileAudRes] = await Promise.all([
          loadMemberSettings(client, session.user.id),
          client.from('profiles').select('interested_in').eq('id', session.user.id).maybeSingle(),
        ]);
        if (
          disposed ||
          prefsEditRevRef.current !== prefsRevAtStart ||
          settingsEditRevRef.current !== settingsRevAtStart ||
          accountSaveInFlightRef.current
        ) {
          return;
        }
        const rawInterestedIn =
          !profileAudRes.error && Array.isArray(profileAudRes.data?.interested_in)
            ? (profileAudRes.data.interested_in as string[])
            : undefined;
        if (rawInterestedIn && rawInterestedIn.length > 0) {
          lastSavedProfileInterestedInRef.current = audienceToInterestedIn(
            interestedInToAudience(rawInterestedIn)
          );
        }
        if (memberSettings?.preferences) {
          const nextPrefs = resolveInitialPrefs(memberSettings.preferences, rawInterestedIn);
          latestPrefsRef.current = nextPrefs;
          lastSavedAudienceRef.current = nextPrefs.lookingForAudience;
          setPrefs(nextPrefs);
          if (hasExplicitAudience(memberSettings.preferences)) {
            setInterestedIn(audienceToInterestedIn(nextPrefs.lookingForAudience));
          }
        }
        if (memberSettings?.settings) {
          const nextSettings = normalizeSettings(memberSettings.settings);
          latestSettingsRef.current = nextSettings;
          setSettings(nextSettings);
          applyAppearanceTheme(nextSettings.appearance);
        }
      } catch {
        // Keep current UI state on transient offline resume.
      } finally {
        accountRefreshInFlightRef.current = false;
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshFromAccount();
      } else {
        void flushAccountWritesRef.current().catch(() => false);
      }
    };
    const onPageHide = () => {
      void flushAccountWritesRef.current().catch(() => false);
    };
    window.addEventListener('focus', refreshFromAccount);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      disposed = true;
      window.removeEventListener('focus', refreshFromAccount);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void flushAccountWritesRef.current().catch(() => false);
    };
  }, []);

  function schedulePrefsSave(next: VeloPrefsState, immediate = false) {
    if (!profileIdRef.current || !prefsHydratedRef.current) {
      setSettingsSaveError('Sign in again before changing preferences.');
      return;
    }
    const sanitized = normalizePrefs(
      tierHydratedRef.current && verifiedTier === 'free' ? { ...next, cityFilter: '' } : next
    );
    const prevAudience = latestPrefsRef.current.lookingForAudience;
    const rev = ++prefsEditRevRef.current;
    latestPrefsRef.current = sanitized;
    setPrefs(sanitized);
    setSettingsSaveError('');
    if (sanitized.lookingForAudience !== prevAudience) {
      setInterestedIn(audienceToInterestedIn(sanitized.lookingForAudience));
    }
    if (prefsDebounceTimerRef.current) {
      clearTimeout(prefsDebounceTimerRef.current);
      prefsDebounceTimerRef.current = null;
    }
    if (immediate) {
      void commitAccountPatch({ prefs: { value: sanitized, rev } });
      return;
    }
    prefsDebounceTimerRef.current = setTimeout(() => {
      prefsDebounceTimerRef.current = null;
      const currentRev = prefsEditRevRef.current;
      if (currentRev > lastSavedPrefsRevRef.current) {
        void commitAccountPatch({ prefs: { value: latestPrefsRef.current, rev: currentRev } });
      }
    }, 300);
  }

  function scheduleSettingsSave(next: VeloSettingsState, immediate = false) {
    if (!profileIdRef.current || !prefsHydratedRef.current) {
      setSettingsSaveError('Sign in again before changing settings.');
      return;
    }
    const hasIncognito = !tierHydratedRef.current || verifiedTier !== 'free';
    const sanitized = normalizeSettings(
      !hasIncognito && next.visibility === 'incognito'
        ? { ...next, visibility: 'standard' as const }
        : next
    );
    const rev = ++settingsEditRevRef.current;
    latestSettingsRef.current = sanitized;
    setSettings(sanitized);
    setSettingsSaveError('');
    applyAppearanceTheme(sanitized.appearance);
    if (settingsDebounceTimerRef.current) {
      clearTimeout(settingsDebounceTimerRef.current);
      settingsDebounceTimerRef.current = null;
    }
    if (immediate) {
      void commitAccountPatch({ settings: { value: sanitized, rev } });
      return;
    }
    settingsDebounceTimerRef.current = setTimeout(() => {
      settingsDebounceTimerRef.current = null;
      const currentRev = settingsEditRevRef.current;
      if (currentRev > lastSavedSettingsRevRef.current) {
        void commitAccountPatch({ settings: { value: latestSettingsRef.current, rev: currentRev } });
      }
    }, 300);
  }

  function commitAtomicPrefsAndSettings(nextSettings: VeloSettingsState, nextPrefs?: VeloPrefsState) {
    if (!profileIdRef.current || !prefsHydratedRef.current) {
      setSettingsSaveError('Sign in again before changing preferences.');
      return;
    }
    if (settingsDebounceTimerRef.current) {
      clearTimeout(settingsDebounceTimerRef.current);
      settingsDebounceTimerRef.current = null;
    }
    const hasIncognito = !tierHydratedRef.current || verifiedTier !== 'free';
    const sanitizedSettings = normalizeSettings(
      !hasIncognito && nextSettings.visibility === 'incognito'
        ? { ...nextSettings, visibility: 'standard' as const }
        : nextSettings
    );
    const sRev = ++settingsEditRevRef.current;
    latestSettingsRef.current = sanitizedSettings;
    setSettings(sanitizedSettings);
    applyAppearanceTheme(sanitizedSettings.appearance);

    let prefsEntry: { value: VeloPrefsState; rev: number } | undefined;
    if (nextPrefs) {
      if (prefsDebounceTimerRef.current) {
        clearTimeout(prefsDebounceTimerRef.current);
        prefsDebounceTimerRef.current = null;
      }
      const sanitizedPrefs = normalizePrefs(
        tierHydratedRef.current && verifiedTier === 'free'
          ? { ...nextPrefs, cityFilter: '' }
          : nextPrefs
      );
      const pRev = ++prefsEditRevRef.current;
      latestPrefsRef.current = sanitizedPrefs;
      setPrefs(sanitizedPrefs);
      prefsEntry = { value: sanitizedPrefs, rev: pRev };
    }
    setSettingsSaveError('');
    void commitAccountPatch({
      settings: { value: sanitizedSettings, rev: sRev },
      ...(prefsEntry ? { prefs: prefsEntry } : {}),
    });
  }

  async function refreshCommunityState() {
    const supabase = createClient();
    const [vouchRes, rewardRes] = await Promise.all([
      supabase.rpc('get_my_vouches'),
      supabase.rpc('get_my_reward_status'),
    ]);
    if (!vouchRes.error && Array.isArray(vouchRes.data)) {
      setVouches(vouchRes.data as ProfileVouchRow[]);
    }
    if (!rewardRes.error && rewardRes.data && typeof rewardRes.data === 'object') {
      const parsed = rewardRes.data as RewardStatusPayload;
      setRewardStatus(parsed);
      setSuperLikesCount(Math.max(0, Number(parsed.super_likes_balance ?? 0)));
      setBoostCredits(Math.max(0, Number(parsed.boost_credits ?? 0)));
    }
  }

  async function handleCreateVouchInvite() {
    if (vouchBusy) return;
    setVouchBusy(true);
    setMessage('');
    try {
      const { error } = await createClient().rpc('create_vouch_invite', { p_force_new: true });
      if (error) throw error;
      await refreshCommunityState();
      setMessage('Friend Wingman Vouch link ready — send it via WhatsApp or copy below.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not create friend vouch link.');
    } finally {
      setVouchBusy(false);
    }
  }

  async function handleModerateVouch(vouchId: string, action: 'approve' | 'hide' | 'delete') {
    if (vouchModeratingId) return;
    setVouchModeratingId(vouchId);
    setMessage('');
    try {
      const { error } = await createClient().rpc('moderate_my_vouch', {
        p_vouch_id: vouchId,
        p_action: action,
      });
      if (error) throw error;
      await refreshCommunityState();
      setMessage(
        action === 'approve'
          ? 'Wingman vouch published to your profile!'
          : action === 'hide'
            ? 'Wingman vouch hidden from your profile.'
            : 'Wingman vouch removed.'
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not update friend vouch.');
    } finally {
      setVouchModeratingId(null);
    }
  }

  async function handleClaimReward(rewardKey: string) {
    if (claimingRewardKey) return;
    setClaimingRewardKey(rewardKey);
    setMessage('');
    try {
      const { data, error } = await createClient().rpc('claim_community_reward', {
        p_reward_key: rewardKey,
      });
      if (error) throw error;
      const res = (data ?? {}) as { reward_type?: string; amount?: number };
      await refreshCommunityState();
      setMessage(
        res.reward_type === 'boost'
          ? `Claimed +${res.amount ?? 1} free Boost credit!`
          : `Claimed +${res.amount ?? 2} free Super Likes!`
      );
    } catch (e) {
      // Supabase PostgREST errors are not always native Error instances.
      // Preserve the database's eligibility/claim message instead of hiding it
      // behind the generic "Reward not available yet" fallback.
      const detail =
        e && typeof e === 'object' && 'message' in e && typeof e.message === 'string'
          ? e.message
          : e instanceof Error
            ? e.message
            : '';
      setMessage(detail || 'Could not claim this reward. Please refresh and try again.');
    } finally {
      setClaimingRewardKey(null);
    }
  }

  useEffect(() => {
    if (!boostExpiresAt) return;
    const expiryMs = new Date(boostExpiresAt).getTime();
    if (!Number.isFinite(expiryMs) || expiryMs <= Date.now()) return;
    const id = setInterval(() => setNowTs(Date.now()), 15000);
    return () => clearInterval(id);
  }, [boostExpiresAt]);

  async function activateBoost() {
    if (!profile?.id || boostActivating) return;
    setBoostActivating(true);
    setMessage('');
    try {
      const { data, error: boostError } = await createClient().rpc('activate_profile_boost');
      if (boostError) throw boostError;
      const res = data as { boost_expires_at?: string; credits_remaining?: number; already_active?: boolean } | null;
      if (res?.boost_expires_at) {
        setBoostExpiresAt(res.boost_expires_at);
        setSettings(curr => ({ ...curr, boostExpiresAt: res.boost_expires_at ?? curr.boostExpiresAt }));
      }
      if (typeof res?.credits_remaining === 'number') {
        setBoostCredits(Math.max(0, res.credits_remaining));
      } else if (!res?.already_active) {
        setBoostCredits(curr => Math.max(0, curr - 1));
      }
      setNowTs(Date.now());
      setBoostSheetOpen(false);
      setMessage(res?.already_active ? 'Your Boost is already active in discovery.' : '30-minute Boost activated! You are near the top of Swipe.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not activate Boost.');
    } finally {
      setBoostActivating(false);
    }
  }

  async function startVoiceRecording() {
    if (voiceRecording || voiceUploading || !profile?.id) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMessage('Voice recording is not supported in this browser.');
      return;
    }
    try {
      if (voiceStreamRef.current) {
        for (const track of voiceStreamRef.current.getTracks()) track.stop();
        voiceStreamRef.current = null;
      }
      const stream = await requestMicrophoneStream({ video: false });
      voiceStreamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      voiceChunksRef.current = [];
      voiceSecondsRef.current = 0;
      setVoiceSeconds(0);
      setVoiceRecording(true);
      setMessage('');

      recorder.ondataavailable = event => {
        if (event.data && event.data.size > 0) {
          voiceChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        if (voiceTimerRef.current) {
          clearInterval(voiceTimerRef.current);
          voiceTimerRef.current = null;
        }
        if (voiceStreamRef.current) {
          for (const track of voiceStreamRef.current.getTracks()) track.stop();
          voiceStreamRef.current = null;
        }
        setVoiceRecording(false);
        const chunks = voiceChunksRef.current;
        voiceChunksRef.current = [];
        if (!chunks.length) return;
        const blobType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type: blobType });
        if (blob.size > 5 * 1024 * 1024) {
          setMessage('Voice intro must be under 5 MB.');
          return;
        }
        void uploadVoiceIntro(blob);
      };

      voiceRecorderRef.current = recorder;
      recorder.start(250);
      voiceTimerRef.current = setInterval(() => {
        voiceSecondsRef.current += 1;
        setVoiceSeconds(voiceSecondsRef.current);
        if (voiceSecondsRef.current >= 30 && voiceRecorderRef.current?.state === 'recording') {
          voiceRecorderRef.current.stop();
        }
      }, 1000);
    } catch (err) {
      if (voiceStreamRef.current) {
        for (const track of voiceStreamRef.current.getTracks()) track.stop();
        voiceStreamRef.current = null;
      }
      setVoiceRecording(false);
      setMessage(
        formatAudioCaptureError(err, 'Microphone permission is needed to record your voice intro.')
      );
    }
  }

  function stopVoiceRecording() {
    if (voiceRecorderRef.current && voiceRecorderRef.current.state === 'recording') {
      voiceRecorderRef.current.stop();
    }
  }

  async function uploadVoiceIntro(blob: Blob) {
    if (!profile?.id) return;
    setVoiceUploading(true);
    setMessage('Saving your voice intro…');
    try {
      const supabase = createClient();
      const baseType = (blob.type.split(';')[0] || 'audio/webm').toLowerCase();
      const ext = baseType.includes('mp4') || baseType.includes('m4a')
        ? 'm4a'
        : baseType.includes('ogg')
          ? 'ogg'
          : baseType.includes('mpeg')
            ? 'mp3'
            : baseType.includes('wav')
              ? 'wav'
              : 'webm';
      const path = `${profile.id}/${safeRandomId()}.${ext}`;
      const { data: uploaded, error: uploadError } = await supabase.storage
        .from(VOICE_INTROS_BUCKET)
        .upload(path, blob, { cacheControl: '3600', contentType: baseType, upsert: false });
      if (uploadError) throw uploadError;
      const { data: publicData } = supabase.storage.from(VOICE_INTROS_BUCKET).getPublicUrl(uploaded.path);
      const saved = await saveExtras({
        ...extras,
        voicePromptTitle: extras.voicePromptTitle || 'A quick voice intro from me',
        voiceAudioUrl: publicData.publicUrl,
      });
      if (saved) setMessage('Voice intro added to your profile.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not upload voice intro.');
    } finally {
      setVoiceUploading(false);
    }
  }

  async function removeVoiceIntro() {
    if (!profile?.id || voiceUploading) return;
    const prevUrl = extras.voiceAudioUrl;
    const saved = await saveExtras({ ...extras, voiceAudioUrl: '' });
    if (!saved) return;
    setMessage('Voice intro removed.');
    const marker = `/storage/v1/object/public/${VOICE_INTROS_BUCKET}/`;
    const idx = prevUrl.indexOf(marker);
    if (idx !== -1) {
      const objectPath = decodeURIComponent(prevUrl.slice(idx + marker.length).split('?')[0]);
      if (objectPath.startsWith(`${profile.id}/`)) {
        void createClient().storage.from(VOICE_INTROS_BUCKET).remove([objectPath]).catch(() => undefined);
      }
    }
  }

  const hasValidPreview = isSafeImageUrl(preview) && !previewError;
  const safeTier = verifiedTier;
  const effectiveBoostUntil = boostExpiresAt || settings.boostExpiresAt || null;
  const boostIsActive = Boolean(
    effectiveBoostUntil && Number.isFinite(new Date(effectiveBoostUntil).getTime()) && new Date(effectiveBoostUntil).getTime() > nowTs
  );

  const profileProgress = [
    name.trim(),
    birthDate,
    gender,
    interestedIn,
    city.trim(),
    bio.trim(),
    hasValidPreview ? preview : '',
  ].filter(Boolean).length;
  const progressPercent = Math.round((profileProgress / 7) * 100);
  const totalPhotosCount = (hasValidPreview ? 1 : 0) + extras.extraPhotos.length;
  const isVideoVerified = Boolean(profile?.is_verified);
  const verifiedAtIso = isVideoVerified ? profile?.verified_at || '' : '';

  return (
    <div className="member-shell">
      <MemberNav isAdmin={isAdmin} />
      <main
        className={`page-main page-main-profile${view === 'main' ? ' is-studio' : ''}`}
      >
        {loading ? (
          <ProfilePageSkeleton />
        ) : !profile ? (
          <p className="banner-error" role="alert">
            {message || 'Could not load your profile.'}
          </p>
        ) : view === 'settings' ? (
          <SettingsView
            userEmail={userEmail}
            city={city}
            interestedInLabel={formatInterestedIn(interestedIn)}
            prefs={prefs}
            settings={settings}
            verifiedTier={verifiedTier}
            boostActive={boostIsActive}
            saving={settingsSaving}
            saveError={settingsSaveError}
            isAdmin={isAdmin}
            pushToggle={
              <PushNotificationToggle
                pushAlertsEnabled={settings.pushAlerts}
                onPushAlertsChange={enabledVal => {
                  if (latestSettingsRef.current.pushAlerts === enabledVal) return;
                  scheduleSettingsSave({ ...latestSettingsRef.current, pushAlerts: enabledVal }, true);
                }}
              />
            }
            onBack={async () => {
              const saved = await flushAccountWrites();
              if (saved) setView('main');
            }}
            onEditProfile={() => setView('edit')}
            onOpenMode={mode => router.push(`/discover?mode=${mode}`)}
            onPrefsChange={next => schedulePrefsSave(next, false)}
            onSettingsChange={next => scheduleSettingsSave(next, false)}
            onDistanceUnitChange={(unit, convertedMaxDistance) => {
              const nextSettings = { ...latestSettingsRef.current, distanceUnit: unit };
              const nextPrefs =
                typeof convertedMaxDistance === 'number'
                  ? { ...latestPrefsRef.current, maxDistance: convertedMaxDistance }
                  : undefined;
              commitAtomicPrefsAndSettings(nextSettings, nextPrefs);
            }}
            onVerifiedOnlyToggle={enabled => {
              commitAtomicPrefsAndSettings(
                { ...latestSettingsRef.current, photoVerifiedChat: enabled },
                { ...latestPrefsRef.current, verifiedOnly: enabled }
              );
            }}
            onShowMeChange={audience => {
              const normalized = audienceToInterestedIn(audience);
              const label = interestedInToAudience(normalized);
              setInterestedIn(normalized);
              schedulePrefsSave({ ...latestPrefsRef.current, lookingForAudience: label }, true);
            }}
            onLogout={() => void logout()}
            onAccountDeleted={() => router.replace(getPostSignOutPath())}
          />
        ) : view === 'preview' ? (
          <>
            <div className="page-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  className="icon-circle-btn"
                  aria-label="Back to profile"
                  onClick={() => setView('main')}
                >
                  ‹
                </button>
                <h1>Preview</h1>
              </div>
              <button type="button" className="btn-secondary" onClick={() => setView('edit')}>
                Edit details
              </button>
            </div>

            <div className="profile-preview-wrap">
              <article className="swipe-card">
                {hasValidPreview ? (
                  <Image
                    src={preview}
                    alt="Live preview of your discovery card"
                    fill
                    sizes="390px"
                    unoptimized={!isOptimizableImageUrl(preview)}
                    referrerPolicy="no-referrer"
                    style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                    onError={() => setPreviewError(true)}
                  />
                ) : (
                  <span className="swipe-card-monogram">
                    {(name.trim().slice(0, 1) || 'V').toUpperCase()}
                  </span>
                )}
                <div className="swipe-card-bars" aria-hidden="true">
                  {Array.from({ length: Math.max(1, totalPhotosCount) }).map((_, idx) => (
                    <span key={idx} className={idx === 0 ? 'active' : ''} />
                  ))}
                </div>
                <div className="swipe-card-scrim" />
                <div className="swipe-card-bottom">
                  <div className="swipe-card-overlay">
                    <div className="swipe-status-pill">
                      <span className="swipe-active-dot" aria-hidden="true" />
                      <span>Recently Active</span>
                    </div>
                    <div className="swipe-name-row">
                      <div className="swipe-name-title">
                        <h2 className="tabular-nums">
                          {name.trim() || 'Your name'}
                          {previewAge ? ` ${previewAge}` : ''}
                        </h2>
                        {isVideoVerified && (
                          <span className="swipe-verified" title="Video verified member" aria-label="Video verified profile">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                              <path d="M12 2 14.9 4.2l3.6-.3 1.2 3.4 3.1 1.9-.9 3.5 1.8 3.2-2.6 2.5-.1 3.6-3.5.7L15.6 24 12 22.5 8.4 24l-1.9-3.1-3.5-.7-.1-3.6L.3 14.1l1.8-3.2-.9-3.5 3.1-1.9 1.2-3.4 3.6.3L12 2zm-1.1 13.7 5.3-5.3-1.4-1.4-3.9 3.9-1.9-1.9-1.4 1.4 3.3 3.3z" />
                            </svg>
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="swipe-section-block">
                      <span className="swipe-section-kicker">Looking for</span>
                      <p className="swipe-section-value">{extras.relationshipGoal || formatInterestedIn(interestedIn)}</p>
                    </div>
                    <div className="swipe-card-chips">
                      <span className="swipe-card-chip accent">{city.trim() || 'Your city'}</span>
                      <span className="swipe-card-chip">{isVideoVerified ? 'Video Verified' : '18+ Member'}</span>
                    </div>
                    <p className="swipe-bio-preview">
                      {bio.trim() || 'Your bio appears here when people discover you.'}
                    </p>
                  </div>
                </div>
              </article>
            </div>
          </>
        ) : (
          <>
          {paymentBanner && (
            <div
              className={
                paymentBanner.tone === 'error'
                  ? 'banner-error'
                  : 'velo-payment-status-banner'
              }
              role="status"
              style={{ marginBottom: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
            >
              <span>{paymentBanner.text}</span>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setPaymentBanner(null)}
                aria-label="Dismiss payment status"
              >
                Dismiss
              </button>
            </div>
          )}
          {!loading && (membershipStatus?.is_expiring_soon || membershipStatus?.recently_expired) && (
            <div className="velo-winback-strip" role="region" aria-label="Membership status">
              <span>
                {membershipStatus.is_expiring_soon
                  ? `VELO ${membershipStatus.tier === 'platinum' ? 'Platinum' : membershipStatus.tier === 'plus' ? 'Plus' : 'Gold'} expires in ${Math.max(1, membershipStatus.hours_remaining ?? 1)}h — renew early to keep uninterrupted benefits.`
                  : `Welcome back — reactivate VELO ${membershipStatus.last_tier === 'platinum' ? 'Platinum' : membershipStatus.last_tier === 'plus' ? 'Plus' : 'Gold'} in 1 tap.`}
              </span>
              <button
                type="button"
                className="velo-winback-cta"
                onClick={() => {
                  const nextTier =
                    membershipStatus.is_expiring_soon
                      ? (membershipStatus.tier === 'free' ? 'gold' : membershipStatus.tier)
                      : (membershipStatus.last_tier ?? 'gold');
                  setTierSheetInitial(nextTier);
                  setTierSheetOpen(true);
                  void Promise.resolve(
                    createClient().rpc('log_funnel_event', {
                      p_event_type: 'expiry_winback_clicked',
                      p_meta: {
                        source: 'profile',
                        mode: membershipStatus.is_expiring_soon ? 'expiring' : 'winback',
                      },
                    })
                  ).catch(() => undefined);
                }}
              >
                Renew now →
              </button>
            </div>
          )}
          <div className="profile-studio-shell">
            <aside className="profile-studio-rail" aria-label="Profile overview">
              <section className="profile-hero-card">
                <div
                  className="profile-hero-portrait"
                  role="button"
                  tabIndex={0}
                  aria-label="Manage profile photos"
                  onClick={() => setPhotosModalOpen(true)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setPhotosModalOpen(true);
                    }
                  }}
                >
                  {hasValidPreview ? (
                    <Image
                      src={preview}
                      alt={name.trim() || 'Your portrait'}
                      fill
                      priority
                      sizes="(max-width: 900px) 100vw, 360px"
                      unoptimized={!isOptimizableImageUrl(preview)}
                      referrerPolicy="no-referrer"
                      style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                      onError={() => setPreviewError(true)}
                    />
                  ) : (
                    <div className="profile-hero-fallback">
                      <span>{(name.trim().slice(0, 1) || 'V').toUpperCase()}</span>
                      <p>Add your main portrait</p>
                    </div>
                  )}
                  <div className="profile-hero-scrim" aria-hidden="true" />

                  <div
                    className="profile-hero-top-actions"
                    onClick={e => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="profile-glass-btn"
                      aria-label="Preview discovery card"
                      title="Preview card"
                      onClick={() => setView('preview')}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="profile-glass-btn"
                      aria-label="Share VELO"
                      title="Share VELO"
                      onClick={() => void shareProfile()}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                        <polyline points="16 6 12 2 8 6" />
                        <line x1="12" y1="2" x2="12" y2="15" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="profile-glass-btn"
                      aria-label="Open Settings"
                      title="Settings"
                      onClick={() => setView('settings')}
                    >
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="3" />
                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1Z" />
                      </svg>
                    </button>
                  </div>

                  <div className="profile-hero-overlay">
                    <div className="profile-name-line">
                      <h1 className="tabular-nums">
                        {name.trim() || 'Your name'}
                        {previewAge ? `, ${previewAge}` : ''}
                      </h1>
                      {isVideoVerified && (
                        <span className="swipe-verified" title="Video verified member" aria-label="Video verified profile">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <path d="M12 2 14.9 4.2l3.6-.3 1.2 3.4 3.1 1.9-.9 3.5 1.8 3.2-2.6 2.5-.1 3.6-3.5.7L15.6 24 12 22.5 8.4 24l-1.9-3.1-3.5-.7-.1-3.6L.3 14.1l1.8-3.2-.9-3.5 3.1-1.9 1.2-3.4 3.6.3L12 2zm-1.1 13.7 5.3-5.3-1.4-1.4-3.9 3.9-1.9-1.9-1.4 1.4 3.3 3.3z" />
                          </svg>
                        </span>
                      )}
                    </div>
                    <p className="profile-hero-meta">
                      {[
                        city.trim() || 'Add your city',
                        extras.relationshipGoal || formatInterestedIn(interestedIn),
                        isVideoVerified ? 'Video verified' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>

                <div className="profile-hero-body">
                  <div className="profile-dossier-meter">
                    <div className="profile-dossier-meter-head">
                      <span>Profile strength</span>
                      <strong className="tabular-nums">{progressPercent}%</strong>
                    </div>
                    <div className="progress-track">
                      <span style={{ width: `${progressPercent}%` }} />
                    </div>
                  </div>

                  <div className="profile-dossier-actions">
                    <button type="button" className="btn-primary profile-dossier-btn" onClick={() => setView('edit')}>
                      Edit details
                    </button>
                    <button type="button" className="btn-secondary profile-dossier-btn" onClick={() => setPhotosModalOpen(true)}>
                      Manage photos
                    </button>
                  </div>

                  <div className="profile-dossier-rows" aria-label="Quick profile facts">
                    <button type="button" className="profile-dossier-row" onClick={() => setView('edit')}>
                      <span>Based in</span>
                      <strong>{city.trim() || 'Add city'}</strong>
                    </button>
                    <button type="button" className="profile-dossier-row" onClick={() => setHighlightPickerKey('height')}>
                      <span>Height</span>
                      <strong>{extras.height || 'Add height'}</strong>
                    </button>
                    <button type="button" className="profile-dossier-row" onClick={() => setHighlightPickerKey('jobTitle')}>
                      <span>Work</span>
                      <strong>{extras.jobTitle || 'Add role'}</strong>
                    </button>
                    <button type="button" className="profile-dossier-row" onClick={() => setHighlightPickerKey('languages')}>
                      <span>Languages</span>
                      <strong>{extras.languages.length ? extras.languages.join(', ') : 'English'}</strong>
                    </button>
                  </div>
                </div>
              </section>

              {!isVideoVerified ? (
                <section className="profile-verify-card is-studio-rail" aria-label="Video Verification">
                  <div className="profile-verify-left">
                    <div className="profile-verify-icon" aria-hidden="true">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14" />
                        <rect x="3" y="6" width="12" height="12" rx="2.5" />
                      </svg>
                    </div>
                    <div className="profile-verify-copy">
                      <strong>Verify with live video</strong>
                      <span>10-second camera check for the blue verified tick.</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="profile-verify-btn"
                    onClick={() => setVerifyModalOpen(true)}
                  >
                    Verify now
                  </button>
                </section>
              ) : (
                <div className="profile-verified-note">
                  <span className="swipe-verified" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2 14.9 4.2l3.6-.3 1.2 3.4 3.1 1.9-.9 3.5 1.8 3.2-2.6 2.5-.1 3.6-3.5.7L15.6 24 12 22.5 8.4 24l-1.9-3.1-3.5-.7-.1-3.6L.3 14.1l1.8-3.2-.9-3.5 3.1-1.9 1.2-3.4 3.6.3L12 2zm-1.1 13.7 5.3-5.3-1.4-1.4-3.9 3.9-1.9-1.9-1.4 1.4 3.3 3.3z" />
                    </svg>
                  </span>
                  <span>Live video verified profile</span>
                </div>
              )}

              <section className="profile-studio-wallet" aria-label="Membership and credits">
                <button
                  type="button"
                  className={`profile-dock-banner ${
                    safeTier === 'platinum' ? 'is-platinum' : safeTier === 'gold' ? 'is-gold' : 'is-plus'
                  }`}
                  onClick={() => {
                    setTierSheetInitial(safeTier === 'free' ? 'plus' : safeTier);
                    setTierSheetOpen(true);
                  }}
                >
                  <div className="profile-dock-banner-copy">
                    <div className="profile-dock-banner-head">
                      <span className="profile-dock-brand">VELO</span>
                      <span className="profile-dock-headline">
                        {safeTier === 'free' ? 'Upgrade to Plus, Gold or Platinum' : `${safeTier.toUpperCase()} active`}
                      </span>
                    </div>
                    <span className="profile-dock-sub">
                      See who likes you, passport city filter &amp; weekly boosts
                    </span>
                  </div>
                  <span className="profile-dock-arrow" aria-hidden="true">›</span>
                </button>

                <div className="profile-wallet-stats">
                  <button type="button" className="profile-wallet-cell" onClick={() => setSuperLikesSheetOpen(true)}>
                    <span>Super Likes</span>
                    <strong className="tabular-nums">{superLikesCount} left</strong>
                  </button>
                  <button type="button" className="profile-wallet-cell" onClick={() => setMyBoostsOpen(true)}>
                    <span>Boost</span>
                    <strong className="tabular-nums">{boostIsActive ? 'Live now' : `${boostCredits} credits`}</strong>
                  </button>
                  <button type="button" className="profile-wallet-cell" onClick={() => setSubscriptionsOpen(true)}>
                    <span>Plan</span>
                    <strong>{safeTier === 'free' ? 'Free' : safeTier}</strong>
                  </button>
                </div>
              </section>

              {rewardStatus && (
                <section className="v4-rewards-rail-card" aria-label="Earnable Good-Behavior Perks">
                  <div className="v4-rewards-head">
                    <div>
                      <span className="eyebrow-line">Good-Behavior Perks</span>
                      <h3>Earn free Super Likes &amp; Boosts</h3>
                    </div>
                  </div>
                  <div className="v4-weekly-perk-box">
                    <div className="v4-weekly-perk-meta">
                      <strong>Weekly Verified &amp; Reliable Reward</strong>
                      <span>
                        {rewardStatus.weekly_perk.eligible_now
                          ? 'Unlocked! Pick +2 Super Likes or +1 Boost free every 7 days.'
                          : !rewardStatus.weekly_perk.is_verified
                            ? 'Complete 3D video check + send 1 thoughtful reply to unlock.'
                            : rewardStatus.weekly_perk.next_claim_at &&
                                new Date(rewardStatus.weekly_perk.next_claim_at).getTime() > nowTs
                              ? `Next weekly reward ${new Date(rewardStatus.weekly_perk.next_claim_at).toLocaleDateString()}`
                              : `Send ${Math.max(0, 1 - rewardStatus.weekly_perk.recent_messages_7d)} active reply this week to unlock.`}
                      </span>
                    </div>
                    <div className="v4-weekly-perk-btns">
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={!rewardStatus.weekly_perk.eligible_now || Boolean(claimingRewardKey)}
                        onClick={() => void handleClaimReward('weekly_super_likes')}
                      >
                        {claimingRewardKey === 'weekly_super_likes' ? 'Claiming…' : '+2 Super Likes'}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={!rewardStatus.weekly_perk.eligible_now || Boolean(claimingRewardKey)}
                        onClick={() => void handleClaimReward('weekly_boost')}
                      >
                        {claimingRewardKey === 'weekly_boost' ? 'Claiming…' : '+1 Free Boost'}
                      </button>
                    </div>
                  </div>
                  <div className="v4-milestones-list">
                    {rewardStatus.milestones.map(m => (
                      <div key={m.key} className="v4-milestone-row">
                        <div>
                          <strong>{m.title}</strong>
                          <span>{m.description}</span>
                        </div>
                        {m.claimed ? (
                          <span className="v4-milestone-claimed">Claimed ✓</span>
                        ) : m.eligible ? (
                          <button
                            type="button"
                            className="v4-claim-pill"
                            disabled={Boolean(claimingRewardKey)}
                            onClick={() => void handleClaimReward(m.key)}
                          >
                            {claimingRewardKey === m.key
                              ? '…'
                              : `Claim +${m.amount} ${m.reward_type === 'boost' ? 'Boost' : '★'}`}
                          </button>
                        ) : (
                          <span className="v4-milestone-locked">
                            +{m.amount} {m.reward_type === 'boost' ? 'Boost' : '★'}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </aside>

            <div className="profile-studio-main">
              {message && (
                <p className="banner-notice" role="status">
                  {message}
                </p>
              )}

              <div className="profile-studio-tabs" role="tablist" aria-label="Profile workspace sections">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'photos', label: 'Photos' },
                    { id: 'story', label: 'Story & Voice' },
                    { id: 'lifestyle', label: 'Lifestyle' },
                  ] as Array<{ id: StudioSectionTab; label: string }>
                ).map(tabItem => (
                  <button
                    key={tabItem.id}
                    type="button"
                    role="tab"
                    aria-selected={studioTab === tabItem.id}
                    className={studioTab === tabItem.id ? 'profile-studio-tab active' : 'profile-studio-tab'}
                    onClick={() => setStudioTab(tabItem.id)}
                  >
                    {tabItem.label}
                  </button>
                ))}
              </div>

              {(studioTab === 'all' || studioTab === 'photos') && (
              <section className="profile-studio-section" aria-label="Photo Gallery">
                <div className="profile-studio-sec-head">
                  <div>
                    <h2>Photo Gallery</h2>
                    <p className="profile-studio-subhead tabular-nums">
                      {totalPhotosCount} of 6 portraits published
                    </p>
                  </div>
                  <div className="profile-studio-sec-actions">
                    {photo ? (
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={busy}
                        onClick={() => void saveProfileChanges(false)}
                      >
                        {busy ? 'Saving…' : 'Save cover'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setPhotosModalOpen(true)}
                      >
                        Reorder &amp; captions
                      </button>
                    )}
                  </div>
                </div>

                <div className="profile-bento-grid">
                  {hasValidPreview ? (
                    <button
                      type="button"
                      className="profile-bento-slot is-hero is-filled"
                      aria-label="Edit cover profile photo"
                      onClick={() => setPhotosModalOpen(true)}
                    >
                      <Image
                        src={preview}
                        alt="Primary profile photo"
                        fill
                        sizes="(max-width: 720px) 100vw, 420px"
                        unoptimized={!isOptimizableImageUrl(preview)}
                        referrerPolicy="no-referrer"
                        style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                        onError={() => setPreviewError(true)}
                      />
                      <span className="profile-bento-tag">Cover</span>
                    </button>
                  ) : (
                    <label
                      htmlFor="profile-photo"
                      className="profile-bento-slot is-hero is-empty"
                      aria-label="Upload cover profile photo"
                    >
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                      <span>Add cover photo</span>
                    </label>
                  )}

                  {[0, 1, 2, 3, 4].map(idx => {
                    const extraUrl = extras.extraPhotos[idx];
                    if (extraUrl && isSafeImageUrl(extraUrl)) {
                      const isBroken = Boolean(brokenExtraUrls[extraUrl]);
                      return (
                        <button
                          key={idx}
                          type="button"
                          className="profile-bento-slot is-filled"
                          aria-label={`Edit photo ${idx + 2}`}
                          onClick={() => setPhotosModalOpen(true)}
                        >
                          {!isBroken ? (
                            <Image
                              unoptimized={!isOptimizableImageUrl(extraUrl)}
                              fill
                              sizes="(max-width: 720px) 33vw, 210px"
                              src={extraUrl}
                              alt={`Gallery photo ${idx + 2}`}
                              referrerPolicy="no-referrer"
                              style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                              onError={() => setBrokenExtraUrls(curr => ({ ...curr, [extraUrl]: true }))}
                            />
                          ) : (
                            <span className="profile-strip-broken" aria-hidden="true">!</span>
                          )}
                          <span className="profile-bento-num tabular-nums">{idx + 2}</span>
                        </button>
                      );
                    }
                    return (
                      <label
                        key={idx}
                        htmlFor={hasValidPreview ? 'profile-extra-photo' : 'profile-photo'}
                        className="profile-bento-slot is-empty"
                        aria-label={`Add photo ${idx + 2}`}
                      >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                          <path d="M12 5v14M5 12h14" />
                        </svg>
                      </label>
                    );
                  })}
                </div>

                <input
                  id="profile-photo"
                  className="sr-only-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={event => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    void choosePhoto(file);
                  }}
                />
                <input
                  id="profile-extra-photo"
                  className="sr-only-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={event => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    void addExtraPhoto(file);
                  }}
                />

                <p className="profile-studio-tip">
                  {photo
                    ? 'New cover photo selected. Tap Save cover to publish.'
                    : totalPhotosCount >= 6
                      ? 'All 6 gallery slots filled — tap any portrait to reorder or add captions.'
                      : `Add ${6 - totalPhotosCount} more photo${6 - totalPhotosCount === 1 ? '' : 's'} — clear outdoor shots get the strongest first impressions.`}
                </p>
              </section>
              )}

              <MyPhotosEditor
                open={mounted && photosModalOpen}
                onClose={() => setPhotosModalOpen(false)}
                photos={hasValidPreview ? [preview, ...extras.extraPhotos] : extras.extraPhotos}
                captions={extras.photoCaptions}
                uploading={photoBusy || busy}
                statusMessage={photosModalOpen ? message : ''}
                onAddPhoto={handleEditorAddPhoto}
                onReplacePhoto={handleEditorReplacePhoto}
                onRemovePhoto={handleEditorRemovePhoto}
                onReorderPhotos={handleEditorReorderPhotos}
                onSaveCaption={handleEditorSaveCaption}
              />

              {(studioTab === 'all' || studioTab === 'story') && (
              <>
              <section className="profile-studio-section voice-intro-card" aria-label="Voice Intro Prompt">
                <div className="voice-intro-head">
                  <div>
                    <h3>Voice Intro</h3>
                    <p className="profile-studio-subhead">A 15-second clip lets matches hear your tone before chatting</p>
                  </div>
                  <select
                    aria-label="Voice intro prompt title"
                    className="voice-intro-select"
                    value={extras.voicePromptTitle || 'A quick voice intro from me'}
                    onChange={e => void saveExtras({ ...extras, voicePromptTitle: e.target.value })}
                  >
                    <option value="A quick voice intro from me">A quick voice intro from me</option>
                    <option value="My Sunday morning soundtrack">My Sunday morning soundtrack</option>
                    <option value="Hot take I stand by">Hot take I stand by</option>
                    <option value="Two truths in 15 seconds">Two truths in 15 seconds</option>
                  </select>
                </div>

                {isSafeAudioUrl(extras.voiceAudioUrl) && !voiceRecording ? (
                  <div className="voice-intro-player-wrap">
                    <audio controls preload="metadata" src={extras.voiceAudioUrl} className="voice-intro-audio" />
                    <div className="voice-intro-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={voiceUploading}
                        onClick={() => void startVoiceRecording()}
                      >
                        Re-record
                      </button>
                      <button
                        type="button"
                        className="btn-text-action"
                        disabled={voiceUploading}
                        onClick={() => void removeVoiceIntro()}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="voice-intro-recorder">
                    {voiceRecording ? (
                      <>
                        <span className="voice-intro-timer tabular-nums">
                          Recording · {formatVoiceDuration(voiceSeconds)} / 0:30
                        </span>
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={stopVoiceRecording}
                        >
                          Stop &amp; Save
                        </button>
                      </>
                    ) : (
                      <>
                        <p className="voice-intro-hint">
                          Record 5–30 seconds to bring your profile to life.
                        </p>
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={voiceUploading}
                          onClick={() => void startVoiceRecording()}
                        >
                          {voiceUploading ? 'Saving clip…' : 'Record Voice Intro'}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </section>

              <section className="profile-studio-section" aria-label="Story and prompts">
                <div className="profile-studio-sec-head">
                  <div>
                    <h2>About &amp; Prompts</h2>
                    <p className="profile-studio-subhead">Editorial answers shown across your discovery card</p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setPhotoPromptOpen(true)}
                  >
                    + Photo prompt
                  </button>
                </div>

                <div className="profile-prompts-editorial">
                  <button type="button" className="profile-prompt-row" onClick={() => setView('edit')}>
                    <div className="profile-prompt-copy">
                      <span className="profile-prompt-kicker">About me</span>
                      <p className={bio.trim() ? 'has-copy' : 'is-empty'}>
                        {bio.trim() || 'Write a short bio so people know what makes spending time with you easy.'}
                      </p>
                    </div>
                    <span className="profile-prompt-edit">Edit</span>
                  </button>

                  <button type="button" className="profile-prompt-row" onClick={() => setPhotoPromptOpen(true)}>
                    <div className="profile-prompt-copy">
                      <span className="profile-prompt-kicker">{extras.photoPromptTitle}</span>
                      <p className={extras.photoPromptCaption ? 'has-copy' : 'is-empty'}>
                        {extras.photoPromptCaption || 'Add a short story behind one of your photos.'}
                      </p>
                    </div>
                    <span className="profile-prompt-edit">Edit</span>
                  </button>

                  <button type="button" className="profile-prompt-row" onClick={() => setHighlightPickerKey('prompt3Answer')}>
                    <div className="profile-prompt-copy">
                      <span className="profile-prompt-kicker">{extras.prompt3Title}</span>
                      <p className={extras.prompt3Answer ? 'has-copy' : 'is-empty'}>
                        {extras.prompt3Answer || 'Pick a conversation prompt and share your answer.'}
                      </p>
                    </div>
                    <span className="profile-prompt-edit">Edit</span>
                  </button>
                </div>
              </section>

              <section className="profile-studio-section v4-vouches-section" aria-label="Friend Wingman Vouches">
                <div className="profile-studio-sec-head">
                  <div>
                    <h2>Friend Wingman Vouches</h2>
                    <p className="profile-studio-subhead">
                      Invite 1–2 real friends to leave a 1-line quote on your card. Approved vouches build instant trust.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={vouchBusy}
                    onClick={() => void handleCreateVouchInvite()}
                  >
                    {vouchBusy ? 'Creating…' : '+ Create vouch link'}
                  </button>
                </div>

                {vouches.length === 0 ? (
                  <p className="v4-vouch-empty-note">
                    No friend vouches yet — generate a link above and drop it to a friend on WhatsApp.
                  </p>
                ) : (
                  <div className="v4-vouch-admin-list">
                    {vouches.map(vouch => {
                      const shareUrl =
                        typeof window !== 'undefined'
                          ? `${window.location.origin}/vouch/${vouch.token}`
                          : `/vouch/${vouch.token}`;
                      if (vouch.status === 'pending') {
                        return (
                          <div key={vouch.id} className="v4-vouch-admin-card is-pending">
                            <div>
                              <span className="v4-vouch-status-pill is-pending">Waiting for friend</span>
                              <p className="v4-vouch-link-preview">{shareUrl}</p>
                            </div>
                            <div className="v4-vouch-admin-actions">
                              <a
                                href={buildWhatsAppShareUrl(
                                  `Hey! Write a 1-line Wingman Vouch for my VELO profile (takes 15 seconds, no signup needed): ${shareUrl}`
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="v4-whatsapp-chip"
                              >
                                WhatsApp ↗
                              </a>
                              <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => {
                                  if (navigator.clipboard) {
                                    void navigator.clipboard.writeText(shareUrl);
                                    setMessage('Friend vouch link copied!');
                                  }
                                }}
                              >
                                Copy
                              </button>
                              <button
                                type="button"
                                className="btn-text-action"
                                disabled={vouchModeratingId === vouch.id}
                                onClick={() => void handleModerateVouch(vouch.id, 'delete')}
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        );
                      }
                      return (
                        <div key={vouch.id} className={`v4-vouch-admin-card is-${vouch.status}`}>
                          <div>
                            <div className="v4-vouch-status-row">
                              <span className={`v4-vouch-status-pill is-${vouch.status}`}>
                                {vouch.status === 'approved'
                                  ? 'Live on card ✓'
                                  : vouch.status === 'submitted'
                                    ? 'Needs approval'
                                    : 'Hidden'}
                              </span>
                              <small>
                                {vouch.friend_name || 'Friend'}
                                {vouch.relationship ? ` · ${vouch.relationship}` : ''}
                              </small>
                            </div>
                            {vouch.quote && <p className="v4-vouch-quote-text">“{vouch.quote}”</p>}
                          </div>
                          <div className="v4-vouch-admin-actions">
                            {vouch.status !== 'approved' && (
                              <button
                                type="button"
                                className="btn-primary"
                                disabled={vouchModeratingId === vouch.id}
                                onClick={() => void handleModerateVouch(vouch.id, 'approve')}
                              >
                                Approve
                              </button>
                            )}
                            {vouch.status === 'approved' && (
                              <button
                                type="button"
                                className="btn-secondary"
                                disabled={vouchModeratingId === vouch.id}
                                onClick={() => void handleModerateVouch(vouch.id, 'hide')}
                              >
                                Hide
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn-text-action"
                              disabled={vouchModeratingId === vouch.id}
                              onClick={() => void handleModerateVouch(vouch.id, 'delete')}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
              </>
              )}

              {(studioTab === 'all' || studioTab === 'lifestyle') && (
              <>
              <section className="profile-studio-section" aria-label="Interests and culture">
                <div className="profile-studio-sec-head">
                  <div>
                    <h2>Interests &amp; Culture</h2>
                    <p className="profile-studio-subhead">Shared tastes surface automatically on Discover</p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setInterestSheetTab('interests')}
                  >
                    Edit interests
                  </button>
                </div>

                {extras.interests.length > 0 && (
                  <div className="profile-tags-strip" aria-label="Saved interests">
                    {extras.interests.map(interest => (
                      <span key={interest} className="profile-interest-tag">
                        <span>{interest}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${interest}`}
                          onClick={() =>
                            void saveExtras({
                              ...extras,
                              interests: extras.interests.filter(item => item !== interest),
                            })
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="profile-kv-grid">
                  {(
                    [
                      { key: 'currentlyInto', label: 'Currently into' },
                      { key: 'movieNight', label: 'Movie night' },
                      { key: 'watching', label: 'Watching' },
                      { key: 'rootingFor', label: 'Rooting for' },
                      { key: 'playing', label: 'Playing' },
                      { key: 'listening', label: 'Listening' },
                    ] as Array<{ key: InterestTabKey; label: string }>
                  ).map(item => {
                    const value = String(extras[item.key] ?? '');
                    return (
                      <button
                        key={item.key}
                        type="button"
                        className="profile-kv-row"
                        onClick={() => setInterestSheetTab(item.key)}
                      >
                        <span className="profile-kv-label">{item.label}</span>
                        <span className={`profile-kv-val${value ? '' : ' is-empty'}`}>
                          {value || 'Add'}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className="profile-kv-row"
                    onClick={() => setHighlightPickerKey('topArtists')}
                  >
                    <span className="profile-kv-label">Top artists</span>
                    <span className={`profile-kv-val${extras.topArtists ? '' : ' is-empty'}`}>
                      {extras.topArtists || 'Connect'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="profile-kv-row"
                    onClick={() => setHighlightPickerKey('duolingoCourse')}
                  >
                    <span className="profile-kv-label">Duolingo</span>
                    <span className={`profile-kv-val${extras.duolingoCourse ? '' : ' is-empty'}`}>
                      {extras.duolingoCourse || 'Add course'}
                    </span>
                  </button>
                </div>
              </section>

              <section className="profile-studio-section" aria-label="Basics and lifestyle">
                <div className="profile-studio-sec-head">
                  <div>
                    <h2>Basics &amp; Lifestyle</h2>
                    <p className="profile-studio-subhead">Essential compatibility filters</p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setView('edit')}
                  >
                    Edit core info
                  </button>
                </div>

                <div className="profile-kv-grid">
                  <button type="button" className="profile-kv-row" onClick={() => setView('edit')}>
                    <span className="profile-kv-label">Gender &amp; age</span>
                    <span className={`profile-kv-val tabular-nums${gender ? '' : ' is-empty'}`}>
                      {gender || 'Select'}
                      {previewAge ? ` · ${previewAge}` : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="profile-kv-row"
                    onClick={() => setHighlightPickerKey('relationshipGoal')}
                  >
                    <span className="profile-kv-label">Looking for</span>
                    <span className={`profile-kv-val${extras.relationshipGoal ? '' : ' is-empty'}`}>
                      {extras.relationshipGoal || 'Select'}
                    </span>
                  </button>
                  {(
                    [
                      { key: 'zodiac', label: 'Zodiac' },
                      { key: 'education', label: 'Education' },
                      { key: 'familyPlans', label: 'Family plans' },
                      { key: 'communicationStyle', label: 'Communication' },
                      { key: 'loveStyle', label: 'Love style' },
                      { key: 'pets', label: 'Pets' },
                      { key: 'drinking', label: 'Drinking' },
                      { key: 'smoking', label: 'Smoking' },
                      { key: 'workout', label: 'Workout' },
                      { key: 'socialMedia', label: 'Social media' },
                    ] as Array<{ key: HighlightPickerKey; label: string }>
                  ).map(item => {
                    const value = String(extras[item.key] ?? '');
                    return (
                      <button
                        key={item.key}
                        type="button"
                        className="profile-kv-row"
                        onClick={() => setHighlightPickerKey(item.key)}
                      >
                        <span className="profile-kv-label">{item.label}</span>
                        <span className={`profile-kv-val${value ? '' : ' is-empty'}`}>
                          {value || 'Select'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
              </>
              )}
            </div>
          </div>
            {mounted && view === 'edit' && typeof document !== 'undefined' && createPortal(
              <div
                className="profile-editor-backdrop"
                role="presentation"
                onMouseDown={event => {
                  if (event.target === event.currentTarget) setView('main');
                }}
              >
              <section className="profile-form-card profile-editor-modal" role="dialog" aria-modal="true" aria-label="Edit profile details">
                <header className="profile-edit-head">
                  <div className="profile-edit-title-col">
                    <span className="profile-edit-kicker">
                      {progressPercent === 100 ? 'Visible in discovery' : `${profileProgress} of 7 core details`}
                    </span>
                    <h2>{progressPercent === 100 ? 'Edit profile details' : 'Complete your profile'}</h2>
                  </div>
                  <div className="profile-edit-head-right">
                    <span className="profile-edit-pct tabular-nums">{progressPercent}%</span>
                    <button
                      type="button"
                      className="profile-edit-close"
                      onClick={() => setView('main')}
                      aria-label="Close profile editor"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                        <path d="M18 6 6 18M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                </header>

                <div className="profile-edit-meter">
                  <div className="progress-track">
                    <span style={{ width: `${progressPercent}%` }} />
                  </div>
                  <div className="profile-edit-checklist" aria-label="Profile completion steps">
                    {[
                      { label: 'Name', done: Boolean(name.trim()) },
                      { label: 'Birthday', done: Boolean(birthDate) },
                      { label: 'Gender', done: Boolean(gender) },
                      { label: 'Interest', done: Boolean(interestedIn) },
                      { label: 'City', done: Boolean(city.trim()) },
                      { label: 'Bio', done: Boolean(bio.trim()) },
                      { label: 'Photo', done: Boolean(hasValidPreview) },
                    ].map(step => (
                      <span key={step.label} className={step.done ? 'is-done' : ''}>
                        {step.done ? '✓ ' : '· '}
                        {step.label}
                      </span>
                    ))}
                  </div>
                </div>

                <form className="profile-form-grid profile-edit-form" onSubmit={save}>
                  <div className="field-group">
                    <label htmlFor="profile-name">Display name</label>
                    <input
                      id="profile-name"
                      autoFocus
                      required
                      maxLength={60}
                      value={name}
                      onChange={event => setName(event.target.value)}
                      placeholder="How should people call you?"
                    />
                  </div>

                  <div className="field-group">
                    <label htmlFor="profile-city">City</label>
                    <input
                      id="profile-city"
                      required
                      maxLength={80}
                      value={city}
                      onChange={event => setCity(event.target.value)}
                      placeholder="e.g. Nairobi"
                    />
                  </div>

                  <div className="field-group">
                    <label htmlFor="profile-birth">Date of birth (18+)</label>
                    <input
                      id="profile-birth"
                      required
                      type="date"
                      min="1900-01-01"
                      max={maxBirthDate}
                      value={birthDate}
                      onChange={event => setBirthDate(event.target.value)}
                    />
                  </div>

                  <div className="field-group">
                    <label htmlFor="profile-gender">Gender</label>
                    <select
                      id="profile-gender"
                      required
                      value={gender}
                      onChange={event => setGender(event.target.value)}
                    >
                      <option value="">Select your gender</option>
                      <option value="woman">Woman</option>
                      <option value="man">Man</option>
                      <option value="non-binary">Non-binary</option>
                      <option value="prefer-not-to-say">Prefer not to say</option>
                    </select>
                  </div>

                  <div className="field-group profile-form-full">
                    <label htmlFor="profile-interested">Interested in</label>
                    <select
                      id="profile-interested"
                      required
                      value={interestedIn}
                      onChange={event => setInterestedIn(event.target.value)}
                    >
                      <option value="">Choose who you’re interested in</option>
                      <option value="men">Men</option>
                      <option value="women">Women</option>
                      <option value="non-binary">Non-binary people</option>
                      <option value="everyone">Everyone</option>
                    </select>
                  </div>

                  <div className="field-group profile-form-full">
                    <div className="profile-bio-label-row">
                      <label htmlFor="profile-bio">About me</label>
                      <span className="field-optional tabular-nums">{bio.length}/500</span>
                    </div>
                    <textarea
                      id="profile-bio"
                      required
                      rows={4}
                      maxLength={500}
                      value={bio}
                      onChange={event => setBio(event.target.value)}
                      placeholder="Share a weekend habit, favorite spot, or what you're looking forward to."
                    />
                  </div>

                  <div className="profile-form-full profile-edit-actions">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setView('preview')}
                    >
                      Preview card
                    </button>
                    <button type="submit" className="btn-primary" disabled={busy}>
                      {busy ? 'Saving…' : 'Save profile'}
                    </button>
                  </div>
                </form>
              </section>
              </div>,
              document.body
            )}
          </>
        )}
        {photoPromptOpen && (
          <PhotoPromptSheet
            selectedTitle={extras.photoPromptTitle}
            caption={extras.photoPromptCaption}
            onSave={(title, caption) => {
              void saveExtras({ ...extras, photoPromptTitle: title, photoPromptCaption: caption });
              setPhotoPromptOpen(false);
            }}
            onClose={() => setPhotoPromptOpen(false)}
          />
        )}

        {tierSheetOpen && (
          <TierPerksSheet
            initialTier={tierSheetInitial}
            onClose={() => setTierSheetOpen(false)}
          />
        )}

        {superLikesSheetOpen && (
          <SuperLikesSheet
            onOpenGold={() => {
              setSuperLikesSheetOpen(false);
              setTierSheetInitial('gold');
              setTierSheetOpen(true);
            }}
            onClose={() => setSuperLikesSheetOpen(false)}
          />
        )}

        {myBoostsOpen && (
          <MyBoostsSheet
            boostsLeft={boostCredits}
            primetimeLeft={0}
            boostActive={boostIsActive}
            onGetMore={() => {
              setMyBoostsOpen(false);
              setBoostSheetOpen(true);
            }}
            onClose={() => setMyBoostsOpen(false)}
          />
        )}

        {boostSheetOpen && (
          <BoostSheet
            boostActive={boostIsActive}
            boostCredits={boostCredits}
            boostExpiresAt={effectiveBoostUntil}
            activating={boostActivating}
            onActivateBoost={activateBoost}
            avatarUrl={hasValidPreview ? preview : undefined}
            onOpenGold={() => {
              setBoostSheetOpen(false);
              setTierSheetInitial('gold');
              setTierSheetOpen(true);
            }}
            onClose={() => setBoostSheetOpen(false)}
          />
        )}

        {subscriptionsOpen && (
          <MySubscriptionSheet
            currentTier={safeTier}
            initialTier={safeTier === 'free' ? 'plus' : safeTier}
            onSelectTier={selectedTier => {
              setSubscriptionsOpen(false);
              setTierSheetInitial(selectedTier);
              setTierSheetOpen(true);
            }}
            onClose={() => setSubscriptionsOpen(false)}
          />
        )}

        {interestSheetTab && (
          <InterestTabsSheet
            initialTab={interestSheetTab}
            extras={extras}
            onSaveExtras={next => {
              void saveExtras(next);
            }}
            onClose={() => setInterestSheetTab(null)}
          />
        )}

        {highlightPickerKey && (
          <ProfileHighlightPickerSheet
            fieldKey={highlightPickerKey}
            currentValue={
              highlightPickerKey === 'languages'
                ? extras.languages.join(', ')
                : String(extras[highlightPickerKey] ?? '')
            }
            onSelectValue={val => {
              if (highlightPickerKey === 'languages') {
                const parsed = val
                  .split(',')
                  .map(s => s.trim())
                  .filter(Boolean)
                  .slice(0, 6);
                void saveExtras({ ...extras, languages: parsed.length ? parsed : ['English'] });
                return;
              }
              const patch: Partial<VeloProfileExtras> = { [highlightPickerKey]: val };
              if (highlightPickerKey === 'topArtists') patch.spotifyConnected = Boolean(val);
              if (highlightPickerKey === 'duolingoCourse') patch.duolingoConnected = Boolean(val);
              void saveExtras({ ...extras, ...patch });
            }}
            onClose={() => setHighlightPickerKey(null)}
          />
        )}

        {!isVideoVerified && (
          <VideoVerificationModal
            open={verifyModalOpen}
            alreadyVerified={false}
            verifiedAt={verifiedAtIso}
            onClose={() => setVerifyModalOpen(false)}
            onVerified={({ verifiedAt: stampedAt }) => {
              const nextProfile: Profile | null = profile
                ? { ...profile, is_verified: true, verified_at: stampedAt }
                : profile;
              const nextExtras: VeloProfileExtras = {
                ...extras,
                isVerified: true,
                verifiedAt: stampedAt,
                verificationEngine: 'mediapipe_face_landmarker',
              };
              if (nextProfile) setProfile(nextProfile);
              setExtras(nextExtras);
              setMessage('Video verification passed — your blue verified tick is now active.');
              void refreshCommunityState();
            }}
          />
        )}
      </main>
    </div>
  );
}
