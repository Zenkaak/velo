'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import authCouple from '@/assets/images/auth_editorial_couple_1796375634920.jpg';
import { VeloInlineSpinner } from '@/components/VeloLoader';
import { VeloLogo } from '@/components/VeloLogo';
import { COUNTRY_OPTIONS } from '@/lib/country-currency';

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'signin' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [countryCode, setCountryCode] = useState('KE');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'signin') {
      setMode('signin');
    } else if (params.get('mode') === 'signup') {
      setMode('signup');
    }
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const supabase = createClient();
      const result =
        mode === 'signup'
          ? await supabase.auth.signUp({ email, password, options: { data: { country_code: countryCode } } })
          : await supabase.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (mode === 'signup' && result.data.user && result.data.session) {
        const { error: profileError } = await supabase.from('profiles').upsert({ id: result.data.user.id, country_code: countryCode }, { onConflict: 'id' });
        if (profileError) throw profileError;
      }
      if (!result.data.session) {
        setMessage(
          'Account created. Confirm your email to finish signing in.'
        );
        return;
      }
      router.replace('/dashboard');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-topbar">
        <Link className="brand" href="/" aria-label="VELO Home">
          <VeloLogo size="md" />
        </Link>
        <Link className="text-anchor" href="/">
          Back to home
        </Link>
      </div>

      <div className="auth-layout">
        <aside className="auth-editorial">
          <Image
            src={authCouple}
            alt="Two people sharing quiet conversation across a candlelit bistro table"
            priority
            sizes="(max-width: 960px) 100vw, 52vw"
          />
          <div className="auth-editorial-shade" />
          <div className="auth-editorial-copy">
            <span className="eyebrow-line">A thoughtful way to meet</span>
            <h2>
              Let the right <em>things find you.</em>
            </h2>
            <p>
              Good chemistry starts with being yourself. The rest begins with an unhurried
              conversation.
            </p>
          </div>
        </aside>

        <section className="auth-panel">
          <span className="eyebrow-line">Member access</span>
          <h1>{mode === 'signup' ? 'Meet with intention.' : 'Welcome back.'}</h1>
          <p className="auth-sub">
            {mode === 'signup'
              ? 'Create your account and make space for something real.'
              : 'Sign in to pick up where your conversations left off.'}
          </p>

          <div className="segmented-switch" role="tablist" aria-label="Account mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              className={mode === 'signup' ? 'selected' : ''}
              onClick={() => {
                setMode('signup');
                setMessage('');
              }}
            >
              Create account
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              className={mode === 'signin' ? 'selected' : ''}
              onClick={() => {
                setMode('signin');
                setMessage('');
              }}
            >
              Sign in
            </button>
          </div>

          <form className="auth-form" onSubmit={submit}>
            {mode === 'signup' && (
              <div className="field-group">
                <label htmlFor="auth-country">Country of residence</label>
                <select id="auth-country" value={countryCode} onChange={e => setCountryCode(e.target.value)} required>
                  {COUNTRY_OPTIONS.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                </select>
                <small>Your membership prices will be shown in your local currency.</small>
              </div>
            )}
            <div className="field-group">
              <label htmlFor="auth-email">Email address</label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>

            <div className="field-group">
              <label htmlFor="auth-password">Password</label>
              <div className="field-input-wrap">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  minLength={6}
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                />
                <button
                  type="button"
                  className="field-toggle"
                  onClick={() => setShowPassword(prev => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button className="btn-primary auth-submit" disabled={busy}>
              {busy ? (
                <VeloInlineSpinner label={mode === 'signup' ? 'Creating account…' : 'Signing in…'} />
              ) : mode === 'signup' ? (
                'Create my account ↗'
              ) : (
                'Sign in ↗'
              )}
            </button>
          </form>

          {message && (
            <p className="banner-notice" role="status" style={{ marginTop: 18, marginBottom: 0 }}>
              {message}
            </p>
          )}

          <p className="auth-foot">
            By continuing, you confirm you are 18 or older and agree to our{' '}
            <Link href="/terms" style={{ textDecoration: 'underline', fontWeight: 600 }}>
              Terms &amp; Conditions
            </Link>{' '}
            and{' '}
            <Link href="/privacy" style={{ textDecoration: 'underline', fontWeight: 600 }}>
              Privacy Policy
            </Link>
            .
          </p>
        </section>
      </div>

      <footer className="auth-page-foot">
        <span>© {new Date().getFullYear()} VELO</span>
        <span style={{ display: 'inline-flex', gap: 14, flexWrap: 'wrap' }}>
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/terms">Terms &amp; Conditions</Link>
        </span>
      </footer>
    </main>
  );
}
