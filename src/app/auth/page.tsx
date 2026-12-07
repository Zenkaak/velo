'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { VeloInlineSpinner } from '@/components/VeloLoader';
import { VeloLogo, VeloMark } from '@/components/VeloLogo';
import PWAInstallButton from '@/components/PWAInstallButton';
import { isRunningStandalonePWA, useIsStandalonePWA } from '@/lib/pwa-install';
import {
  ensureServiceWorkerReady,
  getVapidPublicKey,
  persistPushSubscription,
  subscriptionMatchesVapidKey,
  urlBase64ToUint8Array,
} from '@/lib/push-client';
import { COUNTRY_OPTIONS } from '@/lib/country-currency';

function ShieldCheckIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function LockChatIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      <path d="M9.5 11.5 11.2 13l3.3-3.5" />
    </svg>
  );
}

function GlobeWalletIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3.6 9h16.8" />
      <path d="M3.6 15h16.8" />
      <path d="M11.5 3a17 17 0 0 0 0 18" />
      <path d="M12.5 3a17 17 0 0 1 0 18" />
    </svg>
  );
}

function getSafeNextPath(search: string): string | null {
  const rawNext = new URLSearchParams(search).get('next');
  if (!rawNext) return null;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return null;
  }
  return trimmed;
}

export default function AuthPage() {
  const router = useRouter();
  const { isStandalone } = useIsStandalonePWA();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [countryCode, setCountryCode] = useState('KE');
  const [phone, setPhone] = useState('');
  const [signupCode, setSignupCode] = useState('');
  const [signupStep, setSignupStep] = useState<'details' | 'verify'>('details');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [messageTone, setMessageTone] = useState<'error' | 'info'>('info');
  const [busy, setBusy] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramMode = params.get('mode');
    if (paramMode === 'signin') {
      setMode('signin');
    } else if (paramMode === 'signup') {
      setMode('signup');
    } else if (!isRunningStandalonePWA()) {
      setMode('signup');
    }

    const safeNext = getSafeNextPath(window.location.search);

    let active = true;
    (async () => {
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (active && session?.user) {
          router.replace(safeNext || '/discover');
          return;
        }
      } catch {
        // Proceed to auth form if session lookup fails
      } finally {
        if (active) setCheckingSession(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [router]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      if (mode === 'signup') {
        if (signupStep === 'details') {
          const response = await fetch('/api/auth/otp/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ purpose: 'signup', email: email.trim(), password, phone: phone.trim(), countryCode }),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || 'Could not send your verification code.');
          setSignupStep('verify');
          setMessage(result.message || 'Enter the six-digit code sent to your phone.');
          setMessageTone('info');
          return;
        }

        const verifyResponse = await fetch('/api/auth/otp/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ purpose: 'signup', email: email.trim(), code: signupCode }),
        });
        const verifyResult = await verifyResponse.json();
        if (!verifyResponse.ok) throw new Error(verifyResult.error || 'Could not verify your phone number.');

        const supabase = createClient();
        const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        if (!data.session) throw new Error('Your phone is verified. Please sign in to continue.');
        const safeNext = getSafeNextPath(window.location.search);
        router.replace(safeNext && !safeNext.startsWith('/messages/') ? safeNext : '/discover');
        return;
      }

      // Only sync an existing subscription silently during sign-in when permission
      // is already granted; new signups register push cleanly after onboarding.
      const vapidKey = getVapidPublicKey();
      let devicePushSubscription: PushSubscription | null = null;
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        'serviceWorker' in navigator &&
        'PushManager' in window &&
        vapidKey
      ) {
        try {
          const ready = await ensureServiceWorkerReady();
          devicePushSubscription = await ready.pushManager.getSubscription();
          if (devicePushSubscription && !subscriptionMatchesVapidKey(devicePushSubscription, vapidKey)) {
            await devicePushSubscription.unsubscribe().catch(() => undefined);
            devicePushSubscription = null;
          }
          if (!devicePushSubscription) {
            devicePushSubscription = await ready.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(vapidKey),
            });
          }
        } catch (pushError) {
          console.warn('[VELO push] Device subscription setup failed during auth:', pushError);
        }
      }
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      if (devicePushSubscription && data.session?.access_token) {
        try {
          await persistPushSubscription(devicePushSubscription, data.session.access_token);
        } catch (pushSaveError) {
          console.warn('[VELO push] Could not save auth device subscription:', pushSaveError);
        }
      }
      const safeNext = getSafeNextPath(window.location.search);
      router.replace(safeNext || '/discover');
    } catch (error) {
      setMessageTone('error');
      setMessage(error instanceof Error ? error.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  if (checkingSession && isStandalone) {
    return (
      <div className="pwa-splash-guard" aria-label="Opening VELO">
        <VeloMark size={56} boxed />
      </div>
    );
  }

  return (
    <main className="auth-v2-shell" data-checking={checkingSession ? 'true' : 'false'}>
      {checkingSession && (
        <div className="pwa-splash-guard auth-pwa-standalone-guard" aria-label="Opening VELO">
          <VeloMark size={56} boxed />
        </div>
      )}
      {/* Left Brand Architecture Panel (pure CSS + VELO identity, zero images) */}
      <aside className="auth-v2-brand-panel" aria-label="About VELO">
        <div className="auth-v2-grid-overlay" aria-hidden="true" />
        <div className="auth-v2-brand-glow" aria-hidden="true" />

        <div className="auth-v2-brand-top">
          {isStandalone ? (
            <span className="auth-v2-brand-static" aria-label="VELO">
              <VeloLogo size="md" tone="light" />
            </span>
          ) : (
            <Link className="auth-v2-brand-link" href="/" aria-label="VELO Home">
              <VeloLogo size="md" tone="light" />
            </Link>
          )}
          <span className="auth-v2-region-tag">18+ · Verified</span>
        </div>

        <div className="auth-v2-brand-center">
          <div className="auth-v2-emblem-frame is-mono" aria-hidden="true">
            <VeloMark size={52} variant="light" boxed={false} />
          </div>
          <p className="auth-v2-kicker">Intentional dating</p>
          <h2 className="auth-v2-headline">
            Meet people worth <em>knowing.</em>
          </h2>
          <p className="auth-v2-lead">
            A private dating community built around live camera verification, mutual interest, and
            calm, genuine conversations.
          </p>
        </div>

        <div className="auth-v2-pillars">
          <div className="auth-v2-pillar">
            <span className="auth-v2-pillar-icon">
              <ShieldCheckIcon />
            </span>
            <div>
              <strong>Live 3D video verification</strong>
              <p>Quick real-time liveness checks earn the verified tick—never saved.</p>
            </div>
          </div>
          <div className="auth-v2-pillar">
            <span className="auth-v2-pillar-icon">
              <LockChatIcon />
            </span>
            <div>
              <strong>Mutual-only messaging</strong>
              <p>Conversations open only after both members express interest.</p>
            </div>
          </div>
          <div className="auth-v2-pillar">
            <span className="auth-v2-pillar-icon">
              <GlobeWalletIcon />
            </span>
            <div>
              <strong>Global currencies &amp; controls</strong>
              <p>Transparent local pricing across 140+ countries with cards, Apple/Google Pay, and M-Pesa.</p>
            </div>
          </div>
        </div>

        <div className="auth-v2-brand-foot">
          <span>© 2026 VELO</span>
          <span>Encrypted session · Block &amp; report protected</span>
        </div>
      </aside>

      {/* Right Clean Auth Form Surface */}
      <section className="auth-v2-form-stage">
        <header className="auth-v2-stage-top">
          <div className="auth-v2-mobile-spacer" aria-hidden="true" />
          {!isStandalone && (
            <Link className="auth-v2-back-link" href="/">
              ← Back to home
            </Link>
          )}
        </header>

        <div className="auth-v2-form-wrap">
          {/* Mobile-only quiet monochrome wordmark so the CTA owns full color focus */}
          <div className="auth-v2-mobile-brand">
            <span className="auth-v2-mobile-crest" aria-hidden="true">
              <VeloMark size={26} variant="mono" boxed={false} />
            </span>
            <div className="auth-v2-mobile-wordmark">
              VELO<span>.</span>
            </div>
            <p className="auth-v2-mobile-tagline">Meet people worth knowing.</p>
          </div>

          <div className="auth-v2-form-head">
            <span className="auth-v2-eyebrow">Member access</span>
            <h1>{mode === 'signup' ? (signupStep === 'verify' ? 'Verify your phone' : 'Create your account') : 'Welcome back'}</h1>
            <p className="auth-v2-sub">
              {mode === 'signup'
                ? 'Set up your VELO account in under a minute.'
                : 'Sign in to continue your matches and conversations.'}
            </p>
          </div>

          <div className="auth-v2-switch" role="tablist" aria-label="Account mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              className={mode === 'signin' ? 'is-active' : ''}
              onClick={() => {
                setMode('signin');
                setSignupStep('details');
                setMessage('');
              }}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              className={mode === 'signup' ? 'is-active' : ''}
              onClick={() => {
                setMode('signup');
                setSignupStep('details');
                setMessage('');
              }}
            >
              Create account
            </button>
          </div>

          <form className="auth-v2-form" onSubmit={submit}>
            {mode === 'signup' && (
              <div className="auth-v2-field">
                <label htmlFor="auth-country">Country of residence</label>
                <select
                  id="auth-country"
                  value={countryCode}
                  onChange={e => setCountryCode(e.target.value)}
                  required
                >
                  {COUNTRY_OPTIONS.map(([code, name]) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
                </select>
                <small>Membership prices are shown in your local currency.</small>
              </div>
            )}

            {mode === 'signup' && signupStep === 'verify' ? (
              <div className="auth-v2-field">
                <label htmlFor="auth-signup-code">6-digit SMS verification code</label>
                <input
                  id="auth-signup-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={signupCode}
                  onChange={e => setSignupCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                />
                <small>Code sent to {phone}. It expires in 10 minutes.</small>
                <button type="button" className="auth-v2-pw-toggle" onClick={() => { setSignupStep('details'); setSignupCode(''); setMessage(''); }}>
                  Change signup details
                </button>
              </div>
            ) : (
              <>
            <div className="auth-v2-field">
              <label htmlFor="auth-email">Email address</label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>

            <div className="auth-v2-field">
              <label htmlFor="auth-password">Password</label>
              <div className="auth-v2-password-wrap">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  minLength={mode === 'signup' ? 8 : 6}
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter your password'}
                />
                <button
                  type="button"
                  className="auth-v2-pw-toggle"
                  onClick={() => setShowPassword(prev => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>
            {mode === 'signup' && (
              <div className="auth-v2-field">
                <label htmlFor="auth-phone">Phone number</label>
                <input
                  id="auth-phone"
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  required
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  placeholder={
                    countryCode === 'KE'
                      ? '+254712345678'
                      : countryCode === 'GB'
                        ? '+447700900123'
                        : countryCode === 'NG'
                          ? '+2348012345678'
                          : '+14155550199'
                  }
                />
                <small>Include your country calling code (available in 140+ countries).</small>
              </div>
            )}
            </>
            )}

            {message && (
              <p
                className={`auth-v2-notice is-${messageTone}`}
                role={messageTone === 'error' ? 'alert' : 'status'}
              >
                {message}
              </p>
            )}

            <button className="auth-v2-submit" type="submit" disabled={busy || (mode === 'signup' && signupStep === 'verify' && signupCode.length !== 6)}>
              {busy ? (
                <VeloInlineSpinner
                  label={mode === 'signup' ? (signupStep === 'verify' ? 'Verifying phone…' : 'Sending code…') : 'Signing in…'}
                />
              ) : mode === 'signup' ? (
                signupStep === 'verify' ? 'Verify phone & continue' : 'Send verification code'
              ) : (
                'Sign in'
              )}
            </button>
          </form>

          {mode === 'signin' && (
            <p className="auth-v2-legal auth-v2-forgot-link"><Link href="/forgot-password">Forgot password?</Link></p>
          )}

          <div className="auth-v2-alt-row">
            {mode === 'signin' ? (
              <>
                New to VELO?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setMessage('');
                  }}
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setMessage('');
                  }}
                >
                  Sign in
                </button>
              </>
            )}
          </div>

          <p className="auth-v2-trust-strip">
            <span>Live 3D verified</span>
            <span aria-hidden="true">·</span>
            <span>140+ countries</span>
            <span aria-hidden="true">·</span>
            <span>Mutual chat only</span>
          </p>

          <div className="auth-v2-install-slot">
            <PWAInstallButton variant="auth" onlyWhenInstallable label="Install VELO app" />
          </div>

          <p className="auth-v2-legal">
            By continuing, you confirm you are 18 or older and agree to our{' '}
            <Link href="/terms">Terms &amp; Conditions</Link> and{' '}
            <Link href="/privacy">Privacy Policy</Link>.
          </p>
        </div>

        <footer className="auth-v2-stage-foot">
          <span className="auth-v2-trust-line">© 2026 VELO · 3D Verified · Mutual Chat · Encrypted</span>
        </footer>
      </section>
    </main>
  );
}
