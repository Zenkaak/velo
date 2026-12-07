'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { getPostSignOutPath } from '@/lib/pwa-install';
import MemberNav from '@/components/MemberNav';
import {
  cleanProfileExtras,
  loadMemberSettings,
  saveMemberSettings,
  syncAudienceToProfile,
} from '@/lib/member-settings';
import { ProfilePageSkeleton, SettingsSkeleton } from '@/components/VeloLoader';
import MyPhotosEditor from '@/components/MyPhotosEditor';
import { isOptimizableImageUrl, optimizePhotoFile } from '@/lib/image-optimize';
import { VOICE_INTROS_BUCKET, formatVoiceDuration, isSafeAudioUrl } from '@/lib/chat-media';
import type { HighlightPickerKey, InterestTabKey } from '@/components/InterestTabsSheet';
import {
  DEFAULT_PREFS,
  DEFAULT_PROFILE_EXTRAS,
  DEFAULT_SETTINGS,
  audienceToInterestedIn,
  clearVeloLocalCaches,
  interestedInToAudience,
  isSafeImageUrl,
  normalizePrefs,
  normalizeProfileExtras,
  normalizeSettings,
  safeRandomId,
  type VeloPrefsState,
  type VeloProfileExtras,
  type VeloSettingsState,
} from '@/lib/velo-local';

