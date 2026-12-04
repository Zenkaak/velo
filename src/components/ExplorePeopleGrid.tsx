'use client';

import { useMemo, useState } from 'react';
import { ExploreCategorySvg, type ExploreArtId } from '@/components/ExploreArtwork';
import { isSafeImageUrl } from '@/lib/velo-local';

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
};

type QuickFilter = 'all' | 'active' | 'nearby' | 'photos';

export function ExploreCategoryHeader({
  title,
  art,
  totalCount,
  activeNowCount,
  viewMode,
  onBack,
  onToggleView,
  onOpenBoost,
  onOpenPrefs,
  hasFilters = false,
}: {
  title: string;
  art?: ExploreArtId;
  totalCount: number;
  activeNowCount: number;
  viewMode: 'grid' | 'stack';
  onBack: () => void;
  onToggleView: (mode: 'grid' | 'stack') => void;
  onOpenBoost: () => void;
  onOpenPrefs: () => void;
  hasFilters?: boolean;
}) {
  return (
    <header className="exp-hero-bar">
      <div className="exp-hero-left">
        <button
          type="button"
          className="exp-back-btn"
          aria-label="Back to Explore categories"
          onClick={onBack}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
        {art && (
          <div className="exp-hero-art" aria-hidden="true">
            <ExploreCategorySvg art={art} />
          </div>
        )}
        <div className="exp-hero-copy">
          <h1>{title}</h1>
          <p className="exp-hero-meta tabular-nums">
            <span>{totalCount} {totalCount === 1 ? 'person' : 'people'}</span>
            {activeNowCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{activeNowCount} active now</span>
              </>
            )}
          </p>
        </div>
      </div>

      <div className="exp-hero-controls">
        <div className="exp-view-switch" role="tablist" aria-label="View mode">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'grid'}
            className={viewMode === 'grid' ? 'active' : ''}
            onClick={() => onToggleView('grid')}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
            </svg>
            <span>Grid</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'stack'}
            className={viewMode === 'stack' ? 'active' : ''}
            onClick={() => onToggleView('stack')}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <rect x="5" y="4" width="14" height="16" rx="2.5" />
              <path d="M9 2h6" />
            </svg>
            <span>Stack</span>
          </button>
        </div>

        <button
          type="button"
          className="exp-icon-btn exp-boost-btn"
          aria-label="Boost profile spotlight"
          title="Boost"
          onClick={onOpenBoost}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
          </svg>
        </button>

        <button
          type="button"
          className="exp-icon-btn"
          aria-label="Open My Preferences"
          title="Preferences"
          onClick={onOpenPrefs}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <line x1="4" y1="6" x2="20" y2="6" />
            <circle cx="9" cy="6" r="2" fill="currentColor" />
            <line x1="4" y1="12" x2="20" y2="12" />
            <circle cx="15" cy="12" r="2" fill="currentColor" />
            <line x1="4" y1="18" x2="20" y2="18" />
            <circle cx="10" cy="18" r="2" fill="currentColor" />
          </svg>
          {hasFilters && <span className="swipe-filter-dot" aria-hidden="true" />}
        </button>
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
                    <img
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
                    {person.isActiveNow ? (
                      <span className="exp-live-tag">
                        <span className="exp-live-dot" aria-hidden="true" />
                        Active
                      </span>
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
                          aria-label={`Priority like ${person.name}`}
                          title="Priority like"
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
