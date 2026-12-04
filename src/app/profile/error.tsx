'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { clearVeloLocalCaches } from '@/lib/velo-local';

export default function ProfileError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.warn('VELO profile recovery boundary caught an error:', error?.message);
    // Clear potentially stale cached profile snapshots so the next retry hydrates cleanly from Supabase.
    try {
      window.localStorage.removeItem('velo_profile_cache_v1');
    } catch {
      // Ignore storage access errors
    }
  }, [error]);

  function resetAllAndReload() {
    clearVeloLocalCaches();
    if (typeof window !== 'undefined') {
      window.location.reload();
    } else {
      reset();
    }
  }

  return (
    <main className="page-main page-main-narrow" style={{ paddingBlock: '64px 48px' }}>
      <section className="empty-state" role="alert">
        <div className="error-mark" aria-hidden="true">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="8" r="4" />
            <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
          </svg>
        </div>
        <h2>Your profile needed a fresh reload</h2>
        <p>We cleared any outdated local profile cache on this device. Tap below to load your latest details.</p>
        <div className="card-action-row" style={{ justifyContent: 'center', marginTop: 18 }}>
          <button type="button" className="btn-primary" onClick={() => reset()}>
            Reload profile
          </button>
          <button type="button" className="btn-secondary" onClick={resetAllAndReload}>
            Clear cache &amp; refresh
          </button>
          <Link href="/discover" className="btn-text-action">
            Back to Swipe
          </Link>
        </div>
      </section>
    </main>
  );
}
