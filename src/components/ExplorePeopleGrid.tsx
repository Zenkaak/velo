'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import type { ExploreArtId } from '@/components/ExploreArtwork';
import { isSafeImageUrl } from '@/lib/velo-local';
import { isOptimizableImageUrl } from '@/lib/image-optimize';

export type ExplorePersonCardItem = {
  id: string;
  name: string;
  age: number;
  city: string;
  photoUrl: string | null;
  photoCount: number;
  activeLabel: string;
  isActiveNow: boolean;
  distanceLabel?: string | null;
  distanceKm?: number | null;
  teaser: string;
  verified?: boolean;
  boosted?: boolean;
  firstImpression?: string | null;
  replyBadge?: string | null;
  freeTonightLabel?: string | null;
};

type QuickFilter = 'all' | 'active' | 'nearby' | 'photos';

export function ExploreRadarLoader({
  avatarUrl,
  label = 'Finding people near you...',
}: {
  avatarUrl?: string | null;
  label?: string;
}) {
  const safeAvatar = isSafeImageUrl(avatarUrl) ? avatarUrl : null;
  return (
    <div className="exp-radar-wrap" role="status" aria-live="polite">
      <div className="exp-radar-rings">
        <span className="exp-radar-ring r1" aria-hidden="true" />
        <span className="exp-radar-ring r2" aria-hidden="true" />
        <div className="exp-radar-avatar">
          {safeAvatar ? (
            <Image unoptimized={!isOptimizableImageUrl(safeAvatar)} width={800} height={1000} src={safeAvatar} alt="" referrerPolicy="no-referrer" />
          ) : (
            <svg width="34" height="34" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12.3 2.2c.8 3.6-1.5 5.4-3.4 7.1A5.9 5.9 0 0 0 6.5 14a5.5 5.5 0 1 0 11 0c0-3.3-2-5.9-4.1-8.3-.4-.5-.8-1.9-1.1-3.5z" />
            </svg>
          )}
        </div>
      </div>
      <p className="exp-radar-text">{label}</p>
    </div>
  );
}

