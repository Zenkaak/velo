'use client';

import '@/styles/auth.css';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { VeloLogo } from '@/components/VeloLogo';
import {
  getApiStringField,
  parseApiJson,
  sanitizeAuthErrorMessage,
} from '@/lib/safe-json';

type ResetStep = 'request' | 'verify' | 'email-recovery' | 'done';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [step, setStep] = useState<ResetStep>('request');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;
    let unsubscribe: (() => void) | undefined;

    try {
      const supabase = createClient();
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange(event => {
        if (active && event === 'PASSWORD_RECOVERY') {
          setStep('email-recovery');
          setError(false);
          setMessage('Enter your new password below.');
        }
      });
      unsubscribe = () => subscription.unsubscribe();

      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      if (hashParams.get('type') === 'recovery') {
        setStep('email-recovery');
        setError(false);
        setMessage('Enter your new password below.');
      }

      const searchParams = new URLSearchParams(window.location.search);
      const authCode = searchParams.get('code');
      if (authCode) {
        void supabase.auth
          .exchangeCodeForSession(authCode)
          .then(({ error: exchangeError }) => {
            if (!active) return;
            window.history.replaceState({}, '', '/forgot-password');
            if (exchangeError) {
              setError(true);
              setMessage('This reset link is invalid or expired. Request a new one below.');
            } else {
              setStep('email-recovery');
              setError(false);
              setMessage('Enter your new password below.');
            }
          })
          .catch(() => {
            if (!active) return;
            setError(true);
            setMessage('Could not verify your reset link. Request a new one below.');
          });
      }
    } catch {
      // Missing browser config will surface clearly on submit
    }

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  async function sendCode(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError(false);
    const trimmedEmail = email.trim().toLowerCase();

    try {
      const response = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ purpose: 'password_reset', email: trimmedEmail }),
      });
      const { data: result, isHtml } = await parseApiJson(response);

      if (!response.ok) {
        const errorCode = getApiStringField(result, 'code');
        if (errorCode === 'SMS_OTP_UNAVAILABLE') {
          const supabase = createClient();
          const redirectTo =
            typeof window !== 'undefined' ? `${window.location.origin}/forgot-password` : undefined;
          const { error: resetErr } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
            redirectTo,
          });
          if (resetErr && /rate|too many|seconds/i.test(resetErr.message || '')) {
            throw new Error('Too many reset requests. Please wait a minute and try again.');
          }
          if (resetErr && !/user not found/i.test(resetErr.message || '')) {
            throw new Error(
              sanitizeAuthErrorMessage(
                resetErr,
                'Could not send password reset instructions right now. Please try again.'
              )
            );
          }
          setMessage(
            'If an account exists for that email, a password reset link has been sent to your inbox.'
          );
          return;
        }

        if (isHtml || !result) {
          throw new Error(
            'The recovery server returned an unexpected response. Please try again in a moment.'
          );
        }
        throw new Error(getApiStringField(result, 'error') || 'Could not send reset code.');
      }

      setStep('verify');
      setMessage(
        getApiStringField(result, 'message') ||
          'If an account exists, a code has been sent to its registered phone.'
      );
    } catch (err) {
      setError(true);
      setMessage(
        sanitizeAuthErrorMessage(err, 'Could not send reset instructions. Please try again.')
      );
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError(false);

    try {
      const response = await fetch('/api/auth/otp/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          purpose: 'password_reset',
          email: email.trim().toLowerCase(),
          code: code.trim(),
          newPassword,
        }),
      });
      const { data: result, isHtml } = await parseApiJson(response);

      if (!response.ok) {
        if (isHtml || !result) {
          throw new Error(
            'The recovery server returned an unexpected response. Please try again in a moment.'
          );
        }
        throw new Error(getApiStringField(result, 'error') || 'Could not reset password.');
      }

      setStep('done');
      setNewPassword('');
      setCode('');
      setMessage(
        getApiStringField(result, 'message') || 'Password reset. You can sign in now.'
      );
    } catch (err) {
      setError(true);
      setMessage(sanitizeAuthErrorMessage(err, 'Could not reset password. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function completeEmailRecovery(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError(false);

    try {
      if (newPassword.length < 8 || newPassword.length > 128) {
        throw new Error('Use a new password with at least 8 characters.');
      }
      if (newPassword !== confirmPassword) {
        throw new Error('Passwords do not match.');
      }
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) {
        throw new Error(
          sanitizeAuthErrorMessage(
            updateError,
            'Could not update your password. Request a new reset link.'
          )
        );
      }
      setStep('done');
      setNewPassword('');
      setConfirmPassword('');
      setMessage('Password updated. You can sign in now.');
    } catch (err) {
      setError(true);
      setMessage(sanitizeAuthErrorMessage(err, 'Could not update your password.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-v2-shell">
      <section className="auth-v2-form-stage">
        <div className="auth-v2-form-wrap">
          <div className="auth-v2-mobile-brand">
            <VeloLogo size="md" tone="light" />
          </div>
          <div className="auth-v2-form-head">
            <span className="auth-v2-eyebrow">Account recovery</span>
            <h1>Reset your password</h1>
            <p className="auth-v2-sub">
              {step === 'email-recovery'
                ? 'Choose a new password for your VELO account.'
                : 'Enter your email and we’ll send a one-time recovery code or reset link.'}
            </p>
          </div>

          {step === 'request' && (
            <form className="auth-v2-form" onSubmit={sendCode}>
              <div className="auth-v2-field">
                <label htmlFor="recovery-email">Email address</label>
                <input
                  id="recovery-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
              <button className="auth-v2-submit" type="submit" disabled={busy}>
                {busy ? 'Sending…' : 'Send reset code'}
              </button>
            </form>
          )}

          {step === 'verify' && (
            <form className="auth-v2-form" onSubmit={resetPassword}>
              <div className="auth-v2-field">
                <label htmlFor="recovery-code">6-digit SMS code</label>
                <input
                  id="recovery-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={code}
                  onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                />
              </div>
              <div className="auth-v2-field">
                <label htmlFor="new-password">New password</label>
                <input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                />
              </div>
              <button
                className="auth-v2-submit"
                type="submit"
                disabled={busy || code.length !== 6}
              >
                {busy ? 'Resetting…' : 'Reset password'}
              </button>
              <button
                type="button"
                className="auth-v2-pw-toggle"
                onClick={() => {
                  setStep('request');
                  setCode('');
                  setMessage('');
                  setError(false);
                }}
              >
                Send another code
              </button>
            </form>
          )}

          {step === 'email-recovery' && (
            <form className="auth-v2-form" onSubmit={completeEmailRecovery}>
              <div className="auth-v2-field">
                <label htmlFor="recovery-new-password">New password</label>
                <input
                  id="recovery-new-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                />
              </div>
              <div className="auth-v2-field">
                <label htmlFor="recovery-confirm-password">Confirm new password</label>
                <input
                  id="recovery-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
                />
              </div>
              <button className="auth-v2-submit" type="submit" disabled={busy}>
                {busy ? 'Updating…' : 'Update password'}
              </button>
            </form>
          )}

          {step === 'done' && (
            <div className="auth-v2-form">
              <Link href="/auth?mode=signin" className="auth-v2-submit" style={{ textAlign: 'center', display: 'block', textDecoration: 'none' }}>
                Go to sign in
              </Link>
            </div>
          )}

          {message && (
            <p
              className={`auth-v2-notice is-${error ? 'error' : 'info'}`}
              role={error ? 'alert' : 'status'}
            >
              {message}
            </p>
          )}

          <p className="auth-v2-legal">
            <Link href="/auth?mode=signin">← Back to sign in</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
