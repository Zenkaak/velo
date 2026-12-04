'use client';

export function VeloBrandLoader({
  label = 'Loading…',
  dark = false,
  compact = false,
}: {
  label?: string;
  dark?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      className={`velo-loader-stage${dark ? ' is-dark' : ''}${compact ? ' is-compact' : ''}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="velo-loader-orbit" aria-hidden="true">
        <span className="velo-loader-ring is-outer" />
        <span className="velo-loader-ring is-inner" />
        <span className="velo-loader-core">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12.3 2.2c.8 3.6-1.5 5.4-3.4 7.1A5.9 5.9 0 0 0 6.5 14a5.5 5.5 0 1 0 11 0c0-3.3-2-5.9-4.1-8.3-.4-.5-.8-1.9-1.1-3.5z" />
          </svg>
        </span>
      </div>
      {label && <p className="velo-loader-label">{label}</p>}
    </div>
  );
}

export function VeloInlineSpinner({ size = 15, label }: { size?: number; label?: string }) {
  return (
    <span className="velo-inline-spinner-wrap" role="status" aria-live="polite">
      <span
        className="velo-spinner-circle"
        style={{ width: size, height: size }}
        aria-hidden="true"
      />
      {label && <span>{label}</span>}
    </span>
  );
}

export function VeloSyncPill({ label = 'Updating feed…', dark = false }: { label?: string; dark?: boolean }) {
  return (
    <div className={`velo-sync-pill${dark ? ' is-dark' : ''}`} role="status" aria-live="polite">
      <span className="velo-spinner-circle" style={{ width: 13, height: 13 }} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function SwipeDeckSkeleton({ dark = true }: { dark?: boolean }) {
  return (
    <div className={`velo-deck-skeleton-wrap${dark ? ' is-dark' : ''}`} role="status" aria-busy="true" aria-label="Finding matches near you">
      <div className="velo-deck-skeleton-card">
        <div className="velo-deck-skeleton-bars" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div className="velo-deck-skeleton-center" aria-hidden="true">
          <span className="velo-loader-ring is-outer" />
          <span className="velo-loader-ring is-inner" />
          <span className="velo-loader-core is-subtle">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12.3 2.2c.8 3.6-1.5 5.4-3.4 7.1A5.9 5.9 0 0 0 6.5 14a5.5 5.5 0 1 0 11 0c0-3.3-2-5.9-4.1-8.3-.4-.5-.8-1.9-1.1-3.5z" />
            </svg>
          </span>
        </div>
        <div className="velo-deck-skeleton-foot">
          <span className="velo-skel-bar" style={{ width: '28%', height: 22, borderRadius: 999 }} />
          <span className="velo-skel-bar" style={{ width: '58%', height: 28, borderRadius: 10 }} />
          <span className="velo-skel-bar" style={{ width: '44%', height: 15, borderRadius: 8 }} />
          <div className="velo-deck-skeleton-chips">
            <span className="velo-skel-bar" style={{ width: 78, height: 26, borderRadius: 999 }} />
            <span className="velo-skel-bar" style={{ width: 92, height: 26, borderRadius: 999 }} />
            <span className="velo-skel-bar" style={{ width: 68, height: 26, borderRadius: 999 }} />
          </div>
          <div className="velo-deck-skeleton-dock">
            <span className="velo-skel-dot is-sm" />
            <span className="velo-skel-dot is-lg" />
            <span className="velo-skel-dot is-sm" />
            <span className="velo-skel-dot is-lg" />
            <span className="velo-skel-dot is-sm" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function LikesGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="velo-likes-skeleton-grid" role="status" aria-busy="true" aria-label="Loading likes">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="velo-likes-skeleton-card">
          <div className="velo-likes-skeleton-meta">
            <span className="velo-skel-bar" style={{ width: '62%', height: 18, borderRadius: 8 }} />
            <span className="velo-skel-bar" style={{ width: '40%', height: 12, borderRadius: 6 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function AlertsListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="velo-list-skeleton" role="status" aria-busy="true" aria-label="Loading alerts">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="velo-list-skeleton-row">
          <span className="velo-skel-avatar" style={{ width: 48, height: 48 }} />
          <div className="velo-list-skeleton-lines">
            <span className="velo-skel-bar" style={{ width: '56%', height: 14 }} />
            <span className="velo-skel-bar" style={{ width: '78%', height: 12 }} />
            <span className="velo-skel-bar" style={{ width: '32%', height: 10 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ChatThreadSkeleton() {
  return (
    <div className="chat-shell velo-chat-skeleton" role="status" aria-busy="true" aria-label="Opening conversation">
      <div className="chat-header">
        <span className="velo-skel-avatar" style={{ width: 44, height: 44 }} />
        <div className="velo-list-skeleton-lines" style={{ flex: 1 }}>
          <span className="velo-skel-bar" style={{ width: '42%', height: 16 }} />
          <span className="velo-skel-bar" style={{ width: '28%', height: 11 }} />
        </div>
      </div>
      <div className="velo-chat-skeleton-body">
        <span className="velo-skel-bubble is-left" style={{ width: '64%' }} />
        <span className="velo-skel-bubble is-right" style={{ width: '52%' }} />
        <span className="velo-skel-bubble is-left" style={{ width: '72%' }} />
        <span className="velo-skel-bubble is-right" style={{ width: '44%' }} />
        <span className="velo-skel-bubble is-left" style={{ width: '56%' }} />
      </div>
      <div className="velo-chat-skeleton-foot">
        <span className="velo-skel-bar" style={{ flex: 1, height: 42, borderRadius: 999 }} />
        <span className="velo-skel-avatar" style={{ width: 42, height: 42 }} />
      </div>
    </div>
  );
}

export function ProfilePageSkeleton() {
  return (
    <div className="velo-profile-skeleton" role="status" aria-busy="true" aria-label="Loading profile">
      <div className="velo-profile-skeleton-hero">
        <span className="velo-skel-avatar" style={{ width: 108, height: 108 }} />
        <span className="velo-skel-bar" style={{ width: 160, height: 22, borderRadius: 10 }} />
        <span className="velo-skel-bar" style={{ width: 110, height: 13, borderRadius: 8 }} />
      </div>
      <div className="velo-profile-skeleton-banner" />
      <div className="velo-profile-skeleton-strip">
        <span className="velo-profile-skeleton-tile" />
        <span className="velo-profile-skeleton-tile" />
        <span className="velo-profile-skeleton-tile" />
      </div>
      <div className="velo-list-skeleton">
        {[0, 1, 2].map(idx => (
          <div key={idx} className="velo-list-skeleton-row">
            <div className="velo-list-skeleton-lines" style={{ flex: 1 }}>
              <span className="velo-skel-bar" style={{ width: '44%', height: 15 }} />
              <span className="velo-skel-bar" style={{ width: '70%', height: 12 }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SettingsSkeleton() {
  return (
    <div className="velo-profile-skeleton" role="status" aria-busy="true" aria-label="Loading settings">
      <div className="velo-profile-skeleton-strip">
        <span className="velo-profile-skeleton-tile" />
        <span className="velo-profile-skeleton-tile" />
        <span className="velo-profile-skeleton-tile" />
      </div>
      <div className="velo-list-skeleton">
        {[0, 1, 2, 3, 4].map(idx => (
          <div key={idx} className="velo-list-skeleton-row">
            <div className="velo-list-skeleton-lines" style={{ flex: 1 }}>
              <span className="velo-skel-bar" style={{ width: `${38 + (idx % 3) * 12}%`, height: 15 }} />
              <span className="velo-skel-bar" style={{ width: `${55 + (idx % 2) * 18}%`, height: 11 }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="dash-stack" role="status" aria-busy="true" aria-label="Loading overview">
      <div className="kpi-strip-card" style={{ padding: 18 }}>
        {[0, 1, 2].map(idx => (
          <div key={idx} className="kpi-strip-item" style={{ display: 'grid', justifyItems: 'center', gap: 8 }}>
            <span className="velo-skel-bar" style={{ width: 42, height: 26, borderRadius: 8 }} />
            <span className="velo-skel-bar" style={{ width: 68, height: 12, borderRadius: 6 }} />
          </div>
        ))}
      </div>
      <div className="velo-list-skeleton">
        {[0, 1, 2, 3].map(idx => (
          <div key={idx} className="velo-list-skeleton-row">
            <div className="velo-list-skeleton-lines" style={{ flex: 1 }}>
              <span className="velo-skel-bar" style={{ width: '48%', height: 15 }} />
              <span className="velo-skel-bar" style={{ width: '68%', height: 12 }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ReportsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="velo-list-skeleton" role="status" aria-busy="true" aria-label="Loading reports">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="velo-report-skeleton-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <span className="velo-skel-bar" style={{ width: '30%', height: 13 }} />
            <span className="velo-skel-bar" style={{ width: 64, height: 13 }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <span className="velo-skel-bar" style={{ width: '80%', height: 34, borderRadius: 10 }} />
            <span className="velo-skel-bar" style={{ width: '80%', height: 34, borderRadius: 10 }} />
          </div>
          <span className="velo-skel-bar" style={{ width: '92%', height: 12 }} />
        </div>
      ))}
    </div>
  );
}

export function HangoutsSkeleton({ count = 2 }: { count?: number }) {
  return (
    <div style={{ display: 'grid', gap: 10 }} role="status" aria-busy="true" aria-label="Loading local hangouts">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="velo-hangout-skeleton-card">
          <span className="velo-skel-bar is-dark-skel" style={{ width: '58%', height: 16 }} />
          <span className="velo-skel-bar is-dark-skel" style={{ width: '42%', height: 12 }} />
          <span className="velo-skel-bar is-dark-skel" style={{ width: '100%', height: 36, borderRadius: 999, marginTop: 6 }} />
        </div>
      ))}
    </div>
  );
}
