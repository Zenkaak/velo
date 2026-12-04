'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'signin' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMessage('');
    try {
      const supabase = createClient();
      const result = mode === 'signup'
        ? await supabase.auth.signUp({ email, password })
        : await supabase.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (!result.data.session) {
        setMessage('Account created, but Supabase is still requiring email confirmation. Turn off Confirm email in Supabase Authentication settings to enable instant access.');
        return;
      }
      router.replace('/dashboard');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Something went wrong.'); }
    finally { setBusy(false); }
  }

  return <main className="auth-shell auth-page">
    <Link className="brand auth-brand auth-brand-top" href="/">VELO<span>.</span></Link>
    <div className="auth-layout">
      <aside className="auth-editorial">
        <div className="auth-editorial-image"><Image src="https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=1200&q=90" alt="Editorial portrait" width={1200} height={1600} priority sizes="(max-width: 760px) 100vw, 50vw" /></div>
        <div className="auth-editorial-shade"/>
        <div className="auth-editorial-copy"><span className="eyebrow">A MORE THOUGHTFUL WAY TO MEET</span><h2>Let the right<br/><em>things find you.</em></h2><p>Good chemistry starts with being yourself. The rest begins with a conversation.</p><div className="auth-editorial-foot"><span>01 / 03</span><i/><span>MEET WITH INTENTION</span></div></div>
      </aside>
      <section className="auth-card"><div className="eyebrow">YOUR STORY STARTS HERE</div><h1>{mode === 'signup' ? 'Meet with intention.' : 'Welcome back.'}</h1><p className="auth-sub">{mode === 'signup' ? 'Create your account and make space for something real.' : 'Sign in to pick up where your story left off.'}</p><div className="auth-switch"><button className={mode === 'signup' ? 'selected' : ''} onClick={() => setMode('signup')}>Create account</button><button className={mode === 'signin' ? 'selected' : ''} onClick={() => setMode('signin')}>Sign in</button></div><form onSubmit={submit}><label>Email address<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></label><label>Password<input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={6} required value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 6 characters" /></label><button className="button button-primary auth-submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create my account ↗' : 'Sign in ↗'}</button></form>{message && <p className="form-message" role="status">{message}</p>}<p className="auth-foot">By continuing, you agree to treat every connection with respect.</p></section>
    </div>
    <footer className="auth-page-foot"><span>© {new Date().getFullYear()} VELO</span><span>Private by design. Intentional by nature.</span></footer>
  </main>;
}
