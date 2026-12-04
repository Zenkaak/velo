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
      <main className="page-main">
        <div className="page-header">
          <div>
            <span className="eyebrow-line">Profile card</span>
            <h1>
              Your <em>profile.</em>
            </h1>
            <p className="page-lead">
              Preview how your card appears in discovery. You must be 18 or older to use VELO.
            </p>
          </div>
          {profile?.is_complete && (
            <Link className="btn-primary" href="/discover">
              Open discovery ↗
            </Link>
          )}
        </div>

        {loading ? (
          <p className="status-text">Loading your profile…</p>
        ) : !profile ? (
          <p className="banner-error" role="alert">
            {message || 'Could not load your profile.'}
          </p>
        ) : (
          <div className="profile-layout">
            <aside className="profile-sidebar">
              <div className="deck-card">
                <div className="deck-photo">
                  {preview && !previewError ? (
                    <Image
                      src={preview}
                      alt="Live preview of your discovery card"
                      fill
                      sizes="340px"
                      unoptimized
                      style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                      onError={() => setPreviewError(true)}
                    />
                  ) : (
                    <span className="member-monogram">
                      {(name.trim().slice(0, 1) || 'V').toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="deck-body">
                  <div className="deck-body-top">
                    <div>
                      <h2 className="tabular-nums">
                        {name.trim() || 'Your name'}
                        {previewAge ? `, ${previewAge}` : ''}
                      </h2>
                      <div className="member-meta-line">
                        <span>{city.trim() || 'Your city'}</span>
                        <span aria-hidden="true"> · </span>
                        <span>Card preview</span>
                      </div>
                    </div>
                  </div>
                  <p className="member-bio" style={{ marginBottom: 0 }}>
                    {bio.trim() || 'Your bio will appear here as others browse your profile.'}
                  </p>
                  <div className="profile-photo-control">
                    <div className="field-group">
                      <label htmlFor="profile-photo">Profile photograph</label>
                      <input
                        id="profile-photo"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={event => choosePhoto(event.target.files?.[0])}
                      />
                    </div>
                    <p style={{ marginTop: 6, marginBottom: 0, fontSize: 12, color: 'var(--ink-muted)' }}>
                      JPG, PNG or WebP · up to 5 MB
                    </p>
                  </div>
                </div>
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
                          ? 'Your profile is live in discovery'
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
                  <label htmlFor="profile-birth">Date of birth</label>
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
                  <label htmlFor="profile-interested">Who would you like to meet?</label>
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
                  <label htmlFor="profile-bio">A little about you</label>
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
                    {busy ? 'Saving your profile…' : 'Save profile ↗'}
                  </button>
                  <Link className="text-anchor" href="/dashboard">
                    Back to overview
                  </Link>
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
      </main>

      <footer className="member-footer">
        <Link className="brand" href="/">
          VELO<span>.</span>
        </Link>
        <span>Meet people worth knowing.</span>
        <span>© {new Date().getFullYear()} VELO</span>
      </footer>
    </div>
  );
}
