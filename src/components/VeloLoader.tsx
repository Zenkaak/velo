'use client';

import { VeloMark } from '@/components/VeloLogo';

export function VeloBrandLoader({
  label = 'Loading',
  dark = false,
  compact = false,
}: {
  label?: string;
  dark?: boolean;
  compact?: boolean;
}) {
  const cleanLabel = label.replace(/(\.{3}|…)\s*$/, '');
  return (
    <div
      className={`velo-loader-stage${dark ? ' is-dark' : ''}${compact ? ' is-compact' : ''}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="velo-loader-crest" aria-hidden="true">
        <span className="velo-radar-ring is-r1" />
        <span className="velo-radar-ring is-r2" />
        <span className="velo-radar-ring is-r3" />
        <span className="velo-loader-halo" />
        <span className="velo-loader-orbit" />
        <span className="velo-loader-core">
          <VeloMark size={24} variant="light" boxed={false} />
        </span>
      </div>
      {label && (
        <p className="velo-loader-label">
          <span>{cleanLabel}</span>
          <span className="velo-loading-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </p>
      )}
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
    <div
      className={`velo-deck-skeleton-wrap${dark ? ' is-dark' : ''}`}
      role="status"
      aria-busy="true"
      aria-label="Finding people nearby"
    >
      <div className="velo-deck-skeleton-card">
        <span className="velo-deck-skeleton-ambient" aria-hidden="true" />
        <div className="velo-deck-skeleton-bars" aria-hidden="true">
          <span className="is-scanning" />
          <span />
          <span />
          <span />
        </div>
        <div className="velo-deck-skeleton-center" aria-hidden="true">
          <div className="velo-deck-skeleton-crest">
            <span className="velo-radar-ring is-r1" />
            <span className="velo-radar-ring is-r2" />
            <span className="velo-radar-ring is-r3" />
            <span className="velo-loader-halo" />
            <span className="velo-loader-orbit" />
            <span className="velo-loader-core">
              <VeloMark size={24} variant="light" boxed={false} />
            </span>
          </div>
          <span className="velo-deck-skeleton-caption">
            <span>Finding people nearby</span>
            <span className="velo-loading-dots">
              <i />
              <i />
              <i />
            </span>
          </span>
        </div>
        <div className="velo-deck-skeleton-foot" aria-hidden="true">
          <span className="velo-skel-bar" style={{ width: '50%', height: 22, borderRadius: 10 }} />
          <span className="velo-skel-bar" style={{ width: '34%', height: 12, borderRadius: 6 }} />
          <div className="velo-deck-skeleton-chips">
            <span className="velo-skel-bar" style={{ width: 68, height: 22, borderRadius: 999 }} />
            <span className="velo-skel-bar" style={{ width: 92, height: 22, borderRadius: 999 }} />
            <span className="velo-skel-bar" style={{ width: 64, height: 22, borderRadius: 999 }} />
          </div>
          <div className="velo-deck-skeleton-dock">
            <span className="velo-skel-dot is-sm" style={{ animationDelay: '0ms' }} />
            <span className="velo-skel-dot is-lg" style={{ animationDelay: '120ms' }} />
            <span className="velo-skel-dot is-sm" style={{ animationDelay: '240ms' }} />
            <span className="velo-skel-dot is-lg" style={{ animationDelay: '360ms' }} />
            <span className="velo-skel-dot is-sm" style={{ animationDelay: '480ms' }} />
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
            <span className="velo-skel-bar" style={{ width: '62%', height: 16, borderRadius: 8 }} />
            <span className="velo-skel-bar" style={{ width: '40%', height: 11, borderRadius: 6 }} />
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
    <div className="dm-screen velo-chat-skeleton-screen" role="status" aria-busy="true" aria-label="Opening conversation">
      <div className="dm-header">
        <span className="velo-skel-avatar" style={{ width: 40, height: 40 }} />
        <div className="velo-list-skeleton-lines" style={{ flex: 1, maxWidth: 200 }}>
          <span className="velo-skel-bar" style={{ width: '68%', height: 15 }} />
          <span className="velo-skel-bar" style={{ width: '44%', height: 11 }} />
        </div>
      </div>
      <div className="velo-chat-skeleton-body">
        <span className="velo-skel-bubble is-left" style={{ width: '58%' }} />
        <span className="velo-skel-bubble is-right" style={{ width: '48%' }} />
        <span className="velo-skel-bubble is-left" style={{ width: '68%' }} />
        <span className="velo-skel-bubble is-right" style={{ width: '40%' }} />
      </div>
      <div className="dm-composer-bar">
        <div className="velo-chat-skeleton-composer">
          <span className="velo-skel-bar" style={{ flex: 1, height: 42, borderRadius: 18 }} />
        </div>
      </div>
    </div>
  );
}

export function ProfilePageSkeleton() {
  return (
    <div className="velo-profile-skeleton" role="status" aria-busy="true" aria-label="Loading profile">
      <div className="velo-profile-skeleton-hero">
        <span className="velo-skel-avatar" style={{ width: 92, height: 92 }} />
        <span className="velo-skel-bar" style={{ width: 160, height: 20, borderRadius: 10 }} />
        <span className="velo-skel-bar" style={{ width: 110, height: 12, borderRadius: 8 }} />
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
