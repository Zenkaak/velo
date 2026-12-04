'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';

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

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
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
        setProfile(current);
        setName(current.display_name ?? '');
        setBirthDate(current.birth_date ?? '');
        setGender(current.gender ?? '');
        setInterestedIn(current.interested_in?.[0] ?? '');
        setCity(current.city ?? '');
        setBio(current.bio ?? '');
        setPreview(current.avatar_url ?? '');
        setPreviewError(false);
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
    setMessage('');
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    if (!birthDate || birthDate > maxBirthDate) {
      setMessage('VELO is for adults aged 18 and over. Please enter a valid date of birth.');
      return;
    }
    if (!gender || !interestedIn) {
      setMessage('Please complete the required profile preferences.');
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
          ? 'Your profile is complete. You’re ready to explore discovery.'
          : 'Your profile has been saved. Add the remaining details and a photo to complete it.'
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save your profile. Please try again.');
    } finally {
      setBusy(false);
    }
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
      <MemberNav />
      <main className="page-main page-main-narrow">
        <div className="page-header">
          <div>
            <h1>Profile</h1>
          </div>
          <div className="discover-controls-row">
            <div className="view-mode-switch" role="tablist" aria-label="Profile mode">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'edit'}
                className={tab === 'edit' ? 'selected' : ''}
                onClick={() => setTab('edit')}
              >
                Edit
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'preview'}
                className={tab === 'preview' ? 'selected' : ''}
                onClick={() => setTab('preview')}
              >
                Preview
              </button>
            </div>
            {profile?.is_complete && (
              <Link className="btn-primary" href="/discover">
                Swipe ↗
              </Link>
            )}
          </div>
        </div>

        {loading ? (
          <p className="status-text">Loading profile…</p>
        ) : !profile ? (
          <p className="banner-error" role="alert">
            {message || 'Could not load your profile.'}
          </p>
        ) : (
          <>
            <div className="profile-top-card">
              <div className="profile-identity">
                <div className="profile-avatar-ring">
                  {preview && !previewError ? (
                    <Image
                      src={preview}
                      alt={name.trim() || 'Your avatar'}
                      fill
                      sizes="60px"
                      unoptimized
                      style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                      onError={() => setPreviewError(true)}
                    />
                  ) : (
                    <span>{(name.trim().slice(0, 1) || 'V').toUpperCase()}</span>
                  )}
                </div>
                <div>
                  <h2 className="tabular-nums">
                    {name.trim() || 'Your name'}
                    {previewAge ? `, ${previewAge}` : ''}
                  </h2>
                  <p className="tabular-nums">
                    {city.trim() || 'Add city'} · {progressPercent}% complete
                  </p>
                </div>
              </div>
              <Link className="text-anchor" href="/dashboard">
                Overview &amp; Settings ›
              </Link>
            </div>

            {tab === 'preview' ? (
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
                    <div className="swipe-active-meta">
                      <span className="swipe-active-dot" aria-hidden="true" />
                      <span>Active · {city.trim() || 'Your city'}</span>
                    </div>
                    <div className="swipe-name-row">
                      <div className="swipe-name-title">
                        <h2 className="tabular-nums">
                          {name.trim() || 'Your name'}
                          {previewAge ? ` ${previewAge}` : ''}
                        </h2>
                      </div>
                    </div>
                    <p className="swipe-bio-preview">
                      {bio.trim() || 'Your bio appears here when people discover you.'}
                    </p>
                  </div>
                </article>
              </div>
            ) : (
              <div className="profile-layout">
                <aside className="profile-sidebar">
                  <div className="profile-photo-card">
                    <h3>My Photo</h3>
                    <div className="profile-photo-slots">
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
                        <span>JPG, PNG or WebP · 5 MB</span>
                      </label>
                    </div>
                    <input
                      id="profile-photo"
                      className="sr-only-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={event => choosePhoto(event.target.files?.[0])}
                    />
                  </div>
                </aside>

                <section className="profile-form-card">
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
                        onClick={() => setTab('preview')}
                      >
                        Preview card
                      </button>
                    </div>
                  </form>

                  {message && (
                    <p className="banner-notice" role="status" style={{ marginTop: 16, marginBottom: 0 }}>
                      {message}
                    </p>
                  )}
                </section>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