import { ProfileUpgradeDock, type VeloTierId } from '@/components/SwipeExtrasModals';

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

  useEffect(() => {
    if (!profile?.id || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('edit') !== '1') return;
    setView('edit');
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

  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voiceUploading, setVoiceUploading] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voiceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const voiceSecondsRef = useRef(0);

  useEffect(() => {
    setMounted(true);
    setMaxBirthDate(eighteenYearsAgo());
    const params = new URLSearchParams(window.location.search);
    if (params.get('verify') === '1') {
      setVerifyModalOpen(true);
    }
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
      .upload(path, prepared, { cacheControl: '3600', contentType: prepared.type, upsert: false });
    if (uploadError) throw uploadError;
    const { data: publicData } = supabase.storage.from('profile-photos').getPublicUrl(uploaded.path);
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
        setUserEmail(user.email ?? '');
        setIsAdmin(user.app_metadata?.role === 'admin');
        setProfile(normalizedProfile);
        setName(typeof normalizedProfile.display_name === 'string' ? normalizedProfile.display_name : '');
        setBirthDate(typeof normalizedProfile.birth_date === 'string' ? normalizedProfile.birth_date : '');
        setGender(typeof normalizedProfile.gender === 'string' ? normalizedProfile.gender : '');
        setInterestedIn(normalizedProfile.interested_in?.[0] ?? '');
        setCity(typeof normalizedProfile.city === 'string' ? normalizedProfile.city : '');
        setBio(typeof normalizedProfile.bio === 'string' ? normalizedProfile.bio : '');
        setPreview(rawAvatar);

        // Load all durable member state from Supabase before exposing editable settings.
        // No browser-local preference fallback: changes must follow the member across devices.
        const memberSettings = await loadMemberSettings(supabase, user.id);
        if (!active) return;
        const initialPrefs = normalizePrefs(memberSettings?.preferences ?? DEFAULT_PREFS);
        const initialSettings = normalizeSettings(memberSettings?.settings ?? DEFAULT_SETTINGS);
        const initialExtras = normalizeProfileExtras(memberSettings?.profile_extras ?? DEFAULT_PROFILE_EXTRAS);
        setPrefs(initialPrefs);
        setSettings(initialSettings);
        setExtras(initialExtras);
        setPreviewError(false);
        setBrokenExtraUrls({});
        setLoading(false);
        if (!memberSettings) {
          await saveMemberSettings(supabase, user.id, {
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
        .upload(path, prepared, { cacheControl: '3600', contentType: prepared.type, upsert: false });
      if (uploadError) throw uploadError;
      const { data: publicData } = supabase.storage.from('profile-photos').getPublicUrl(uploaded.path);
      const avatarUrl = publicData.publicUrl;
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
          .upload(path, prepared, { cacheControl: '3600', contentType: prepared.type, upsert: false });
        if (uploadError) throw uploadError;
        const { data: publicData } = supabase.storage.from('profile-photos').getPublicUrl(uploaded.path);
        avatarUrl = publicData.publicUrl;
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
      const syncedPrefs =
        prefs.lookingForAudience !== syncedAudience
          ? { ...prefs, lookingForAudience: syncedAudience }
          : prefs;
      if (syncedPrefs !== prefs) {
        setPrefs(syncedPrefs);
        await saveMemberSettings(supabase, profile.id, { preferences: syncedPrefs });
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
      setVerifiedTier('free');
      setBoostCredits(0);
      setBoostExpiresAt(null);
      setSuperLikesCount(0);
      return;
    }
    let active = true;
    const supabase = createClient();
    void Promise.all([
      supabase.rpc('get_my_membership_tier'),
      supabase.rpc('get_discovery_feed', { p_limit: 1, p_offset: 0, p_feed_tag: 'foryou', p_explore_id: null }),
      supabase.rpc('get_velo_super_like_wallet'),
    ]).then(([tierRes, feedRes, superRes]) => {
      if (!active) return;
      if (!tierRes.error) {
        const t = tierRes.data;
        setVerifiedTier(t === 'plus' || t === 'gold' || t === 'platinum' ? t : 'free');
      }
      if (!feedRes.error && feedRes.data && typeof feedRes.data === 'object') {
        const p = (feedRes.data as { profile?: { boost_credits?: number; boost_expires_at?: string | null } }).profile;
        if (p) {
          setBoostCredits(Math.max(0, Number(p.boost_credits ?? 0)));
          setBoostExpiresAt(p.boost_expires_at ?? null);
        }
      }
      if (!superRes.error) {
        setSuperLikesCount(Math.max(0, Number(superRes.data ?? 0)));
      }
    });
    return () => { active = false; };
  }, [profile?.id]);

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
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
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
    } catch {
      setVoiceRecording(false);
      setMessage('Microphone permission is needed to record your voice intro.');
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
      <main className={`page-main page-main-narrow page-main-profile${!loading && profile && view === 'main' ? ' has-profile-dock' : ''}`}>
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
            isAdmin={isAdmin}
            pushToggle={<PushNotificationToggle />}
            onBack={() => setView('main')}
            onEditProfile={() => setView('edit')}
            onOpenMode={() => router.push('/discover')}
            onPrefsChange={next => {
              const prevPrefs = prefs;
              const sanitizedPrefs =
                verifiedTier === 'free' ? { ...next, cityFilter: '' } : next;
              setPrefs(sanitizedPrefs);
              if (!profile?.id) {
                setMessage('Sign in again before changing preferences.');
                return;
              }
              const client = createClient();
              const audienceChanged = sanitizedPrefs.lookingForAudience !== prevPrefs.lookingForAudience;
              if (audienceChanged) {
                setInterestedIn(audienceToInterestedIn(sanitizedPrefs.lookingForAudience));
              }
              void Promise.all([
                saveMemberSettings(client, profile.id, { preferences: sanitizedPrefs }),
                audienceChanged
                  ? syncAudienceToProfile(client, profile.id, sanitizedPrefs.lookingForAudience)
                  : Promise.resolve(),
              ])
                .then(() => undefined)
                .catch(error => {
                  setPrefs(prevPrefs);
                  setMessage(error instanceof Error ? error.message : 'Could not save preferences. Please retry.');
                });
            }}
            onSettingsChange={next => {
              const prevSettings = settings;
              const hasIncognito = verifiedTier !== 'free';
              const sanitizedSettings =
                !hasIncognito && next.visibility === 'incognito'
                  ? { ...next, visibility: 'standard' as const }
                  : next;
              setSettings(sanitizedSettings);
              if (!profile?.id) {
                setMessage('Sign in again before changing settings.');
                return;
              }
              void saveMemberSettings(createClient(), profile.id, { settings: sanitizedSettings })
                .then(() => undefined)
                .catch(error => {
                  setSettings(prevSettings);
                  setMessage(error instanceof Error ? error.message : 'Could not save settings. Please retry.');
                });
            }}
            onShowMeChange={audience => {
              const normalized = audienceToInterestedIn(audience);
              const label = interestedInToAudience(normalized);
              const nextPrefs = { ...prefs, lookingForAudience: label };
              setInterestedIn(normalized);
              setPrefs(nextPrefs);
              if (profile?.id) {
                const client = createClient();
                void Promise.all([
                  syncAudienceToProfile(client, profile.id, label),
                  saveMemberSettings(client, profile.id, { preferences: nextPrefs }),
                ]).catch(err => setMessage(err instanceof Error ? err.message : 'Could not update Show Me preference.'));
              }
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
            <div className="profile-top-bar">
              <div className="profile-identity">
                <div className="profile-avatar-ring">
                  {hasValidPreview ? (
                    <Image
                      src={preview}
                      alt={name.trim() || 'Your avatar'}
                      fill
                      sizes="48px"
                      unoptimized={!isOptimizableImageUrl(preview)}
                      referrerPolicy="no-referrer"
                      style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                      onError={() => setPreviewError(true)}
                    />
                  ) : (
                    <span>{(name.trim().slice(0, 1) || 'V').toUpperCase()}</span>
                  )}
                </div>
                <div className="profile-name-cluster">
                  <div className="profile-name-line">
                    <h1 className="tabular-nums">
                      {name.trim() || 'Your name'}
                      {previewAge ? `, ${previewAge}` : ''}
                    </h1>
                    {isVideoVerified && (
                      <span className="swipe-verified" title="Video verified member" aria-label="Video verified profile">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M12 2 14.9 4.2l3.6-.3 1.2 3.4 3.1 1.9-.9 3.5 1.8 3.2-2.6 2.5-.1 3.6-3.5.7L15.6 24 12 22.5 8.4 24l-1.9-3.1-3.5-.7-.1-3.6L.3 14.1l1.8-3.2-.9-3.5 3.1-1.9 1.2-3.4 3.6.3L12 2zm-1.1 13.7 5.3-5.3-1.4-1.4-3.9 3.9-1.9-1.9-1.4 1.4 3.3 3.3z" />
                        </svg>
                      </span>
                    )}
                  </div>
                  <button type="button" className="profile-preview-link" onClick={() => setView('preview')}>
                    Preview ›
                  </button>
                </div>
              </div>

              <div className="matches-header-actions">
                <button
                  type="button"
                  className="icon-circle-btn"
                  aria-label="Share VELO"
                  onClick={() => void shareProfile()}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                    <polyline points="16 6 12 2 8 6" />
                    <line x1="12" y1="2" x2="12" y2="15" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="icon-circle-btn"
                  aria-label="Open Settings"
                  onClick={() => setView('settings')}
                >
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1Z" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="profile-chip-rail" aria-label="Profile highlights">
              <button
                type="button"
                className="profile-chip"
                onClick={() => setView('edit')}
                style={{ cursor: 'pointer' }}
              >
                📍 {city.trim() || 'Add city'}
              </button>
              <button
                type="button"
                className="profile-chip"
                onClick={() => setHighlightPickerKey('height')}
                style={{ cursor: 'pointer' }}
              >
                📏 {extras.height || 'Height +'}
              </button>
              <button
                type="button"
                className="profile-chip"
                onClick={() => setHighlightPickerKey('jobTitle')}
                style={{ cursor: 'pointer' }}
              >
                💼 {extras.jobTitle || 'Add role +'}
              </button>
              <button
                type="button"
                className="profile-chip"
                onClick={() => setHighlightPickerKey('relationshipGoal')}
                style={{ cursor: 'pointer' }}
              >
                ✨ {extras.relationshipGoal}
              </button>
              <span className="profile-chip">💬 {extras.languages.length ? extras.languages.join(', ') : 'English'}</span>
              <span className="profile-chip tabular-nums">{progressPercent}% complete</span>
            </div>

            {message && (
              <p className="banner-notice" role="status">
                {message}
              </p>
            )}

            {!isVideoVerified && (
              <section className="profile-verify-card" aria-label="Video Verification">
                <div className="profile-verify-left">
                  <div className="profile-verify-icon" aria-hidden="true">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14" />
                      <rect x="3" y="6" width="12" height="12" rx="2.5" />
                    </svg>
                  </div>
                  <div className="profile-verify-copy">
                    <strong>Verify with live video</strong>
                    <span>
                      Complete a quick 10-second live camera check to earn your blue verified tick.
                    </span>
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
            )}

            <h2 className="profile-section-heading profile-photos-heading">My Photos</h2>
            <section className="profile-photos-card profile-photos-strip-card" aria-label="My Photos">
              <div className="profile-photos-strip-6">
                {hasValidPreview ? (
                  <button
                    type="button"
                    className="profile-strip-slot is-filled is-first"
                    aria-label="Edit main profile photo"
                    onClick={() => setPhotosModalOpen(true)}
                  >
                    <Image
                      src={preview}
                      alt="Primary profile photo"
                      fill
                      sizes="140px"
                      unoptimized={!isOptimizableImageUrl(preview)}
                      referrerPolicy="no-referrer"
                      style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                      onError={() => setPreviewError(true)}
                    />
                  </button>
                ) : (
                  <label
                    htmlFor="profile-photo"
                    className="profile-strip-slot is-empty is-first"
                    aria-label="Upload main profile photo"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </label>
                )}

                {[0, 1, 2, 3, 4].map(idx => {
                  const extraUrl = extras.extraPhotos[idx];
                  const isLast = idx === 4;
                  if (extraUrl && isSafeImageUrl(extraUrl)) {
                    const isBroken = Boolean(brokenExtraUrls[extraUrl]);
                    return (
                      <button
                        key={idx}
                        type="button"
                        className={`profile-strip-slot is-filled${isLast ? ' is-last' : ''}`}
                        aria-label={`Edit photo ${idx + 2}`}
                        onClick={() => setPhotosModalOpen(true)}
                      >
                        {!isBroken ? (
                          <Image
                            unoptimized={!isOptimizableImageUrl(extraUrl)}
                            fill
                            sizes="140px"
                            src={extraUrl}
                            alt={`Gallery photo ${idx + 2}`}
                            referrerPolicy="no-referrer"
                            style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                            onError={() => setBrokenExtraUrls(curr => ({ ...curr, [extraUrl]: true }))}
                          />
                        ) : (
                          <span className="profile-strip-broken" aria-hidden="true">!</span>
                        )}
                      </button>
                    );
                  }
                  return (
                    <label
                      key={idx}
                      htmlFor={hasValidPreview ? 'profile-extra-photo' : 'profile-photo'}
                      className={`profile-strip-slot is-empty${isLast ? ' is-last' : ''}`}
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

              <div className="profile-photos-strip-foot">
                <p className="profile-strip-tip">
                  <span className="profile-strip-info-dot" aria-hidden="true">i</span>
                  <span>
                    {photo
                      ? 'New main photo selected. Tap Save to update your profile.'
                      : totalPhotosCount >= 6
                        ? 'All 6 photos added. Looking great on VELO.'
                        : totalPhotosCount === 0
                          ? 'Let’s add up to 6 photos so people can get to know you.'
                          : `Let’s add ${6 - totalPhotosCount} more photo${6 - totalPhotosCount === 1 ? '' : 's'}, including a photo of you outdoors.`}
                  </span>
                </p>
                {photo ? (
                  <button
                    type="button"
                    className="profile-strip-edit-btn"
                    disabled={busy}
                    onClick={() => void saveProfileChanges(false)}
                  >
                    {busy ? 'Saving…' : 'Save'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="profile-strip-edit-btn"
                    onClick={() => setPhotosModalOpen(true)}
                  >
                    Edit
                  </button>
                )}
              </div>
            </section>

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

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
              <h2 className="profile-section-heading" style={{ margin: 0 }}>
                My Prompts
              </h2>
              <button
                type="button"
                className="btn-dark-pill"
                style={{ width: 28, height: 28, minHeight: 28, padding: 0, borderRadius: '50%', fontSize: 16 }}
                aria-label="Add photo prompt"
                title="Add photo prompt"
                onClick={() => setPhotoPromptOpen(true)}
              >
                +
              </button>
            </div>
            <section className="prompts-grid" style={{ marginTop: 10 }} aria-label="My Prompts">
              <button type="button" className="prompt-square-card" onClick={() => setView('edit')}>
                <div>
                  <small>About me</small>
                  <p>{bio.trim() || 'Write a short bio so people know what you enjoy.'}</p>
                </div>
                <span className="prompt-pencil-btn" aria-hidden="true">
                  ✎
                </span>
              </button>

              <button type="button" className="prompt-square-card" onClick={() => setPhotoPromptOpen(true)}>
                <div>
                  <small>{extras.photoPromptTitle}</small>
                  <p>{extras.photoPromptCaption || 'Tap to answer a photo prompt.'}</p>
                </div>
                <span className="prompt-pencil-btn" aria-hidden="true">
                  ✎
                </span>
              </button>

              <button
                type="button"
                className="prompt-square-card"
                onClick={() => setHighlightPickerKey('prompt3Answer')}
              >
                <div>
                  <small>{extras.prompt3Title}</small>
                  <p>{extras.prompt3Answer || 'Select a prompt & write your answer.'}</p>
                </div>
                <span className="prompt-pencil-btn" aria-hidden="true">
                  ✎
                </span>
              </button>
            </section>

            <section className="voice-intro-card" aria-label="Voice Intro Prompt">
              <div className="voice-intro-head">
                <div>
                  <span className="eyebrow-line">Voice Intro</span>
                  <h3>Stand out with your voice</h3>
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
                        Record a 5–30 second clip so people hear your vibe before matching.
                      </p>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={voiceUploading}
                        onClick={() => void startVoiceRecording()}
                      >
                        {voiceUploading ? 'Saving clip…' : '🎙 Record Voice Intro'}
                      </button>
                    </>
                  )}
                </div>
              )}
            </section>

            <div style={{ height: 10 }} aria-hidden="true" />

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <h2 className="profile-section-heading" style={{ margin: 0 }}>My Interests</h2>
              <button
                type="button"
                className="btn-dark-pill"
                style={{ width: 28, height: 28, minHeight: 28, padding: 0, borderRadius: '50%', fontSize: 16 }}
                aria-label="Add an interest"
                title="Add an interest"
                onClick={() => setInterestSheetTab('interests')}
              >
                +
              </button>
            </div>
            {extras.interests.length > 0 && (
              <div className="pref-chips-wrap" style={{ margin: '12px 0' }} aria-label="Saved interests">
                {extras.interests.map(interest => (
                  <span key={interest} className="pref-chip">
                    {interest}
                    <button
                      type="button"
                      aria-label={`Remove ${interest}`}
                      onClick={() => saveExtras({ ...extras, interests: extras.interests.filter(item => item !== interest) })}
                      style={{ border: 0, background: 'transparent', marginLeft: 6, cursor: 'pointer', color: 'inherit' }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="interests-grid" aria-label="My Interests">
              {(
                [
                  { key: 'currentlyInto', label: 'Currently Into', icon: '⚡' },
                  { key: 'movieNight', label: 'Movie night', icon: '🎬' },
                  { key: 'watching', label: 'Watching', icon: '📺' },
                  { key: 'rootingFor', label: 'Rooting for', icon: '🏆' },
                  { key: 'playing', label: 'Playing', icon: '🎮' },
                  { key: 'listening', label: 'Listening', icon: '🎧' },
                ] as Array<{ key: InterestTabKey; label: string; icon: string }>
              ).map(item => (
                <button
                  key={item.key}
                  type="button"
                  className="interest-tile"
                  onClick={() => setInterestSheetTab(item.key)}
                >
                  <div className="interest-tile-top">
                    <span className="interest-tile-kicker">
                      {item.icon} {item.label}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>+</span>
                  </div>
                  <p className="interest-tile-val">{String(extras[item.key] ?? '') || 'Tap to add'}</p>
                </button>
              ))}
            </div>

            <div className="settings-menu-card" style={{ marginBottom: 14 }}>
              <button
                type="button"
                className="settings-menu-row is-compact"
                onClick={() => setHighlightPickerKey('topArtists')}
              >
                <div className="settings-row-stack">
                  <span className="settings-row-label">🎧 Top artists</span>
                  <span className="settings-row-sub">{extras.topArtists ? extras.topArtists : 'Add favorite artists'}</span>
                </div>
                <span className="velo-free-badge">
                  {extras.topArtists ? 'Edit' : 'Connect'}
                </span>
              </button>
              <button
                type="button"
                className="settings-menu-row is-compact"
                onClick={() => setHighlightPickerKey('duolingoCourse')}
              >
                <div className="settings-row-stack">
                  <span className="settings-row-label">🦉 Connect Duolingo</span>
                  <span className="settings-row-sub">{extras.duolingoCourse ? extras.duolingoCourse : 'Add Courses & Streak'}</span>
                </div>
                <span className="velo-free-badge">
                  {extras.duolingoCourse ? 'Edit' : 'Add Courses'}
                </span>
              </button>
            </div>

            <h2 className="profile-section-heading">My Basics &amp; Lifestyle</h2>
            <div className="settings-menu-card" style={{ marginBottom: 14 }}>
              <button type="button" className="settings-menu-row is-compact" onClick={() => setView('edit')}>
                <span className="settings-row-label">Gender &amp; Age</span>
                <span className="settings-row-end">
                  <span className="settings-row-val tabular-nums">{gender || 'Add gender'}{previewAge ? ` · ${previewAge}` : ''}</span>
                  <span className="settings-chevron" aria-hidden="true">{gender && previewAge ? '›' : '+'}</span>
                </span>
              </button>
              {([
                { key: 'zodiac', label: 'Zodiac' },
                { key: 'education', label: 'Education' },
                { key: 'familyPlans', label: 'Family Plans' },
                { key: 'communicationStyle', label: 'Communication Style' },
                { key: 'loveStyle', label: 'Love Style' },
                { key: 'pets', label: 'Pets' },
                { key: 'drinking', label: 'Drinking' },
                { key: 'smoking', label: 'Smoking' },
                { key: 'workout', label: 'Workout' },
                { key: 'socialMedia', label: 'Social Media' },
              ] as Array<{ key: HighlightPickerKey; label: string }>).map(item => {
                const value = String(extras[item.key] ?? '');
                return (
                  <button key={item.key} type="button" className="settings-menu-row is-compact" onClick={() => setHighlightPickerKey(item.key)}>
                    <span className="settings-row-label">{item.label}</span>
                    <span className="settings-row-end">
                      <span className="settings-row-val">{value || 'Select'}</span>
                      <span className="settings-chevron" aria-hidden="true">{value ? '›' : '+'}</span>
                    </span>
                  </button>
                );
              })}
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
                <button
                  type="button"
                  className="report-close"
                  onClick={() => setView('main')}
                  aria-label="Close profile editor"
                >
                  ×
                </button>
                <div className="profile-progress-band">
                  <div className="progress-header">
                    <div>
                      <span className="eyebrow-line">Profile completion</span>
                      <div className="progress-caption tabular-nums" style={{ marginTop: 2 }}>
                        <span>
                          {progressPercent === 100
                            ? 'Visible in discovery'
                            : `${profileProgress} of 7 details added`}
                        </span>
                      </div>
                    </div>
                    <span className="progress-pct tabular-nums">{progressPercent}%</span>
                  </div>
                  <div className="progress-track">
                    <span style={{ width: `${progressPercent}%` }} />
                  </div>
                </div>

                <form className="profile-form-grid" onSubmit={save}>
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

                  <div className="field-group">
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

                  <div className="field-group profile-form-full">
                    <label htmlFor="profile-bio">
                      About me <span className="field-optional tabular-nums">({bio.length}/500)</span>
                    </label>
                    <textarea
                      id="profile-bio"
                      required
                      rows={4}
                      maxLength={500}
                      value={bio}
                      onChange={event => setBio(event.target.value)}
                      placeholder="What makes you, you?"
                    />
                  </div>

                  <div className="profile-form-full card-action-row" style={{ marginTop: 4 }}>
                    <button className="btn-primary" disabled={busy}>
                      {busy ? 'Saving…' : 'Save profile ↗'}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setView('preview')}
                    >
                      Preview card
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

        {!loading && profile && view === 'main' && (
          <ProfileUpgradeDock
            tier={safeTier}
            boostActive={boostIsActive}
            superLikesCount={superLikesCount}
            boostsCount={boostCredits}
            onOpenBanner={() => {
              setTierSheetInitial(safeTier === 'free' ? 'plus' : safeTier);
              setTierSheetOpen(true);
            }}
            onOpenSuperLikes={() => setSuperLikesSheetOpen(true)}
            onOpenBoosts={() => setMyBoostsOpen(true)}
            onOpenSubscriptions={() => setSubscriptionsOpen(true)}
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
            currentValue={String(extras[highlightPickerKey] ?? '')}
            onSelectValue={val => {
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
            }}
          />
        )}
      </main>
    </div>
  );
}
