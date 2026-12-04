'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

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
  const [message, setMessage] = useState('Loading your profile…');
  const [busy, setBusy] = useState(false);
  const maxBirthDate = useMemo(() => eighteenYearsAgo(), []);
  const previewObjectUrl = useRef<string | null>(null);

  useEffect(() => () => {
    if (previewObjectUrl.current) URL.revokeObjectURL(previewObjectUrl.current);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const supabase = createClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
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
          id: user.id, display_name: '', birth_date: '', gender: '',
          interested_in: [], city: '', bio: '', avatar_url: '', is_complete: false,
        };
        setProfile(current);
        setName(current.display_name ?? '');
        setBirthDate(current.birth_date ?? '');
        setGender(current.gender ?? '');
        setInterestedIn(current.interested_in?.[0] ?? '');
        setCity(current.city ?? '');
        setBio(current.bio ?? '');
        setPreview(current.avatar_url ?? '');
        setMessage('');
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : 'Could not load your profile.');
      }
    })();
    return () => { active = false; };
  }, [router]);

  function choosePhoto(file?: File) {
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      setMessage('Choose a JPG, PNG or WebP image.');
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

      const complete = Boolean(name.trim() && birthDate && gender && interestedIn && city.trim() && bio.trim() && avatarUrl);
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
      setProfile({ ...profile, display_name: name.trim(), birth_date: birthDate, gender, interested_in: [interestedIn], city: city.trim(), bio: bio.trim(), avatar_url: avatarUrl || null, is_complete: complete });
      setPhoto(null);
      if (previewObjectUrl.current) {
        URL.revokeObjectURL(previewObjectUrl.current);
        previewObjectUrl.current = null;
      }
      setPreview(avatarUrl || '');
      setMessage(complete ? 'Your profile is complete. You’re ready for the next step.' : 'Your profile has been saved. Add the remaining details and a photo to complete it.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save your profile. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const profileProgress = [name.trim(), birthDate, gender, interestedIn, city.trim(), bio.trim(), preview].filter(Boolean).length;
  const progressPercent = Math.round((profileProgress / 7) * 100);

  return (
    <main className="auth-shell">
      <Link className="brand auth-brand" href="/">VELO<span>.</span></Link>
      <section className="auth-card profile-card">
        <div className="eyebrow">MAKE AN INTRODUCTION</div>
        <h1>Your profile.</h1>
        <p className="auth-sub">A few thoughtful details help people get to know you. You must be 18 or older to use VELO.</p>
        {profile && (
          <div className="profile-progress" aria-label={`Profile ${progressPercent}% complete`}>
            <div className="profile-progress-top"><span>YOUR INTRODUCTION</span><strong>{progressPercent}%</strong></div>
            <div className="profile-progress-track"><span style={{ width: `${progressPercent}%` }} /></div>
            <p>{progressPercent === 100 ? 'Everything is in place. You’re ready to meet.' : 'Complete each detail to make your profile discoverable.'}</p>
          </div>
        )}
        {profile ? (
          <form onSubmit={save}>
            <div className="profile-photo-field">
              <div className="profile-photo-preview">
                {preview ? <Image src={preview} alt="Your profile preview" fill sizes="66px" unoptimized /> : <span>V.</span>}
              </div>
              <div className="profile-photo-copy">
                <label htmlFor="profile-photo">Profile photo</label>
                <input id="profile-photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={event => choosePhoto(event.target.files?.[0])} />
                <small>JPG, PNG or WebP · up to 5 MB</small>
              </div>
            </div>
            <label>Display name<input required maxLength={60} value={name} onChange={event => setName(event.target.value)} placeholder="How should people call you?" /></label>
            <label>Date of birth<input required type="date" min="1900-01-01" max={maxBirthDate} value={birthDate} onChange={event => setBirthDate(event.target.value)} /></label>
            <label>Gender<select required value={gender} onChange={event => setGender(event.target.value)}><option value="">Select your gender</option><option value="woman">Woman</option><option value="man">Man</option><option value="non-binary">Non-binary</option><option value="prefer-not-to-say">Prefer not to say</option></select></label>
            <label>Who would you like to meet?<select required value={interestedIn} onChange={event => setInterestedIn(event.target.value)}><option value="">Choose who you’re interested in</option><option value="men">Men</option><option value="women">Women</option><option value="non-binary">Non-binary people</option><option value="everyone">Everyone</option></select></label>
            <label>City<input required maxLength={80} value={city} onChange={event => setCity(event.target.value)} placeholder="e.g. Nairobi" /></label>
            <label>A little about you<textarea required rows={4} maxLength={500} value={bio} onChange={event => setBio(event.target.value)} placeholder="What makes you, you?" /></label>
            <button className="button button-primary auth-submit" disabled={busy}>{busy ? 'Saving your profile…' : 'Save profile ↗'}</button>
          </form>
        ) : (
          <p className="form-message" role="status">{message}</p>
        )}
        {message && profile && <p className="form-message" role="status">{message}</p>}
        {profile && profile.is_complete && <div className="profile-next-actions"><Link className="button button-primary dashboard-action" href="/discover">Explore compatible people ↗</Link><Link className="dashboard-text-link" href="/dashboard">Back to your dashboard <span>→</span></Link></div>}
      </section>
    </main>
  );
}
