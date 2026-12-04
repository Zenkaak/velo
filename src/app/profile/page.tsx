'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import PushNotificationToggle from '@/components/PushNotificationToggle';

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
  const maxBirthDate = useMemo(() => eighteenYearsAgo(), []);
  const previewAge = useMemo(() => computeAge(birthDate), [birthDate]);
  const previewObjectUrl = useRef<string | null>(null);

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
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) {
          router.replace('/auth');
          return;
        }
        const { data, error } = await supabase
          .from('profiles')
          .select('id, display_name, birth_date, gender, interested_in, city, bio, avatar_url, is_complete')
          .eq('id', user.id)
          .maybeSingle();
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
        setPreviewError(false);
        if (!current.is_complete) {
          setView('edit');
        }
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
      setProfile({
        ...profile,
        display_name: name.trim(),
        birth_date: birthDate,
        gender,
        interested_in: [interestedIn],
        city: city.trim(),
        bio: bio.trim(),
        avatar_url: avatarUrl || null,
        is_complete: complete,
      });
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
                <h1>Settings</h1>
              </div>
            </div>

            <p className="settings-group-label">Account Settings</p>
            <div className="settings-menu-card">
              <div className="settings-menu-row">
                <div>
                  <strong>Email</strong>
                  <span>{userEmail || 'Signed-in account'}</span>
                </div>
              </div>
              <button
                type="button"
                className="settings-menu-row"
                style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
                onClick={() => setView('edit')}
              >
                <div>
                  <strong>Profile details &amp; photo</strong>
                  <span className="tabular-nums">{progressPercent}% complete</span>
                </div>
                <span className="settings-chevron" aria-hidden="true">›</span>
              </button>
              <Link href="/dashboard" className="settings-menu-row">
                <div>
                  <strong>Activity overview</strong>
                  <span>View matches, likes sent, and alerts summary</span>
                </div>
                <span className="settings-chevron" aria-hidden="true">›</span>
              </Link>
            </div>

            <p className="settings-group-label">Discovery Settings</p>
            <div className="settings-menu-card">
              <button
                type="button"
                className="settings-menu-row"
                style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
                onClick={() => setView('edit')}
              >
                <div>
                  <strong>City</strong>
                  <span>{city.trim() || 'Set your city'}</span>
                </div>
                <span className="settings-chevron" aria-hidden="true">›</span>
              </button>
              <button
                type="button"
                className="settings-menu-row"
                style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
                onClick={() => setView('edit')}
              >
                <div>
                  <strong>Show Me</strong>
                  <span>{formatInterestedIn(interestedIn)}</span>
                </div>
                <span className="settings-chevron" aria-hidden="true">›</span>
              </button>
              <Link href="/discover" className="settings-menu-row">
                <div>
                  <strong>Swipe Deck</strong>
                  <span>Open discovery &amp; preferences</span>
                </div>
                <span className="settings-chevron" aria-hidden="true">›</span>
              </Link>
            </div>

            <p className="settings-group-label">App Settings</p>
            <div className="settings-menu-card">
              <div className="settings-menu-row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <strong>Push Notifications</strong>
                  <span>Get alerted for new matches and messages</span>
                </div>
                <PushNotificationToggle />
              </div>
              <Link href="/notifications" className="settings-menu-row">
                <div>
                  <strong>Likes &amp; Alerts</strong>
                  <span>See everyone who liked you and unread activity</span>
                </div>
                <span className="settings-chevron" aria-hidden="true">›</span>
              </Link>
            </div>

            {isAdmin && (
              <>
                <p className="settings-group-label">Trust &amp; Safety</p>
                <div className="settings-menu-card">
                  <Link href="/admin/reports" className="settings-menu-row">
                    <div>
                      <strong>Moderation Reports</strong>
                      <span>Review open member safety reports</span>
                    </div>
                    <span className="settings-chevron" aria-hidden="true">›</span>
                  </Link>
                </div>
              </>
            )}

            <button type="button" className="settings-logout-card" onClick={() => void logout()}>
              Logout
            </button>

            <div className="settings-version-foot">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="var(--brand)" aria-hidden="true">
                <path d="M12.3 2.2c.8 3.6-1.5 5.4-3.4 7.1A5.9 5.9 0 0 0 6.5 14a5.5 5.5 0 1 0 11 0c0-3.3-2-5.9-4.1-8.3-.4-.5-.8-1.9-1.1-3.5z" />
              </svg>
              <span>VELO · Mutual Dating</span>
            </div>
          </>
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
              <span className="profile-chip">{city.trim() || 'Add city'}</span>
              <span className="profile-chip">{formatInterestedIn(interestedIn)}</span>
              <span className="profile-chip tabular-nums">{progressPercent}% complete</span>
              {profile.is_complete && (
                <Link href="/discover" className="profile-chip" style={{ color: 'var(--brand)' }}>
                  Swipe ↗
                </Link>
              )}
            </div>

            {message && (
              <p className="banner-notice" role="status">
                {message}
              </p>
            )}

            <section className="profile-photos-card" aria-label="My Photos">
              <h2>My Photos</h2>
              <div className="profile-photos-grid">
                <div className="profile-photo-frame">
                  {preview && !previewError ? (
                    <Image
                      src={preview}
                      alt="Profile photo"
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

                <label htmlFor="profile-photo" className="profile-photo-upload-tile">
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="var(--brand)"
                    strokeWidth="2.2"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 8v8M8 12h8" />
                  </svg>
                  <strong>{preview ? 'Change photo' : 'Add photo'}</strong>
                  <span>JPG, PNG or WebP</span>
                </label>

                <button
                  type="button"
                  className="profile-photo-upload-tile"
                  onClick={() => setView('preview')}
                  style={{ borderStyle: 'solid' }}
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  <strong>Card preview</strong>
                  <span>See how others see you</span>
                </button>
              </div>
              <input
                id="profile-photo"
                className="sr-only-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={event => choosePhoto(event.target.files?.[0])}
              />
              <div className="profile-photos-foot">
                <p className="tabular-nums">
                  {photo
                    ? 'New photo ready to save'
                    : profile.is_complete
                      ? 'Visible in discovery'
                      : `${profileProgress} of 7 details added`}
                </p>
                {photo ? (
                  <button
                    type="button"
                    className="btn-dark-pill"
                    style={{ width: 'auto', minHeight: 38, padding: '8px 18px' }}
                    disabled={busy}
                    onClick={() => void saveProfileChanges(false)}
                  >
                    {busy ? 'Saving…' : 'Save Photo'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-dark-pill"
                    style={{ width: 'auto', minHeight: 38, padding: '8px 18px' }}
                    onClick={() => setView(current => (current === 'edit' ? 'main' : 'edit'))}
                  >
                    {view === 'edit' ? 'Close Editor' : 'Edit Profile'}
                  </button>
                )}
              </div>
            </section>

            <h2 className="profile-section-heading">My Prompts</h2>
            <section className="prompts-grid" aria-label="My Prompts">
              <button
                type="button"
                className="prompt-square-card"
                onClick={() => setView('edit')}
              >
                <div>
                  <small>About me</small>
                  <p>{bio.trim() || 'Write a short bio so people know what you enjoy.'}</p>
                </div>
                <span className="prompt-pencil-btn" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                </span>
              </button>

              <button
                type="button"
                className="prompt-square-card"
                onClick={() => setView('edit')}
              >
                <div>
                  <small>Looking for &amp; City</small>
                  <p>
                    {interestedIn
                      ? `${formatInterestedIn(interestedIn)} · ${city.trim() || 'Add city'}`
                      : 'Choose who you want to meet'}
                  </p>
                </div>
                <span className="prompt-pencil-btn" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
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

            <h2 className="profile-section-heading">My Basics</h2>
            <div className="settings-menu-card" style={{ marginBottom: 16 }}>
              <button
                type="button"
                className="settings-menu-row"
                style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
                onClick={() => setView('edit')}
              >
                <div>
                  <strong>Gender &amp; Age</strong>
                  <span className="tabular-nums">
                    {gender || 'Add gender'}
                    {previewAge ? ` · ${previewAge}` : ''}
                  </span>
                </div>
                <span className="settings-chevron" aria-hidden="true">›</span>
              </button>
              <Link href="/dashboard" className="settings-menu-row">
                <div>
                  <strong>More Profile Controls</strong>
                  <span>Activity stats, push alerts &amp; discovery preferences</span>
                </div>
                <span className="settings-chevron" aria-hidden="true">›</span>
              </Link>
            </div>

            {view === 'edit' && (
              <section className="profile-form-card" aria-label="Edit profile details">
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
            )}
          </>
        )}
      </main>
    </div>
  );
}
