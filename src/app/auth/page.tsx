'use client';

import '@/styles/auth.css';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { VeloInlineSpinner } from '@/components/VeloLoader';
import { VeloLogo, VeloMark } from '@/components/VeloLogo';
import PWAInstallButton from '@/components/PWAInstallButton';
import { useIsStandalonePWA } from '@/lib/pwa-install';
import {
  ensureServiceWorkerReady,
  getVapidPublicKey,
  persistPushSubscription,
  subscriptionMatchesVapidKey,
  urlBase64ToUint8Array,
} from '@/lib/push-client';
import { COUNTRY_OPTIONS } from '@/lib/country-currency';
import {
  getApiStringField,
  parseApiJson,
  sanitizeAuthErrorMessage,
} from '@/lib/safe-json';
import authHeroPhoto from '@/assets/images/kenyan_couple_dinner_1796660533794.jpg';

function MailIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  );
}

function CompassIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

function ShieldTickIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
      <path d="m9 12 2 2 4-4" />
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

type AuthView = 'welcome' | 'signin' | 'signup';

export default function AuthPage() {
  const router = useRouter();
  const { isStandalone } = useIsStandalonePWA();
  const [view, setView] = useState<AuthView>('welcome');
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
      setView('signin');
    } else if (paramMode === 'signup') {
      setView('signup');
    } else {
      setView('welcome');
    }

    const safeNext = getSafeNextPath(window.location.search);

    const hasLocalSessionHint = (() => {
      try {
        if (document.cookie.includes('sb-')) return true;
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const k = window.localStorage.key(i);
          if (k && k.startsWith('sb-') && k.includes('auth-token')) return true;
        }
      } catch {
        return true;
      }
      return false;
    })();

    if (!hasLocalSessionHint) {
      setCheckingSession(false);
      return;
    }

    let active = true;
    let timeoutId: number | undefined;
    (async () => {
      try {
        const supabase = createClient();
        const sessionPromise = supabase.auth.getSession();
        const timeoutPromise = new Promise<{ data: { session: null } }>(resolve => {
          timeoutId = window.setTimeout(() => resolve({ data: { session: null } }), 1200);
        });
        const {
          data: { session },
        } = await Promise.race([sessionPromise, timeoutPromise]);
        if (active && session?.user) {
          router.replace(safeNext || '/discover');
          return;
        }
      } catch {
        // Proceed to auth view if session lookup fails
      } finally {
        if (timeoutId) window.clearTimeout(timeoutId);
        if (active) setCheckingSession(false);
      }
    })();

    return () => {
      active = false;
      if (timeoutId) window.clearTimeout(timeoutId);
    };
  }, [router]);

  function openView(next: AuthView) {
    setView(next);
    setSignupStep('details');
    setSignupCode('');
    setMessage('');
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      if (view === 'signup') {
        const trimmedEmail = email.trim().toLowerCase();
        const trimmedPhone = phone.trim();

        if (signupStep === 'details') {
          const response = await fetch('/api/auth/otp/send', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              purpose: 'signup',
              email: trimmedEmail,
              password,
              phone: trimmedPhone,
              countryCode,
            }),
          });
          const { data: result, isHtml } = await parseApiJson(response);

          if (!response.ok) {
            const errorCode = getApiStringField(result, 'code');
            if (errorCode === 'SMS_OTP_UNAVAILABLE') {
              const supabase = createClient();
              const redirectTo =
                typeof window !== 'undefined'
                  ? `${window.location.origin}/auth?mode=signin`
                  : undefined;
              const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
                email: trimmedEmail,
                password,
                options: {
                  emailRedirectTo: redirectTo,
                  data: {
                    phone: trimmedPhone,
                    country_code: countryCode,
                    phone_verified: false,
                  },
                },
              });
              if (signUpError) {
                throw new Error(
                  sanitizeAuthErrorMessage(
                    signUpError,
                    'Could not create your account right now. Please try again.'
                  )
                );
              }
              if (signUpData.session) {
                const safeNext = getSafeNextPath(window.location.search);
                router.replace(safeNext && !safeNext.startsWith('/messages/') ? safeNext : '/discover');
                return;
              }
              const identities = signUpData.user?.identities;
              if (Array.isArray(identities) && identities.length === 0) {
                throw new Error(
                  'An account already exists with this email. Try logging in or resetting your password.'
                );
              }
              setView('signin');
              setPassword('');
              setMessageTone('info');
              setMessage(
                'Account created! Check your email for a confirmation link, then log in below.'
              );
              return;
            }

            if (isHtml || !result) {
              throw new Error(
                'The authentication server returned an unexpected response. Please try again in a moment.'
              );
            }
            throw new Error(
              getApiStringField(result, 'error') || 'Could not send your verification code.'
            );
          }

          setSignupStep('verify');
          setMessage(
            getApiStringField(result, 'message') || 'Enter the six-digit code sent to your phone.'
          );
          setMessageTone('info');
          return;
        }

        const verifyResponse = await fetch('/api/auth/otp/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ purpose: 'signup', email: trimmedEmail, code: signupCode }),
        });
        const { data: verifyResult, isHtml: verifyIsHtml } = await parseApiJson(verifyResponse);
        if (!verifyResponse.ok) {
          if (verifyIsHtml || !verifyResult) {
            throw new Error(
              'The verification server returned an unexpected response. Please try again in a moment.'
            );
          }
          throw new Error(
            getApiStringField(verifyResult, 'error') || 'Could not verify your phone number.'
          );
        }

        const supabase = createClient();
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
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
      setMessage(
        sanitizeAuthErrorMessage(error, 'Something went wrong. Please try again in a moment.')
      );
    } finally {
      setBusy(false);
    }
  }

  const isFormView = view === 'signin' || view === 'signup';

  return (
    <main
      className={`auth-v3-shell${isFormView ? ' is-form-open' : ''}`}
      data-checking={checkingSession ? 'true' : 'false'}
    >
      {/* Editorial Photo Hero (Top rounded card on mobile, Left full-height frame on desktop) */}
      <aside className="auth-v3-hero" aria-label="Featured VELO evening date">
        <Image
          src={authHeroPhoto}
          alt="Couple smiling across a candlelit coastal dinner table lit by warm lanterns at twilight"
          fill
          priority
          quality={78}
          sizes="(max-width: 899px) 100vw, 52vw"
          className="auth-v3-hero-img"
        />
        <div className="auth-v3-hero-scrim" aria-hidden="true" />

        <div className="auth-v3-spot-float">
          <span className="auth-v3-spot-badge" aria-hidden="true">
            <VeloMark size={17} variant="light" boxed={false} />
          </span>
          <div className="auth-v3-spot-copy">
            <strong>Lantern Coast Dinner</strong>
            <span>Diani Beach · Verified IRL date</span>
          </div>
        </div>
      </aside>

      {/* Clean White Auth Surface */}
      <section className="auth-v3-stage">
        <div className="auth-v3-content">
          <div className="auth-v3-brand-row">
            {isFormView ? (
              <button
                type="button"
                className="auth-v3-brand-lockup"
                onClick={() => openView('welcome')}
                aria-label="Back to VELO welcome"
                style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer' }}
              >
                <VeloLogo size="sm" tone="dark" />
              </button>
            ) : (
              <span className="auth-v3-brand-lockup" aria-label="VELO">
                <VeloLogo size="sm" tone="dark" />
              </span>
            )}

            {isFormView && (
              <button
                type="button"
                className="auth-v3-back-btn"
                onClick={() => openView('welcome')}
              >
                ← Back
              </button>
            )}
          </div>

          {view === 'welcome' ? (
            <>
              <h1 className="auth-v3-headline">
                Welcome. Let’s find your real match.
              </h1>

              {/* Subtle Trust Card mirroring the reference layout with authentic VELO guarantees */}
              <div className="auth-v3-trust-card" aria-label="VELO community highlights">
                <p className="auth-v3-trust-title">Trusted for real dates in 140+ countries</p>
                <div className="auth-v3-trust-marks">
                  <span className="auth-v3-mark is-strong">
                    <ShieldTickIcon />
                    3D Verified
                  </span>
                  <span className="auth-v3-mark is-serif">Mutual Only</span>
                  <span className="auth-v3-mark is-mpesa">M-PESA</span>
                  <span className="auth-v3-mark">Cards</span>
                  <span className="auth-v3-mark">18+</span>
                </div>
              </div>

              <div className="auth-v3-actions">
                <button
                  type="button"
                  className="auth-v3-btn-primary"
                  onClick={() => openView('signup')}
                >
                  <span>Create free account</span>
                  <ArrowRightIcon />
                </button>

                <button
                  type="button"
                  className="auth-v3-btn-secondary"
                  onClick={() => openView('signin')}
                >
                  <MailIcon />
                  <span>Continue with Email</span>
                </button>

                {!isStandalone && (
                  <Link href="/how-it-works" className="auth-v3-btn-secondary">
                    <CompassIcon />
                    <span>See how VELO works</span>
                  </Link>
                )}

                <div className="auth-v3-install-slot">
                  <PWAInstallButton variant="auth" onlyWhenInstallable label="Install VELO app" />
                </div>
              </div>

              <p className="auth-v3-switch-line">
                Already have an account?{' '}
                <button type="button" onClick={() => openView('signin')}>
                  Log in
                </button>
              </p>

              <p className="auth-v3-legal">
                By continuing, you agree to our{' '}
                <Link href="/terms">Terms</Link> and{' '}
                <Link href="/privacy">Privacy Policy</Link>.
              </p>
            </>
          ) : (
            <>
              <div className="auth-v3-form-head">
                <h1 className="auth-v3-headline is-compact">
                  {view === 'signup'
                    ? signupStep === 'verify'
                      ? 'Verify your phone.'
                      : 'Create your account.'
                    : 'Welcome back.'}
                </h1>
                <p className="auth-v3-sub">
                  {view === 'signup'
                    ? signupStep === 'verify'
                      ? `Enter the 6-digit SMS code sent to ${phone}.`
                      : 'Set up your verified VELO account in under a minute.'
                    : 'Log in to continue your matches and date plans.'}
                </p>
              </div>

              <div className="auth-v3-tabs" role="tablist" aria-label="Account mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'signup'}
                  className={view === 'signup' ? 'is-active' : ''}
                  onClick={() => openView('signup')}
                >
                  Create account
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'signin'}
                  className={view === 'signin' ? 'is-active' : ''}
                  onClick={() => openView('signin')}
                >
                  Log in
                </button>
              </div>

              <form className="auth-v3-form" onSubmit={submit}>
                {view === 'signup' && signupStep === 'details' && (
                  <div className="auth-v3-field">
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
                    <small>Membership prices show in your local currency.</small>
                  </div>
                )}

                {view === 'signup' && signupStep === 'verify' ? (
                  <div className="auth-v3-field">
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
                    <div className="auth-v3-otp-meta">
                      <small>Expires in 10 minutes.</small>
                      <button
                        type="button"
                        className="auth-v3-link-btn"
                        onClick={() => {
                          setSignupStep('details');
                          setSignupCode('');
                          setMessage('');
                        }}
                      >
                        Change details
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="auth-v3-field">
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

                    <div className="auth-v3-field">
                      <div className="auth-v3-label-row">
                        <label htmlFor="auth-password">Password</label>
                        {view === 'signin' && (
                          <Link href="/forgot-password" className="auth-v3-forgot">
                            Forgot?
                          </Link>
                        )}
                      </div>
                      <div className="auth-v3-pw-wrap">
                        <input
                          id="auth-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete={view === 'signup' ? 'new-password' : 'current-password'}
                          minLength={view === 'signup' ? 8 : 6}
                          required
                          value={password}
                          onChange={e => setPassword(e.target.value)}
                          placeholder={view === 'signup' ? 'At least 8 characters' : 'Enter your password'}
                        />
                        <button
                          type="button"
                          className="auth-v3-pw-toggle"
                          onClick={() => setShowPassword(prev => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? 'Hide' : 'Show'}
                        </button>
                      </div>
                    </div>

                    {view === 'signup' && (
                      <div className="auth-v3-field">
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
                        <small>Include your country calling code (140+ countries).</small>
                      </div>
                    )}
                  </>
                )}

                {message && (
                  <p
                    className={`auth-v3-notice is-${messageTone}`}
                    role={messageTone === 'error' ? 'alert' : 'status'}
                  >
                    {message}
                  </p>
                )}

                <button
                  className="auth-v3-btn-primary"
                  type="submit"
                  disabled={busy || (view === 'signup' && signupStep === 'verify' && signupCode.length !== 6)}
                >
                  {busy ? (
                    <VeloInlineSpinner
                      label={
                        view === 'signup'
                          ? signupStep === 'verify'
                            ? 'Verifying phone…'
                            : 'Sending code…'
                          : 'Signing in…'
                      }
                    />
                  ) : view === 'signup' ? (
                    <>
                      <span>{signupStep === 'verify' ? 'Verify phone & continue' : 'Send verification code'}</span>
                      <ArrowRightIcon />
                    </>
                  ) : (
                    <>
                      <span>Log in</span>
                      <ArrowRightIcon />
                    </>
                  )}
                </button>
              </form>

              <p className="auth-v3-switch-line">
                {view === 'signin' ? (
                  <>
                    New to VELO?{' '}
                    <button type="button" onClick={() => openView('signup')}>
                      Create free account
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{' '}
                    <button type="button" onClick={() => openView('signin')}>
                      Log in
                    </button>
                  </>
                )}
              </p>

              <p className="auth-v3-legal">
                By continuing, you confirm you are 18+ and agree to our{' '}
                <Link href="/terms">Terms</Link> and{' '}
                <Link href="/privacy">Privacy Policy</Link>.
              </p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
