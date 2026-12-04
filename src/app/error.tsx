'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { clearVeloLocalCaches } from '@/lib/velo-local';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.warn('VELO route recovery boundary caught an error:', error?.message);
  }, [error]);

  function clearAndRetry() {
    clearVeloLocalCaches();
    reset();
  }

  return (
    <main className="page-main page-main-narrow" style={{ paddingBlock: '64px 48px' }}>
      <section className="empty-state" role="alert">
        <div className="error-mark" aria-hidden="true">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
        </div>
        <h2>We couldn&apos;t load this screen</h2>
        <p>A temporary issue or stale local session interrupted rendering. Try reloading or clearing cached device data.</p>
        <div className="card-action-row" style={{ justifyContent: 'center', marginTop: 18 }}>
          <button type="button" className="btn-primary" onClick={() => reset()}>
            Try again
          </button>
          <button type="button" className="btn-secondary" onClick={clearAndRetry}>
            Reset cache &amp; retry
          </button>
          <Link href="/" className="btn-text-action">
            Back to home
          </Link>
        </div>
      </section>
    </main>
  );
}
