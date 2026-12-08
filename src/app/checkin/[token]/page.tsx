'use client';

import '@/styles/member.css';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { VeloLogo } from '@/components/VeloLogo';

type PublicDateCheckinData = {
  valid: boolean;
  creator_first_name?: string;
  match_first_name?: string;
  activity?: string;
  place?: string;
  proposed_at?: string;
  safe_confirmed_at?: string | null;
  expires_at?: string;
};

function formatCheckinDate(iso?: string | null): string {
  if (!iso) return 'TBD';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'TBD';
  return d.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function DateCheckinPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicDateCheckinData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadCheckin = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data: rpcData, error: rpcError } = await createClient().rpc('get_public_date_checkin', {
        p_token: token,
      });
      if (rpcError) throw rpcError;
      setData((rpcData ?? { valid: false }) as PublicDateCheckinData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not verify this check-in link.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadCheckin();
  }, [loadCheckin]);

  return (
    <main className="checkin-shell">
      <section className="checkin-card" aria-live="polite">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <Link href="/" aria-label="VELO Home" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>
            <VeloLogo size="sm" />
          </Link>
          <span className="eyebrow-line">Trusted Contact Check-In</span>
        </div>

        {loading ? (
          <>
            <h1 style={{ margin: 0, fontSize: 22 }}>Checking safety status…</h1>
            <p className="checkin-privacy-note">Verifying check-in status securely with VELO.</p>
          </>
        ) : error ? (
          <>
            <h1 style={{ margin: 0, fontSize: 22 }}>Check-in unavailable</h1>
            <p className="checkin-privacy-note">{error}</p>
            <button type="button" className="btn-secondary" onClick={() => void loadCheckin()}>
              Try again
            </button>
          </>
        ) : !data?.valid ? (
          <>
            <h1 style={{ margin: 0, fontSize: 22 }}>Link expired or invalid</h1>
            <p className="checkin-privacy-note">
              Safety check-in links stay active for 24 hours after the scheduled date for privacy. Ask your friend to share a fresh link if they are still out.
            </p>
            <Link href="/" className="btn-primary" style={{ textAlign: 'center', textDecoration: 'none' }}>
              Visit VELO
            </Link>
          </>
        ) : (
          <>
            <div>
              <span className={`checkin-status-pill${data.safe_confirmed_at ? ' is-safe' : ''}`}>
                {data.safe_confirmed_at
                  ? 'Arrived home safe ✓'
                  : 'Out on date · Waiting for safe check-in'}
              </span>
              <h1 style={{ margin: '12px 0 4px', fontSize: 24, letterSpacing: '-0.02em' }}>
                {data.creator_first_name || 'Your friend'} &amp; {data.match_first_name || 'their date'}
              </h1>
              <p className="checkin-privacy-note">
                {data.safe_confirmed_at
                  ? `${data.creator_first_name || 'Your friend'} confirmed they made it back safely.`
                  : `${data.creator_first_name || 'Your friend'} shared this plan with you before meeting up.`}
              </p>
            </div>

            <div className="checkin-facts">
              <div className="checkin-fact-row">
                <span>Activity</span>
                <strong>{data.activity || 'Date'}</strong>
              </div>
              <div className="checkin-fact-row">
                <span>Location</span>
                <strong>{data.place || 'Shared locally'}</strong>
              </div>
              <div className="checkin-fact-row">
                <span>Scheduled</span>
                <strong>{formatCheckinDate(data.proposed_at)}</strong>
              </div>
              {data.safe_confirmed_at && (
                <div className="checkin-fact-row">
                  <span>Confirmed safe</span>
                  <strong>{formatCheckinDate(data.safe_confirmed_at)}</strong>
                </div>
              )}
              <div className="checkin-fact-row">
                <span>Link expires</span>
                <strong>{formatCheckinDate(data.expires_at)}</strong>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <button type="button" className="btn-secondary" onClick={() => void loadCheckin()}>
                Refresh status
              </button>
              <Link href="/" className="btn-text-action">
                Learn about VELO safety ↗
              </Link>
            </div>

            <p className="checkin-privacy-note">
              Private chat history, emails, and profile details are never shared on check-in links.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
