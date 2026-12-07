'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { createClient } from '@/lib/supabase/client';
import { optimizePhotoFile } from '@/lib/image-optimize';
import { safeRandomId } from '@/lib/velo-local';
import { VeloInlineSpinner } from '@/components/VeloLoader';

const VideoVerificationModal = dynamic(() => import('@/components/VideoVerificationModal'), { ssr: false });

type Props = {
  userId: string;
  initialCity?: string | null;
  initialInterestedIn?: string[];
  onCompleted: (updated: {
    gender: string;
    interested_in: string[];
    city: string;
    avatar_url: string;
    is_verified?: boolean;
  }) => void;
  onDismiss: () => void;
};

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_SIZE = 5 * 1024 * 1024;

function eighteenYearsAgo() {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 18);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function computeAge(birthDate: string): number | null {
  if (!birthDate) return null;
  const dob = new Date(birthDate);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age -= 1;
  return age >= 0 && age <= 120 ? age : null;
}

function isAtLeast18(birthDate: string): boolean {
  const age = computeAge(birthDate);
  return age !== null && age >= 18 && age <= 120;
}

export default function OnboardingWizard({
  userId,
  initialCity,
  initialInterestedIn,
  onCompleted,
  onDismiss,
}: Props) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [gender, setGender] = useState('');
  const [interestedIn, setInterestedIn] = useState(initialInterestedIn?.[0] || 'everyone');
  const [city, setCity] = useState(initialCity || '');
  const [bio, setBio] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [savedProfileData, setSavedProfileData] = useState<{
    gender: string;
    interested_in: string[];
    city: string;
    avatar_url: string;
  } | null>(null);
  const [verifiedDone, setVerifiedDone] = useState(false);

  const maxBirthDate = eighteenYearsAgo();
  const enteredAge = computeAge(birthDate);

  function handleStep1Next(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (displayName.trim().length < 2) {
      setError('Enter your first name (at least 2 characters).');
      return;
    }
    if (!isAtLeast18(birthDate)) {
      setError('You must be at least 18 years old to join VELO.');
      return;
    }
    if (!gender) {
      setError('Select your gender.');
      return;
    }
    if (!city.trim()) {
      setError('Enter your city so we can match you nearby.');
      return;
    }
    setStep(2);
  }

  function handleSelectPhoto(file?: File) {
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      setError('Choose a JPG, PNG, or WebP photo.');
      return;
    }
    if (file.size > MAX_PHOTO_SIZE) {
      setError('Photo must be 5 MB or smaller.');
      return;
    }
    setError('');
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setPhotoPreview(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveStep2(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!photoFile) {
      setError('Add at least one clear profile photo to start matching.');
      return;
    }
    if (bio.trim().length < 10) {
      setError('Write a short bio (at least 10 characters) so matches have an opener.');
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const prepared = await optimizePhotoFile(photoFile, { maxDimension: 1280, quality: 0.82 });
      const ext = prepared.type === 'image/png' ? 'png' : prepared.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `${userId}/${safeRandomId()}.${ext}`;
      const { data: uploaded, error: uploadError } = await supabase.storage
        .from('profile-photos')
        .upload(path, prepared, { cacheControl: '3600', contentType: prepared.type, upsert: false });
      if (uploadError) throw uploadError;
      const { data: publicData } = supabase.storage.from('profile-photos').getPublicUrl(uploaded.path);
      const avatarUrl = publicData.publicUrl;

      const { error: updateError } = await supabase
        .from('profiles')
        .upsert(
          {
            id: userId,
            display_name: displayName.trim().slice(0, 60),
            birth_date: birthDate,
            gender,
            interested_in: [interestedIn || 'everyone'],
            city: city.trim().slice(0, 80),
            bio: bio.trim().slice(0, 500),
            avatar_url: avatarUrl,
            is_complete: true,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
      if (updateError) throw updateError;

      setSavedProfileData({
        gender,
        interested_in: [interestedIn || 'everyone'],
        city: city.trim().slice(0, 80),
        avatar_url: avatarUrl,
      });
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your profile. Please retry.');
    } finally {
      setSaving(false);
    }
  }

  function finishOnboarding(isVerified = verifiedDone) {
    if (!savedProfileData) {
      onDismiss();
      return;
    }
    onCompleted({
      ...savedProfileData,
      is_verified: isVerified,
    });
  }

  return (
    <div className="velo-onboard-backdrop" role="dialog" aria-modal="true" aria-labelledby="velo-onboard-title">
      <div className="velo-onboard-card">
        <div className="velo-onboard-head">
          <div className="velo-onboard-steps" aria-label={`Step ${step} of 3`}>
            <span className={step >= 1 ? 'active' : ''} />
            <span className={step >= 2 ? 'active' : ''} />
            <span className={step >= 3 ? 'active' : ''} />
          </div>
          {step < 3 && (
            <button type="button" className="velo-onboard-skip" onClick={onDismiss}>
              Browse first
            </button>
          )}
        </div>

        {error && (
          <p className="banner-error" role="alert" style={{ marginBottom: 12 }}>
            {error}
          </p>
        )}

        {step === 1 && (
          <form onSubmit={handleStep1Next} className="velo-onboard-form">
            <p className="eyebrow-line">Step 1 of 3 · Essentials</p>
            <h2 id="velo-onboard-title">Set up your introduction</h2>
            <p className="velo-onboard-sub">
              Complete these quick details so people nearby can discover you and match back.
            </p>

            <div className="velo-field">
              <label className="velo-field-label" htmlFor="onboard-first-name">
                <span>First name</span>
              </label>
              <input
                id="onboard-first-name"
                className="velo-field-input"
                type="text"
                autoComplete="given-name"
                value={displayName}
                onChange={e => setDisplayName(e.target.value)}
                placeholder="e.g. Amara"
                maxLength={60}
                required
              />
            </div>

            <div className="velo-onboard-row">
              <div className="velo-field">
                <label className="velo-field-label" htmlFor="onboard-dob">
                  <span>Date of birth</span>
                  <span className="velo-field-hint tabular-nums">
                    {enteredAge !== null ? (enteredAge >= 18 ? `${enteredAge} yrs` : 'Under 18') : '18+'}
                  </span>
                </label>
                <input
                  id="onboard-dob"
                  className="velo-field-input"
                  type="date"
                  min="1905-01-01"
                  max={maxBirthDate}
                  value={birthDate}
                  onChange={e => setBirthDate(e.target.value)}
                  required
                />
              </div>

              <div className="velo-field">
                <label className="velo-field-label" htmlFor="onboard-city">
                  <span>City</span>
                </label>
                <input
                  id="onboard-city"
                  className="velo-field-input"
                  type="text"
                  autoComplete="address-level2"
                  value={city}
                  onChange={e => setCity(e.target.value)}
                  placeholder="e.g. Nairobi"
                  maxLength={80}
                  required
                />
              </div>
            </div>

            <div className="velo-onboard-row is-compact-pair">
              <div className="velo-field">
                <label className="velo-field-label" htmlFor="onboard-gender">
                  <span>I am a</span>
                </label>
                <div className="velo-select-wrap">
                  <select
                    id="onboard-gender"
                    className={`velo-field-input${!gender ? ' is-placeholder' : ''}`}
                    value={gender}
                    onChange={e => setGender(e.target.value)}
                    required
                  >
                    <option value="">Select…</option>
                    <option value="woman">Woman</option>
                    <option value="man">Man</option>
                    <option value="non-binary">Non-binary</option>
                  </select>
                  <svg className="velo-select-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </div>
              </div>

              <div className="velo-field">
                <label className="velo-field-label" htmlFor="onboard-interested">
                  <span>Interested in</span>
                </label>
                <div className="velo-select-wrap">
                  <select
                    id="onboard-interested"
                    className="velo-field-input"
                    value={interestedIn}
                    onChange={e => setInterestedIn(e.target.value)}
                  >
                    <option value="everyone">Everyone</option>
                    <option value="women">Women</option>
                    <option value="men">Men</option>
                    <option value="non-binary">Non-binary people</option>
                  </select>
                  <svg className="velo-select-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </div>
              </div>
            </div>

            <button type="submit" className="btn-primary velo-onboard-cta">
              Continue to Photo &amp; Bio →
            </button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleSaveStep2} className="velo-onboard-form">
            <p className="eyebrow-line">Step 2 of 3 · Photo &amp; Bio</p>
            <h2 id="velo-onboard-title">Put your best face forward</h2>
            <p className="velo-onboard-sub">
              Profiles with a clear portrait and real bio get 3× more mutual matches.
            </p>

            <label className="velo-onboard-photo-drop">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={e => handleSelectPhoto(e.target.files?.[0])}
                style={{ display: 'none' }}
              />
              {photoPreview ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={photoPreview} alt="Selected portrait preview" className="velo-onboard-photo-preview" />
              ) : (
                <div className="velo-onboard-photo-empty">
                  <strong>Tap to upload your main photo</strong>
                  <span>JPG, PNG, or WebP · max 5 MB</span>
                </div>
              )}
            </label>

            <div className="velo-field">
              <label className="velo-field-label" htmlFor="onboard-bio">
                <span>Short bio</span>
                <span className="velo-field-hint tabular-nums">{bio.length} / 500</span>
              </label>
              <textarea
                id="onboard-bio"
                className="velo-field-input velo-field-textarea"
                rows={3}
                value={bio}
                onChange={e => setBio(e.target.value)}
                placeholder="What are you into, or what does a great first date look like?"
                maxLength={500}
                required
              />
            </div>

            <div className="velo-onboard-actions">
              <button type="button" className="btn-secondary" onClick={() => setStep(1)} disabled={saving}>
                ← Back
              </button>
              <button type="submit" className="btn-primary velo-onboard-cta" disabled={saving} style={{ flex: 1 }}>
                {saving ? <VeloInlineSpinner label="Saving profile…" /> : 'Save & Continue →'}
              </button>
            </div>
          </form>
        )}

        {step === 3 && (
          <div className="velo-onboard-form">
            <p className="eyebrow-line">Step 3 of 3 · Trust Badge</p>
            <h2 id="velo-onboard-title">
              {verifiedDone ? 'You’re verified & ready!' : 'Verify with a quick 3D check'}
            </h2>
            <p className="velo-onboard-sub">
              {verifiedDone
                ? 'Your blue verified tick is active. You can now swipe, match, and message freely.'
                : 'Earn your blue verified tick in 10 seconds with a live camera check—no raw video is ever stored.'}
            </p>

            {!verifiedDone && (
              <button
                type="button"
                className="btn-primary"
                style={{ width: '100%' }}
                onClick={() => setVerifyOpen(true)}
              >
                Start Live Video Verification
              </button>
            )}

            <button
              type="button"
              className={verifiedDone ? 'btn-primary' : 'btn-secondary'}
              style={{ width: '100%' }}
              onClick={() => finishOnboarding(verifiedDone)}
            >
              {verifiedDone ? 'Start Discovering →' : 'Skip for now & Start Discovering'}
            </button>
          </div>
        )}
      </div>

      {verifyOpen && (
        <VideoVerificationModal
          open={verifyOpen}
          alreadyVerified={verifiedDone}
          onClose={() => setVerifyOpen(false)}
          onVerified={() => {
            setVerifiedDone(true);
            setVerifyOpen(false);
          }}
        />
      )}
    </div>
  );
}
