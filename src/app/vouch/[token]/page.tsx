'use client';

import '@/styles/member.css';
import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { isOptimizableImageUrl } from '@/lib/image-optimize';
import { isSafeImageUrl } from '@/lib/velo-local';
import { VeloLogo } from '@/components/VeloLogo';

type PublicVouchInvite = {
  valid: boolean;
  already_submitted?: boolean;
  owner_first_name?: string;
  owner_city?: string;
  owner_avatar_url?: string | null;
};

const EXAMPLE_PROMPTS = [
  'Best playlist curator in town, zero small talk and always shows up on time.',
  'Genuinely thoughtful, sharp sense of humor, and brings real calm to a room.',
  'Cooks way better than they admit and remembers every small detail.',
];

const RELATIONSHIP_OPTIONS = ['Close friend', 'College friend', 'Workmate', 'Sibling / Cousin', 'Gym / Run buddy'];

export default function FriendVouchPage() {
  const { token } = useParams<{ token: string }>();
  const [invite, setInvite] = useState<PublicVouchInvite | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [friendName, setFriendName] = useState('');
  const [relationship, setRelationship] = useState('Close friend');
  const [quote, setQuote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedOwner, setSubmittedOwner] = useState('');

  const loadInvite = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data, error: rpcErr } = await createClient().rpc('get_public_vouch_invite', {
        p_token: token,
      });
      if (rpcErr) throw rpcErr;
      setInvite((data ?? { valid: false }) as PublicVouchInvite);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load this friend vouch link.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadInvite();
  }, [loadInvite]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const cleanName = friendName.trim();
    const cleanQuote = quote.trim();
    if (cleanName.length < 2) {
      setError('Add your first name so matches know it is from a real friend.');
      return;
    }
    if (cleanQuote.length < 12) {
      setError('Write at least one real sentence (12+ characters) about your friend.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const { data, error: submitErr } = await createClient().rpc('submit_friend_vouch', {
        p_token: token,
        p_friend_name: cleanName,
        p_relationship: relationship,
        p_quote: cleanQuote,
      });
      if (submitErr) throw submitErr;
      const result = (data ?? {}) as { owner_first_name?: string };
      setSubmittedOwner(result.owner_first_name || invite?.owner_first_name || 'your friend');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your vouch. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const ownerName = invite?.owner_first_name || 'Your friend';
  const hasAvatar = isSafeImageUrl(invite?.owner_avatar_url);

  return (
    <main className="checkin-shell">
      <section className="checkin-card v4-public-vouch-card" aria-live="polite">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <Link href="/" aria-label="VELO Home" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>
            <VeloLogo size="sm" />
          </Link>
          <span className="eyebrow-line">Friend Wingman Vouch</span>
        </div>

        {loading ? (
          <>
            <h1 style={{ margin: 0, fontSize: 22 }}>Opening vouch invite…</h1>
            <p className="checkin-privacy-note">Verifying this invite link securely with VELO.</p>
          </>
        ) : submittedOwner || invite?.already_submitted ? (
          <>
            <span className="checkin-status-pill is-safe">Wingman vouch delivered ✓</span>
            <h1 style={{ margin: '10px 0 6px', fontSize: 24, letterSpacing: '-0.02em' }}>
              {submittedOwner ? `You vouched for ${submittedOwner}` : `Already vouched for ${ownerName}`}
            </h1>
            <p className="checkin-privacy-note">
              Real friend vouches help {submittedOwner || ownerName} stand out without generic dating-app clichés. They can approve it straight onto their profile.
            </p>
            <div className="v4-vouch-cta-box">
              <strong>Curious about VELO?</strong>
              <p>3D-verified profiles, free verified-only filters, and real IRL date plans.</p>
              <Link href="/auth" className="btn-primary" style={{ textAlign: 'center', textDecoration: 'none' }}>
                Join VELO free
              </Link>
            </div>
          </>
        ) : !invite?.valid ? (
          <>
            <h1 style={{ margin: 0, fontSize: 22 }}>Vouch link not found</h1>
            <p className="checkin-privacy-note">
              {error || 'This friend vouch link may have expired or been removed. Ask your friend for a fresh link.'}
            </p>
            <Link href="/" className="btn-primary" style={{ textAlign: 'center', textDecoration: 'none' }}>
              Explore VELO
            </Link>
          </>
        ) : (
          <>
            <div className="v4-vouch-owner-row">
              {hasAvatar && invite.owner_avatar_url ? (
                <Image
                  unoptimized={!isOptimizableImageUrl(invite.owner_avatar_url)}
                  src={invite.owner_avatar_url}
                  alt={ownerName}
                  width={64}
                  height={64}
                  className="v4-vouch-owner-avatar"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="v4-vouch-owner-monogram">{ownerName.slice(0, 1).toUpperCase()}</span>
              )}
              <div>
                <h1 style={{ margin: 0, fontSize: 22, letterSpacing: '-0.02em' }}>
                  Write a 1-line Wingman Vouch for {ownerName}
                </h1>
                <p className="checkin-privacy-note" style={{ marginTop: 4 }}>
                  {invite.owner_city ? `${invite.owner_city} · ` : ''}Short peer quote displayed on {ownerName}’s VELO profile after their review.
                </p>
              </div>
            </div>

            <form className="v4-vouch-form" onSubmit={event => void handleSubmit(event)}>
              <div className="v4-vouch-row">
                <label className="v4-field">
                  <span>Your first name</span>
                  <input
                    type="text"
                    maxLength={40}
                    placeholder="e.g. Amina"
                    value={friendName}
                    onChange={event => setFriendName(event.target.value)}
                    required
                  />
                </label>

                <label className="v4-field">
                  <span>How you know {ownerName}</span>
                  <select value={relationship} onChange={event => setRelationship(event.target.value)}>
                    {RELATIONSHIP_OPTIONS.map(option => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="v4-field">
                <span>Your honest 1–2 line vouch ({quote.trim().length}/200)</span>
                <textarea
                  rows={3}
                  maxLength={200}
                  placeholder={`What makes ${ownerName} great to spend an evening with?`}
                  value={quote}
                  onChange={event => setQuote(event.target.value)}
                  required
                />
              </label>

              <div className="v4-vouch-examples">
                <small>Need inspiration? Tap to start from an example:</small>
                <div className="v4-vouch-example-pills">
                  {EXAMPLE_PROMPTS.map(sample => (
                    <button
                      key={sample}
                      type="button"
                      className="v4-example-chip"
                      onClick={() => setQuote(sample)}
                    >
                      “{sample.slice(0, 48)}…”
                    </button>
                  ))}
                </div>
              </div>

              {error && <p className="status-text error" style={{ margin: 0 }}>{error}</p>}

              <button type="submit" className="btn-primary" disabled={submitting}>
                {submitting ? 'Sending vouch…' : `Submit Wingman Vouch for ${ownerName}`}
              </button>
            </form>

            <p className="checkin-privacy-note">
              No account needed. Only your first name, relationship label, and quote are shared with {ownerName}.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