export function ExploreCategoryHeader({
  title,
  viewMode,
  onBack,
  onToggleView,
  onOpenBoost,
  onOpenPrefs,
  hasFilters = false,
  canRewind = false,
  onRewind,
}: {
  title: string;
  art?: ExploreArtId;
  totalCount?: number;
  activeNowCount?: number;
  viewMode: 'grid' | 'stack';
  onBack: () => void;
  onToggleView: (mode: 'grid' | 'stack') => void;
  onOpenBoost: () => void;
  onOpenPrefs: () => void;
  hasFilters?: boolean;
  canRewind?: boolean;
  onRewind?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function onDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  return (
    <header className="exp-sheet-topbar">
      <button
        type="button"
        className="exp-sheet-close"
        aria-label="Close category and return to Explore"
        onClick={onBack}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>

      <h1 className="exp-sheet-title">{title}</h1>

      <div className="exp-sheet-actions">
        <button
          type="button"
          className="exp-sheet-icon exp-sheet-boost"
          aria-label="Boost profile spotlight"
          title="Boost"
          onClick={onOpenBoost}
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
          </svg>
        </button>

        <div className="exp-sheet-menu-wrap" ref={menuRef}>
          <button
            type="button"
            className="exp-sheet-icon"
            aria-label="Category options and preferences"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(open => !open)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="5" cy="12" r="2" />
              <circle cx="12" cy="12" r="2" />
              <circle cx="19" cy="12" r="2" />
            </svg>
            {hasFilters && <span className="swipe-filter-dot" aria-hidden="true" />}
          </button>

          {menuOpen && (
            <div className="exp-sheet-popover" role="menu" aria-label="Category options">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenPrefs();
                }}
              >
                My Preferences{hasFilters ? ' · Active' : ''}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleView(viewMode === 'stack' ? 'grid' : 'stack');
                }}
              >
                {viewMode === 'stack' ? 'Browse as Grid' : 'Swipe Card Stack'}
              </button>
              {canRewind && onRewind && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onRewind();
                  }}
                >
                  Rewind last pass
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onBack();
                }}
              >
                Back to Explore
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export default function ExplorePeopleGrid({
  items,
  categoryTitle,
  showQuickFilters = true,
  loading = false,
  busyId = '',
  brokenImages,
  onImageError,
  onOpenProfile,
  onPass,
  onLike,
  onPriorityLike,
  onResetEmpty,
  onBrowseCategories,
}: {
  items: ExplorePersonCardItem[];
  categoryTitle?: string;
  showQuickFilters?: boolean;
  loading?: boolean;
  busyId?: string;
  brokenImages: Record<string, boolean>;
  onImageError: (id: string) => void;
  onOpenProfile: (id: string) => void;
  onPass: (id: string) => void;
  onLike: (id: string) => void;
  onPriorityLike?: (id: string) => void;
  onResetEmpty?: () => void;
  onBrowseCategories?: () => void;
}) {
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');

  const counts = useMemo(() => {
    const active = items.filter(i => i.isActiveNow).length;
    const nearby = items.filter(i => typeof i.distanceKm === 'number' && i.distanceKm <= 25).length;
    const photos = items.filter(i => i.photoCount >= 2).length;
    return { all: items.length, active, nearby, photos };
  }, [items]);

  const filtered = useMemo(() => {
    if (quickFilter === 'active') return items.filter(i => i.isActiveNow);
    if (quickFilter === 'nearby') {
      return [...items]
        .filter(i => typeof i.distanceKm !== 'number' || i.distanceKm <= 25)
        .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    }
    if (quickFilter === 'photos') return items.filter(i => i.photoCount >= 2);
    return items;
  }, [items, quickFilter]);

  if (loading) {
    return (
      <div className="exp-people-grid" aria-busy="true" aria-label="Loading people">
        {[0, 1, 2, 3, 4, 5].map(idx => (
          <div key={idx} className="exp-person-skeleton" />
        ))}
      </div>
    );
  }

  return (
    <div className="exp-people-section">
      {showQuickFilters && items.length > 0 && (
        <div className="exp-quick-filters" role="tablist" aria-label="Quick filters">
          {(
            [
              { id: 'all', label: `All`, count: counts.all },
              { id: 'active', label: 'Active now', count: counts.active },
              { id: 'nearby', label: 'Nearby', count: counts.nearby },
              { id: 'photos', label: 'Multi-photo', count: counts.photos },
            ] as const
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={quickFilter === tab.id}
              className={`exp-filter-tab${quickFilter === tab.id ? ' active' : ''}`}
              onClick={() => setQuickFilter(tab.id)}
            >
              <span>{tab.label}</span>
              {tab.count > 0 && <span className="exp-filter-count tabular-nums">{tab.count}</span>}
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="empty-state" style={{ marginTop: 12 }}>
          <h2>
            {quickFilter !== 'all'
              ? 'No one matches this quick filter'
              : categoryTitle
                ? `You've seen everyone in ${categoryTitle}`
                : 'No profiles in this view'}
          </h2>
          <p>
            {quickFilter !== 'all'
              ? 'Switch back to All to browse everyone available in this category.'
              : 'Explore another vibe or refresh your filters to discover more members.'}
          </p>
          <div className="card-action-row" style={{ justifyContent: 'center' }}>
            {quickFilter !== 'all' ? (
              <button type="button" className="btn-primary" onClick={() => setQuickFilter('all')}>
                Show all ({items.length})
              </button>
            ) : (
              <>
                {onResetEmpty && (
                  <button type="button" className="btn-primary" onClick={onResetEmpty}>
                    Reset category
                  </button>
                )}
                {onBrowseCategories && (
                  <button type="button" className="btn-secondary" onClick={onBrowseCategories}>
                    Browse Explore
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="exp-people-grid">
          {filtered.map(person => {
            const hasPhoto = isSafeImageUrl(person.photoUrl) && !brokenImages[person.id];
            const firstName = person.name.split(' ')[0] || person.name;
            const segmentCount = Math.min(Math.max(person.photoCount, 1), 5);
            const metaParts = [person.city, person.distanceLabel || person.activeLabel].filter(Boolean);
            return (
              <article
                key={person.id}
                className="exp-person-card"
                tabIndex={0}
                role="group"
                aria-label={`${person.name}, ${person.age}. Tap to view profile.`}
                onClick={event => {
                  if ((event.target as HTMLElement).closest('button, a')) return;
                  onOpenProfile(person.id);
                }}
                onKeyDown={event => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onOpenProfile(person.id);
                  }
                }}
              >
                <div className="exp-person-media">
                  {hasPhoto ? (
                    <Image unoptimized={!isOptimizableImageUrl(person.photoUrl!)} width={800} height={1000}
                      src={person.photoUrl!}
                      alt={`${person.name}, ${person.age}`}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() => onImageError(person.id)}
                    />
                  ) : (
                    <div className="exp-person-fallback" aria-hidden="true">
                      <span>{(person.name.slice(0, 1) || 'V').toUpperCase()}</span>
                    </div>
                  )}

                  {segmentCount > 1 && (
                    <div className="exp-photo-bars" aria-hidden="true">
                      {Array.from({ length: segmentCount }).map((_, idx) => (
                        <span key={idx} className={idx === 0 ? 'active' : ''} />
                      ))}
                    </div>
                  )}

                  <div className="exp-person-top-meta">
                    {person.freeTonightLabel ? (
                      <span className="exp-live-tag v4-exp-irl-tag">
                        <span className="exp-live-dot" aria-hidden="true" />
                        {person.freeTonightLabel}
                      </span>
                    ) : person.isActiveNow ? (
                      <span className="exp-live-tag">
                        <span className="exp-live-dot" aria-hidden="true" />
                        Active{person.replyBadge ? ` · ${person.replyBadge}` : ''}
                      </span>
                    ) : person.replyBadge ? (
                      <span className="exp-live-tag">{person.replyBadge}</span>
                    ) : (
                      <span />
                    )}
                    {person.photoCount > 1 && (
                      <span className="exp-photo-count tabular-nums" aria-label={`${person.photoCount} photos`}>
                        {person.photoCount}
                      </span>
                    )}
                  </div>

                  <div className="exp-person-scrim" aria-hidden="true" />

                  <div className="exp-person-overlay">
                    <button
                      type="button"
                      className="exp-person-identity"
                      onClick={() => onOpenProfile(person.id)}
                    >
                      <div className="exp-person-name-line">
                        <h2 className="tabular-nums">
                          {person.name} <span className="exp-person-age">{person.age}</span>
                        </h2>
                        {person.verified && (
                          <span className="exp-verified" aria-label="Verified profile">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                              <path d="M12 2 14.9 4.2l3.6-.3 1.2 3.4 3.1 1.9-.9 3.5 1.8 3.2-2.6 2.5-.1 3.6-3.5.7L15.6 24 12 22.5 8.4 24l-1.9-3.1-3.5-.7-.1-3.6L.3 14.1l1.8-3.2-.9-3.5 3.1-1.9 1.2-3.4 3.6.3L12 2zm-1.1 13.7 5.3-5.3-1.4-1.4-3.9 3.9-1.9-1.9-1.4 1.4 3.3 3.3z" />
                            </svg>
                          </span>
                        )}
                      </div>
                      <p className="exp-person-meta">
                        {metaParts.map((part, idx) => (
                          <span key={`${part}-${idx}`}>
                            {idx > 0 && <span aria-hidden="true"> · </span>}
                            {part}
                          </span>
                        ))}
                      </p>
                      {person.teaser && (
                        <p className="exp-person-teaser">{person.teaser}</p>
                      )}
                    </button>

                    <div className="exp-person-actions" aria-label={`Actions for ${firstName}`}>
                      <button
                        type="button"
                        className="exp-act-btn exp-act-pass"
                        disabled={busyId === person.id}
                        aria-label={`Pass on ${person.name}`}
                        title="Pass"
                        onClick={() => onPass(person.id)}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
                          <path d="M18 6 6 18M6 6l12 12" />
                        </svg>
                      </button>

                      {onPriorityLike && (
                        <button
                          type="button"
                          className="exp-act-btn exp-act-star"
                          disabled={busyId === person.id}
                          aria-label={`Super Like ${person.name}`}
                          title="Super Like · VELO Gold"
                          onClick={() => onPriorityLike(person.id)}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                          </svg>
                        </button>
                      )}

                      <button
                        type="button"
                        className="exp-act-btn exp-act-like"
                        disabled={busyId === person.id}
                        aria-label={`Like ${person.name}`}
                        title="Like"
                        onClick={() => onLike(person.id)}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
