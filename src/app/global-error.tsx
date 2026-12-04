'use client';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  function clearAndReload() {
    try {
      window.localStorage.removeItem('velo_profile_cache_v1');
      window.localStorage.removeItem('velo_prefs_state_v1');
      window.localStorage.removeItem('velo_profile_extras_v1');
      window.localStorage.removeItem('velo_settings_state_v1');
    } catch {
      // Ignore storage access errors
    }
    window.location.reload();
  }

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: 'system-ui, -apple-system, sans-serif', background: '#f6f7f9', color: '#111827', display: 'grid', placeItems: 'center', minHeight: '100dvh', padding: 24 }}>
        <main style={{ maxWidth: 420, width: '100%', background: '#ffffff', border: '1px solid #e5e7eb', borderRadius: 20, padding: '28px 24px', textAlign: 'center' }}>
          <h1 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 700 }}>This page couldn&apos;t load</h1>
          <p style={{ margin: '0 0 20px', fontSize: 14, color: '#6b7280', lineHeight: 1.5 }}>
            Something unexpected happened. Reload to try again, or reset cached session data.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{ border: 0, borderRadius: 999, padding: '10px 20px', background: '#111827', color: '#ffffff', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
            >
              Reload
            </button>
            <button
              type="button"
              onClick={clearAndReload}
              style={{ border: '1px solid #d1d5db', borderRadius: 999, padding: '10px 18px', background: '#ffffff', color: '#111827', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
            >
              Reset cache
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
