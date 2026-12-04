'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import PushNotificationToggle from '@/components/PushNotificationToggle';
import { cleanProfileExtras, loadMemberSettings, saveMemberSettings } from '@/lib/member-settings';
import SettingsView from '@/components/SettingsView';
import { PhotoPromptSheet } from '@/components/SwipeExtrasModals';
import {
  DEFAULT_PREFS,
  DEFAULT_PROFILE_EXTRAS,
  DEFAULT_SETTINGS,
  PREFS_STORAGE_KEY,
  PROFILE_EXTRAS_KEY,
  SETTINGS_STORAGE_KEY,
  readLocalState,
  writeLocalState,
  type VeloPrefsState,
  type VeloProfileExtras,
  type VeloSettingsState,
} from '@/lib/velo-local';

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
};

type ProfileView = 'main' | 'preview' | 'edit' | 'settings';

const PROFILE_CACHE_KEY = 'velo_profile_cache_v1';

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

  const [photoPromptOpen, setPhotoPromptOpen] = useState(false);
  const [interestPickerOpen, setInterestPickerOpen] = useState(false);
  const [interestDraft, setInterestDraft] = useState('');
  const [editingInterest, setEditingInterest] = useState<{
    key: keyof VeloProfileExtras;
    label: string;
    value: string;
  } | null>(null);
  const maxBirthDate = useMemo(() => eighteenYearsAgo(), []);
  const previewAge = useMemo(() => computeAge(birthDate), [birthDate]);
  const previewObjectUrl = useRef<string | null>(null);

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
    try {
      // Persist first: the profile UI must never report a successful edit that only exists locally.
      await saveMemberSettings(createClient(), profile.id, { profile_extras: cleanProfileExtras(next) });
      setExtras(next);
      writeLocalState(PROFILE_EXTRAS_KEY, next);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save profile details. Please try again.');
      return false;
    }
  }

  async function addExtraPhoto(file?: File) {
    if (!file || !profile) return;
    if (!PHOTO_TYPES.includes(file.type) || file.size > MAX_PHOTO_SIZE) {
      setMessage('Choose a JPG, PNG, or WebP photo up to 5 MB.');
      return;
    }
    if (extras.extraPhotos.length >= 5) {
      setMessage('You can add up to five extra photos.');
      return;
    }
    setMessage('Uploading extra photo…');
    try {
      const supabase = createClient();
      const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `${profile.id}/extras/${crypto.randomUUID()}.${extension}`;
      const { data: uploaded, error: uploadError } = await supabase.storage
        .from('profile-photos')
        .upload(path, file, { cacheControl: '3600', contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      const { data: publicData } = supabase.storage.from('profile-photos').getPublicUrl(uploaded.path);
      const nextPhotos = [...extras.extraPhotos, publicData.publicUrl].slice(0, 5);
      saveExtras({ ...extras, extraPhotos: nextPhotos });
      setMessage('Extra photo uploaded and saved.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not upload the extra photo.');
    }
  }

  useEffect(
    () => () => {
      if (previewObjectUrl.current) URL.revokeObjectURL(previewObjectUrl.current);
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

        // Hydrate the last profile snapshot immediately while the fresh database read runs.
        // The user ID guard prevents showing another account's cached profile after a sign-in switch.
        try {
          const rawCache = window.localStorage.getItem(PROFILE_CACHE_KEY);
          if (rawCache) {
            const cached = JSON.parse(rawCache) as {
              id?: string;
              profile?: Profile;
              preferences?: VeloPrefsState;
              settings?: VeloSettingsState;
              extras?: VeloProfileExtras;
            };
            if (cached.id === user.id && cached.profile) {
              const snapshot = cached.profile;
              setProfile(snapshot);
              setName(snapshot.display_name ?? '');
              setBirthDate(snapshot.birth_date ?? '');
              setGender(snapshot.gender ?? '');
              setInterestedIn(snapshot.interested_in?.[0] ?? '');
              setCity(snapshot.city ?? '');
              setBio(snapshot.bio ?? '');
              setPreview(snapshot.avatar_url ?? '');
              if (cached.preferences) setPrefs(cached.preferences);
              if (cached.settings) setSettings(cached.settings);
              if (cached.extras) setExtras(cached.extras);
              setLoading(false);
            }
          }
        } catch {
          // A stale or malformed cache is ignored; the database remains authoritative.
        }

        const [{ data, error }, memberSettings] = await Promise.all([
          supabase
            .from('profiles')
            .select('id, display_name, birth_date, gender, interested_in, city, bio, avatar_url, is_complete')
            .eq('id', user.id)
            .maybeSingle(),
          loadMemberSettings(supabase, user.id),
        ]);
        if (error) throw error;
        if (!active) return;
        const current = (data as Profile | null) ?? {
          id: user.id,
          display_name: '',
          birth_date: '',
          gender: '',
          interested_in: [],
          city: '',
          bio: '',
          avatar_url: '',
          is_complete: false,
        };
        setUserEmail(user.email ?? '');
        setIsAdmin(user.app_metadata?.role === 'admin');
        setProfile(current);
        setName(current.display_name ?? '');
        setBirthDate(current.birth_date ?? '');
        setGender(current.gender ?? '');
        setInterestedIn(current.interested_in?.[0] ?? '');
        setCity(current.city ?? '');
        setBio(current.bio ?? '');
        setPreview(current.avatar_url ?? '');
        const storedPrefs = memberSettings?.preferences;
        const storedSettings = memberSettings?.settings;
        const storedExtras = memberSettings?.profile_extras;
        const initialPrefs = storedPrefs ? { ...DEFAULT_PREFS, ...storedPrefs } : readLocalState(PREFS_STORAGE_KEY, DEFAULT_PREFS);
        const initialSettings = storedSettings ? { ...DEFAULT_SETTINGS, ...storedSettings } : readLocalState(SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS);
        const initialExtras = storedExtras ? { ...DEFAULT_PROFILE_EXTRAS, ...storedExtras } : readLocalState(PROFILE_EXTRAS_KEY, DEFAULT_PROFILE_EXTRAS);
        setPrefs(initialPrefs);
        setSettings(initialSettings);
        setExtras(initialExtras);
        try {
          window.localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify({
            id: user.id,
            profile: current,
            preferences: initialPrefs,
            settings: initialSettings,
            extras: initialExtras,
          }));
        } catch {
          // Cache is an optimization only; persistence remains in Supabase.
        }
        if (!memberSettings) {
          await saveMemberSettings(supabase, user.id, {
            preferences: initialPrefs,
            settings: initialSettings,
            profile_extras: cleanProfileExtras(initialExtras),
            double_date_friends: [],
          });
        }
        setPreviewError(false);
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

  function choosePhoto(file?: File) {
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
    setMessage('New photo selected. Save changes to publish it.');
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
        const extension = photo.type === 'image/png' ? 'png' : photo.type === 'image/webp' ? 'webp' : 'jpg';
        const path = `${profile.id}/${crypto.randomUUID()}.${extension}`;
        const { data: uploaded, error: uploadError } = await supabase.storage
          .from('profile-photos')
          .upload(path, photo, { cacheControl: '3600', contentType: photo.type, upsert: false });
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
      try {
        window.localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify({
          id: profile.id,
          profile: updatedProfile,
          preferences: prefs,
          settings,
          extras,
        }));
      } catch {
        // Cache is optional; the saved profile remains authoritative in Supabase.
      }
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
    await createClient().auth.signOut();
    router.replace('/');
  }

  const profileProgress = [
    name.trim(),
    birthDate,
    gender,
    interestedIn,
    city.trim(),
    bio.trim(),
    preview,
  ].filter(Boolean).length;
  const progressPercent = Math.round((profileProgress / 7) * 100);

  return (
    <div className="member-shell">
      <MemberNav isAdmin={isAdmin} />
      <main className="page-main page-main-narrow">
        {loading ? (
          <p className="status-text">Loading profile…</p>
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
              setPrefs(next);
              if (!profile?.id) {
                setMessage('Sign in again before changing preferences.');
                return;
              }
              void saveMemberSettings(createClient(), profile.id, { preferences: next })
                .then(() => writeLocalState(PREFS_STORAGE_KEY, next))
                .catch(error => setMessage(error instanceof Error ? error.message : 'Could not save preferences. Please retry.'));
            }}
            onSettingsChange={next => {
              setSettings(next);
              if (!profile?.id) {
                setMessage('Sign in again before changing settings.');
                return;
              }
              void saveMemberSettings(createClient(), profile.id, { settings: next })
                .then(() => writeLocalState(SETTINGS_STORAGE_KEY, next))
                .catch(error => setMessage(error instanceof Error ? error.message : 'Could not save settings. Please retry.'));
            }}
            onLogout={() => void logout()}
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
                {preview && !previewError ? (
                  <Image
                    src={preview}
                    alt="Live preview of your discovery card"
                    fill
                    sizes="390px"
                    unoptimized
                    style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                    onError={() => setPreviewError(true)}
                  />
                ) : (
                  <span className="swipe-card-monogram">
                    {(name.trim().slice(0, 1) || 'V').toUpperCase()}
                  </span>
                )}
                <div className="swipe-card-bars" aria-hidden="true">
                  <span className="active" />
                  <span />
                  <span />
                </div>
                <div className="swipe-card-scrim" />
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
                      {profile.is_complete && (
                        <span className="swipe-verified" aria-label="Complete profile">
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <path d="M12 2 14.9 4.2l3.6-.3 1.2 3.4 3.1 1.9-.9 3.5 1.8 3.2-2.6 2.5-.1 3.6-3.5.7L15.6 24 12 22.5 8.4 24l-1.9-3.1-3.5-.7-.1-3.6L.3 14.1l1.8-3.2-.9-3.5 3.1-1.9 1.2-3.4 3.6.3L12 2zm-1.1 13.7 5.3-5.3-1.4-1.4-3.9 3.9-1.9-1.9-1.4 1.4 3.3 3.3z" />
                          </svg>
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="swipe-section-block">
                    <span className="swipe-section-kicker">Looking for</span>
                    <p className="swipe-section-value">{formatInterestedIn(interestedIn)}</p>
                  </div>
                  <div className="swipe-card-chips">
                    <span className="swipe-card-chip accent">{city.trim() || 'Your city'}</span>
                    <span className="swipe-card-chip">18+ Verified</span>
                  </div>
                  <p className="swipe-bio-preview">
                    {bio.trim() || 'Your bio appears here when people discover you.'}
                  </p>
                </div>
              </article>
            </div>
          </>
        ) : (
          <>
            <div className="profile-top-bar">
              <div className="profile-identity">
                <div className="profile-avatar-ring">
                  {preview && !previewError ? (
                    <Image
                      src={preview}
                      alt={name.trim() || 'Your avatar'}
                      fill
                      sizes="56px"
                      unoptimized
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
                    {profile.is_complete && (
                      <span className="swipe-verified" aria-label="Complete profile">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M12 2 14.9 4.2l3.6-.3 1.2 3.4 3.1 1.9-.9 3.5 1.8 3.2-2.6 2.5-.1 3.6-3.5.7L15.6 24 12 22.5 8.4 24l-1.9-3.1-3.5-.7-.1-3.6L.3 14.1l1.8-3.2-.9-3.5 3.1-1.9 1.2-3.4 3.6.3L12 2zm-1.1 13.7 5.3-5.3-1.4-1.4-3.9 3.9-1.9-1.9-1.4 1.4 3.3 3.3z" />
                        </svg>
                      </span>
                    )}
                  </div>
                  <button type="button" className="profile-preview-link" onClick={() => setView('preview')}>
                    Preview ▸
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
                    width="18"
                    height="18"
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
                onClick={() =>
                  setEditingInterest({ key: 'height', label: 'Height', value: extras.height })
                }
                style={{ cursor: 'pointer' }}
              >
                📏 {extras.height || 'Height +'}
              </button>
              <button
                type="button"
                className="profile-chip"
                onClick={() =>
                  setEditingInterest({ key: 'jobTitle', label: 'Role / Career', value: extras.jobTitle })
                }
                style={{ cursor: 'pointer' }}
              >
                💼 {extras.jobTitle || 'Add role +'}
              </button>
              <button
                type="button"
                className="profile-chip"
                onClick={() =>
                  setEditingInterest({
                    key: 'relationshipGoal',
                    label: 'Looking for',
                    value: extras.relationshipGoal,
                  })
                }
                style={{ cursor: 'pointer' }}
              >
                ✨ {extras.relationshipGoal}
              </button>
              <span className="profile-chip">💬 {extras.languages.join(', ')}</span>
              <span className="profile-chip tabular-nums">{progressPercent}% complete</span>
            </div>

            {message && (
              <p className="banner-notice" role="status">
                {message}
              </p>
            )}

            <section className="profile-photos-card" aria-label="My Photos">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <h2 style={{ margin: 0 }}>My Photos</h2>
                <span className="tabular-nums" style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-muted)' }}>
                  {1 + extras.extraPhotos.length}/6
                </span>
              </div>
              <div className="profile-photos-grid-6">
                <div className="profile-photo-frame">
                  {preview && !previewError ? (
                    <Image
                      src={preview}
                      alt="Primary profile photo"
                      fill
                      sizes="180px"
                      unoptimized
                      style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                      onError={() => setPreviewError(true)}
                    />
                  ) : (
                    <span className="member-monogram" style={{ fontSize: 38 }}>
                      {(name.trim().slice(0, 1) || 'V').toUpperCase()}
                    </span>
                  )}
                </div>

                {[0, 1, 2, 3, 4].map(idx => {
                  const extraUrl = extras.extraPhotos[idx];
                  if (extraUrl) {
                    return (
                      <div key={idx} className="profile-photo-frame">
                        <Image unoptimized width={1200} height={1200}
                          src={extraUrl}
                          alt={`Gallery photo ${idx + 2}`}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 20%' }}
                        />
                        <button
                          type="button"
                          className="profile-photo-remove"
                          aria-label={`Remove photo ${idx + 2}`}
                          onClick={() =>
                            saveExtras({
                              ...extras,
                              extraPhotos: extras.extraPhotos.filter((_, i) => i !== idx),
                            })
                          }
                        >
                          ×
                        </button>
                      </div>
                    );
                  }
                  if (idx === extras.extraPhotos.length) {
                    return (
                      <label key={idx} htmlFor="profile-extra-photo" className="profile-photo-upload-tile">
                        <svg
                          width="20"
                          height="20"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="var(--brand)"
                          strokeWidth="2.4"
                          aria-hidden="true"
                        >
                          <circle cx="12" cy="12" r="9" />
                          <path d="M12 8v8M8 12h8" />
                        </svg>
                        <strong>Add photo</strong>
                      </label>
                    );
                  }
                  return (
                    <button
                      key={idx}
                      type="button"
                      className="profile-photo-upload-tile"
                      onClick={() => setPhotoPromptOpen(true)}
                    >
                      <span style={{ fontSize: 18 }} aria-hidden="true">
                        +
                      </span>
                      <span>Photo slot</span>
                    </button>
                  );
                })}
              </div>

              <input
                id="profile-photo"
                className="sr-only-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={event => choosePhoto(event.target.files?.[0])}
              />
              <input
                id="profile-extra-photo"
                className="sr-only-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={event => addExtraPhoto(event.target.files?.[0])}
              />
              <div className="profile-photos-foot">
                <p>Get up to 2x more Likes with 6 pics.</p>
                {photo ? (
                  <button
                    type="button"
                    className="btn-dark-pill"
                    style={{ width: 'auto', minHeight: 36, padding: '7px 16px' }}
                    disabled={busy}
                    onClick={() => void saveProfileChanges(false)}
                  >
                    {busy ? 'Saving…' : 'Save Photo'}
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <label
                      htmlFor="profile-photo"
                      className="btn-secondary"
                      style={{ minHeight: 36, padding: '7px 12px', fontSize: 12, cursor: 'pointer' }}
                    >
                      Main Photo
                    </label>
                    <button
                      type="button"
                      className="btn-dark-pill"
                      style={{ width: 'auto', minHeight: 36, padding: '7px 18px' }}
                      onClick={() => setView(current => (current === 'edit' ? 'main' : 'edit'))}
                    >
                      {view === 'edit' ? 'Close' : 'Edit'}
                    </button>
                  </div>
                )}
              </div>
            </section>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
              <h2 className="profile-section-heading" style={{ margin: 0 }}>
                My Prompts
              </h2>
              <button
                type="button"
                className="btn-dark-pill"
                style={{ width: 32, height: 32, minHeight: 32, padding: 0, borderRadius: '50%' }}
                aria-label="Add photo prompt"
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
                onClick={() =>
                  setEditingInterest({
                    key: 'prompt3Answer',
                    label: extras.prompt3Title,
                    value: extras.prompt3Answer,
                  })
                }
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

            <Link href="/notifications" className="velo-free-banner">
              <div>
                <span className="velo-free-banner-tag">VELO FREE · ALL ACCESS</span>
                <p>See who likes you, free rewinds, and unlimited mutual chat.</p>
              </div>
              <span className="velo-free-badge">Included ✓</span>
            </Link>

            <div className="velo-perks-strip" aria-label="VELO included perks">
              <div className="velo-perk-stat">
                <strong>Unlimited</strong>
                <span>Priority Likes</span>
              </div>
              <div className="velo-perk-stat">
                <strong>Free</strong>
                <span>Profile Boosts</span>
              </div>
              <div className="velo-perk-stat">
                <strong>∞</strong>
                <span>Free Rewinds</span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <h2 className="profile-section-heading" style={{ margin: 0 }}>My Interests</h2>
              <button
                type="button"
                className="btn-dark-pill"
                style={{ width: 34, height: 34, minHeight: 34, padding: 0, borderRadius: '50%' }}
                aria-label="Add an interest"
                onClick={() => setInterestPickerOpen(true)}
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
                ] as Array<{ key: keyof VeloProfileExtras; label: string; icon: string }>
              ).map(item => (
                <button
                  key={item.key}
                  type="button"
                  className="interest-tile"
                  onClick={() =>
                    setEditingInterest({
                      key: item.key,
                      label: item.label,
                      value: String(extras[item.key] ?? ''),
                    })
                  }
                >
                  <div className="interest-tile-top">
                    <span className="interest-tile-kicker">
                      {item.icon} {item.label}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>✎</span>
                  </div>
                  <p className="interest-tile-val">{String(extras[item.key] ?? '')}</p>
                </button>
              ))}
            </div>

            <div className="settings-menu-card" style={{ marginBottom: 16 }}>
              <button
                type="button"
                className="settings-menu-row"
                style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
                onClick={() =>
                  setEditingInterest({
                    key: 'topArtists',
                    label: 'Top artists (Spotify)',
                    value: extras.topArtists,
                  })
                }
              >
                <div>
                  <strong>🎧 Top artists</strong>
                  <span>{extras.topArtists ? extras.topArtists : 'Add favorite artists'}</span>
                </div>
                <span className="velo-free-badge">
                  {extras.topArtists ? 'Edit' : 'Connect'}
                </span>
              </button>
              <button
                type="button"
                className="settings-menu-row"
                style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
                onClick={() =>
                  setEditingInterest({
                    key: 'duolingoCourse',
                    label: 'Duolingo Course & Streak',
                    value: extras.duolingoCourse,
                  })
                }
              >
                <div>
                  <strong>🦉 Connect Duolingo</strong>
                  <span>{extras.duolingoCourse ? extras.duolingoCourse : 'Add Courses & Streak'}</span>
                </div>
                <span className="velo-free-badge">
                  {extras.duolingoCourse ? 'Edit' : 'Add Courses'}
                </span>
              </button>
            </div>

            <h2 className="profile-section-heading">My Basics &amp; Lifestyle</h2>
            <div className="settings-menu-card" style={{ marginBottom: 16 }}>
              <button type="button" className="settings-menu-row" style={{ width: "100%", textAlign: "left", border: 0, background: "transparent", cursor: "pointer" }} onClick={() => setView("edit")}>
                <div><strong>Gender &amp; Age</strong><span className="tabular-nums">{gender || "Add gender"}{previewAge ? " · " + previewAge : ""}</span></div>
                <span className="settings-chevron" aria-hidden="true">{gender && previewAge ? "›" : "+"}</span>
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
              ] as Array<{ key: keyof VeloProfileExtras; label: string }>).map(item => {
                const value = String(extras[item.key] ?? "");
                return (
                  <button key={item.key} type="button" className="settings-menu-row" style={{ width: "100%", textAlign: "left", border: 0, background: "transparent", cursor: "pointer" }} onClick={() => setEditingInterest({ key: item.key, label: item.label, value })}>
                    <div><strong>{item.label}</strong><span>{value || "Add " + item.label.toLowerCase()}</span></div>
                    <span className="settings-chevron" aria-hidden="true">{value ? "✎" : "+"}</span>
                  </button>
                );
              })}
              <Link href="/dashboard" className="settings-menu-row">
                <div><strong>More Profile Controls</strong><span>Activity stats, push alerts &amp; discovery preferences</span></div>
                <span className="settings-chevron" aria-hidden="true">›</span>
              </Link>
            </div>
            {view === 'edit' && typeof document !== 'undefined' && createPortal(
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
              saveExtras({ ...extras, photoPromptTitle: title, photoPromptCaption: caption });
              setPhotoPromptOpen(false);
            }}
            onClose={() => setPhotoPromptOpen(false)}
          />
        )}

        {interestPickerOpen && (
          <div
            className="report-backdrop"
            role="presentation"
            onMouseDown={event => {
              if (event.target === event.currentTarget) setInterestPickerOpen(false);
            }}
          >
            <section className="report-dialog" role="dialog" aria-modal="true" aria-label="Add profile interest">
              <button type="button" className="report-close" onClick={() => setInterestPickerOpen(false)} aria-label="Close">×</button>
              <span className="eyebrow-line">Your profile</span>
              <h2>Add an interest</h2>
              <p className="report-lead">Choose an interest to add it to your VELO profile. It will be saved to your account.</p>
              <div className="pref-chips-wrap" style={{ margin: '14px 0' }}>
                {['Coffee', 'Travel', 'Foodie', 'Soul music', 'Art Galleries', 'Live Jazz', 'Fitness', 'Cinema', 'Outdoors', 'Festivals', 'Photography', 'Cooking', 'Gaming', 'Reading', 'Hiking', 'Fashion'].map(item => (
                  <button
                    key={item}
                    type="button"
                    className={`pref-chip${interestDraft === item ? ' active' : ''}`}
                    onClick={() => {
                      if (extras.interests.some(value => value.toLowerCase() === item.toLowerCase())) return;
                      void (async () => {
                        const saved = await saveExtras({ ...extras, interests: [...extras.interests, item].slice(0, 30) });
                        if (saved) {
                          setInterestPickerOpen(false);
                          setMessage(`${item} added to your profile.`);
                        }
                      })();
                    }}
                  >
                    + {item}
                  </button>
                ))}
              </div>
              <form onSubmit={event => {
                event.preventDefault();
                const value = interestDraft.trim();
                if (!value || extras.interests.some(item => item.toLowerCase() === value.toLowerCase())) return;
                void (async () => {
                  const saved = await saveExtras({ ...extras, interests: [...extras.interests, value].slice(0, 30) });
                  if (saved) {
                    setInterestDraft('');
                    setInterestPickerOpen(false);
                    setMessage(`${value} added to your profile.`);
                  }
                })();
              }}>
                <input
                  value={interestDraft}
                  onChange={event => setInterestDraft(event.target.value)}
                  placeholder="Or add your own interest"
                  maxLength={40}
                />
                <div className="report-dialog-foot">
                  <span>{extras.interests.length}/30 saved</span>
                  <button type="submit" className="btn-primary" disabled={!interestDraft.trim() || extras.interests.length >= 30}>Add to profile +</button>
                </div>
              </form>
            </section>
          </div>
        )}
        {editingInterest && (
          <div
            className="report-backdrop"
            role="presentation"
            onMouseDown={e => {
              if (e.target === e.currentTarget) setEditingInterest(null);
            }}
          >
            <section className="report-dialog" role="dialog" aria-modal="true">
              <button
                type="button"
                className="report-close"
                onClick={() => setEditingInterest(null)}
                aria-label="Close"
              >
                ×
              </button>
              <span className="eyebrow-line">Profile Highlight</span>
              <h2>Edit {editingInterest.label}</h2>
              <form
                onSubmit={e => {
                  e.preventDefault();
                  const trimmed = editingInterest.value.trim();
                  const patch: Partial<VeloProfileExtras> = { [editingInterest.key]: trimmed };
                  if (editingInterest.key === 'topArtists') patch.spotifyConnected = Boolean(trimmed);
                  if (editingInterest.key === 'duolingoCourse') patch.duolingoConnected = Boolean(trimmed);
                  void saveExtras({
                    ...extras,
                    ...patch,
                  });
                  setEditingInterest(null);
                }}
              >
                <input
                  value={editingInterest.value}
                  onChange={e =>
                    setEditingInterest(curr => (curr ? { ...curr, value: e.target.value } : null))
                  }
                  placeholder={`Enter ${editingInterest.label.toLowerCase()}...`}
                  maxLength={120}
                />
                <div className="report-dialog-foot">
                  <span />
                  <button type="submit" className="btn-primary">
                    Save Highlight
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
