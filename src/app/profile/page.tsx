'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';

type Profile = { id: string; display_name: string | null; city: string | null; bio: string | null };

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [name, setName] = useState(''); const [city, setCity] = useState(''); const [bio, setBio] = useState('');
  const [message, setMessage] = useState('Loading your profile…'); const [busy, setBusy] = useState(false);

  useEffect(() => { let active = true; (async () => {
    try { const supabase = createClient(); const { data: { user }, error: authError } = await supabase.auth.getUser(); if (authError) throw authError; if (!user) { if (active) setMessage('Please sign in before editing your profile.'); return; }
      const { data, error } = await supabase.from('profiles').select('id, display_name, city, bio').eq('id', user.id).maybeSingle(); if (error) throw error;
      if (active) { const p = (data as Profile | null) ?? { id: user.id, display_name: '', city: '', bio: '' }; setProfile(p); setName(p.display_name ?? ''); setCity(p.city ?? ''); setBio(p.bio ?? ''); setMessage(''); }
    } catch (e) { if (active) setMessage(e instanceof Error ? e.message : 'Could not load profile.'); }
  })(); return () => { active = false; }; }, []);

  async function save(e: React.FormEvent<HTMLFormElement>) { e.preventDefault(); if (!profile) return; setBusy(true); setMessage(''); try { const supabase = createClient(); const { error } = await supabase.from('profiles').upsert({ id: profile.id, display_name: name, city, bio, updated_at: new Date().toISOString() }); if (error) throw error; setMessage('Profile saved.'); } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not save profile.'); } finally { setBusy(false); } }

  return <main className="auth-shell"><Link className="brand auth-brand" href="/">VELO<span>.</span></Link><section className="auth-card profile-card"><div className="eyebrow">MAKE AN INTRODUCTION</div><h1>Your profile.</h1><p className="auth-sub">A few thoughtful details help people get to know you.</p>{profile ? <form onSubmit={save}><label>Display name<input required value={name} onChange={e => setName(e.target.value)} /></label><label>City<input value={city} onChange={e => setCity(e.target.value)} placeholder="e.g. Nairobi" /></label><label>A little about you<textarea rows={4} maxLength={500} value={bio} onChange={e => setBio(e.target.value)} placeholder="What makes you, you?" /></label><button className="button button-primary auth-submit" disabled={busy}>{busy ? 'Saving…' : 'Save profile ↗'}</button></form> : <p className="form-message" role="status">{message}</p>}{message && profile && <p className="form-message" role="status">{message}</p>}</section></main>;
}
