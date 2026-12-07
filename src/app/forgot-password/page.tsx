'use client';

import { useState } from 'react';
import Link from 'next/link';
import { VeloLogo } from '@/components/VeloLogo';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [step, setStep] = useState<'request' | 'verify'>('request');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  async function sendCode(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage(''); setError(false);
    try {
      const response = await fetch('/api/auth/otp/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ purpose: 'password_reset', email }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not send code.');
      setStep('verify'); setMessage(result.message || 'If an account exists, a code has been sent to its registered phone.');
    } catch (err) { setError(true); setMessage(err instanceof Error ? err.message : 'Could not send code.'); }
    finally { setBusy(false); }
  }

  async function resetPassword(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage(''); setError(false);
    try {
      const response = await fetch('/api/auth/otp/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ purpose: 'password_reset', email, code, newPassword }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not reset password.');
      setMessage(result.message || 'Password reset. You can sign in now.');
    } catch (err) { setError(true); setMessage(err instanceof Error ? err.message : 'Could not reset password.'); }
    finally { setBusy(false); }
  }

  return <main className="auth-v2-shell"><section className="auth-v2-form-stage"><div className="auth-v2-form-wrap">
    <div className="auth-v2-mobile-brand"><VeloLogo size="md" tone="light" /></div>
    <div className="auth-v2-form-head"><span className="auth-v2-eyebrow">Account recovery</span><h1>Reset your password</h1><p className="auth-v2-sub">We’ll send a one-time code to the phone number registered to your VELO account.</p></div>
    {step === 'request' ? <form className="auth-v2-form" onSubmit={sendCode}>
      <div className="auth-v2-field"><label htmlFor="recovery-email">Email address</label><input id="recovery-email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></div>
      <button className="auth-v2-submit" type="submit" disabled={busy}>{busy ? 'Sending code…' : 'Send SMS code'}</button>
    </form> : <form className="auth-v2-form" onSubmit={resetPassword}>
      <div className="auth-v2-field"><label htmlFor="recovery-code">6-digit SMS code</label><input id="recovery-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" /></div>
      <div className="auth-v2-field"><label htmlFor="new-password">New password</label><input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="At least 8 characters" /></div>
      <button className="auth-v2-submit" type="submit" disabled={busy || code.length !== 6}>{busy ? 'Resetting…' : 'Reset password'}</button>
      <button type="button" className="auth-v2-pw-toggle" onClick={() => { setStep('request'); setCode(''); setMessage(''); }}>Send another code</button>
    </form>}
    {message && <p className={`auth-v2-notice is-${error ? 'error' : 'info'}`} role={error ? 'alert' : 'status'}>{message}</p>}
    <p className="auth-v2-legal"><Link href="/auth?mode=signin">← Back to sign in</Link></p>
  </div></section></main>;
}
