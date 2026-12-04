'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import ReportDialog from '@/components/ReportDialog';

type Member = {
  id: string;
  display_name: string;
  age: number;
  gender: string | null;
  interested_in: string[];
  city: string;
  bio: string;
  avatar_url: string | null;
};

type MyProfile = {
  gender: string | null;
  interested_in: string[];
  is_complete: boolean;
};

type ExploreCategory = {
  id: string;
  title: string;
  subtitle: string;
  count: number;
  kind: 'all' | 'detailed' | 'under28' | '28plus' | 'city';
  cityValue?: string;
};

function preferenceForGender(gender: string | null) {
  if (gender === 'man') return 'men';
  if (gender === 'woman') return 'women';
  if (gender === 'non-binary') return 'non-binary';
  return '';
}

function isCompatible(me: MyProfile, person: Member) {
  const myPreferences = me.interested_in ?? [];
  const theirPreferences = person.interested_in ?? [];
  const iLikeThem =
    myPreferences.includes('everyone') || myPreferences.includes(preferenceForGender(person.gender));
  const theyLikeMe =
    theirPreferences.includes('everyone') || theirPreferences.includes(preferenceForGender(me.gender));
  return Boolean(iLikeThem && theyLikeMe);
}

function VerifiedBadge() {
  return (
    <span className="swipe-verified" title="Complete member profile">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2l2.4 2.1 3.1-.4.9 3 2.7 1.6-.6 3.1 1.6 2.7-2.1 2.4.4 3.1-3 .9-1.6 2.7-3.1-.6-2.7 1.6-2.4-2.1-3.1.4-.9-3-2.7-1.6.6-3.1L2 12l2.1-2.4-.4-3.1 3-.9 1.6-2.7 3.1.6L12 2zm-1.1 13.4l5.2-5.2-1.4-1.4-3.8 3.8-1.8-1.8-1.4 1.4 3.2 3.2z" />
      </svg>
    </span>
  );
}

export default function DiscoverPage() {
  const router = useRouter();
  const [members, setMembers] = useState<Member[]>([]);
  const [myProfile, setMyProfile] = useState<MyProfile | null>(null);
  const [likedIds, setLikedIds] = useState<string[]>([]);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [passedIds, setPassedIds] = useState<string[]>([]);
  const [sessionPassHistory, setSessionPassHistory] = useState<string[]>([]);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [cityFilter, setCityFilter] = useState('');
  const [sortOrder, setSortOrder] = useState('recommended');
  const [viewMode, setViewMode] = useState<'deck' | 'explore' | 'grid'>('deck');
  const [exploreTag, setExploreTag] = useState<ExploreCategory | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState('');
  const [matchedChat, setMatchedChat] = useState<{ matchId: string; name: string } | null>(null);
  const [error, setError] = useState('');
  const [reportingPerson, setReportingPerson] = useState<Member | null>(null);
  const [blockingPerson, setBlockingPerson] = useState<Member | null>(null);

  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const pointerStartX = useRef<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const supabase = createClient();
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();
      if (authError || !user) {
        router.replace('/auth');
        return;
      }

      const [mine, people, likes, blocks, passes] = await Promise.all([
        supabase.from('profiles').select('gender, interested_in, is_complete').eq('id', user.id).maybeSingle(),
        supabase
          .from('discover_profiles')
          .select('id, display_name, age, gender, interested_in, city, bio, avatar_url')
          .neq('id', user.id)
          .limit(100),
        supabase.from('likes').select('to_user').eq('from_user', user.id),
        supabase.from('user_blocks').select('blocked_id').eq('blocker_id', user.id),
        supabase.from('user_passes').select('passed_user_id').eq('user_id', user.id),
      ]);
      if (mine.error) throw mine.error;
      if (people.error) throw people.error;
      if (likes.error) throw likes.error;
      if (blocks.error) throw blocks.error;
      if (passes.error) throw passes.error;

      const me = mine.data as MyProfile | null;
      if (!me?.is_complete) {
        router.replace('/profile');
        return;
      }
      setMyProfile(me);
      setLikedIds((likes.data ?? []).map(row => row.to_user));
      setBlockedIds((blocks.data ?? []).map(row => row.blocked_id));
      setPassedIds((passes.data ?? []).map(row => row.passed_user_id));
      setMembers(((people.data ?? []) as Member[]).filter(person => isCompatible(me, person)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load people right now.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const activePool = useMemo(
    () =>
      members.filter(
        person =>
          !likedIds.includes(person.id) &&
          !blockedIds.includes(person.id) &&
          !passedIds.includes(person.id)
      ),
    [members, likedIds, blockedIds, passedIds]
  );

  const exploreCategories = useMemo<ExploreCategory[]>(() => {
    const detailed = activePool.filter(p => (p.bio ?? '').trim().length >= 40).length;
    const under28 = activePool.filter(p => p.age < 28).length;
    const age28Plus = activePool.filter(p => p.age >= 28).length;

    const cityCounts = new Map<string, number>();
    for (const person of activePool) {
      const city = person.city?.trim();
      if (city) cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1);
    }
    const topCities = [...cityCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);

    const list: ExploreCategory[] = [
      {
        id: 'all',
        title: 'For You',
        subtitle: 'All compatible profiles',
        count: activePool.length,
        kind: 'all',
      },
      {
        id: 'detailed',
        title: 'Thoughtful Bios',
        subtitle: 'Members with rich intros',
        count: detailed,
        kind: 'detailed',
      },
      {
        id: 'under28',
        title: 'Under 28',
        subtitle: 'Twenties & young adults',
        count: under28,
        kind: 'under28',
      },
      {
        id: '28plus',
        title: '28 & Over',
        subtitle: 'Established & intentional',
        count: age28Plus,
        kind: '28plus',
      },
      ...topCities.map(([city, count]) => ({
        id: `city-${city.toLowerCase()}`,
        title: city,
        subtitle: 'Local to this city',
        count,
        kind: 'city' as const,
        cityValue: city,
      })),
    ];
    return list.filter(cat => cat.kind === 'all' || cat.count > 0);
  }, [activePool]);

  const visibleMembers = useMemo(() => {
    const filtered = activePool.filter(person => {
      if (cityFilter.trim() && !person.city.toLowerCase().includes(cityFilter.trim().toLowerCase())) {
        return false;
      }
      if (exploreTag) {
        if (exploreTag.kind === 'detailed' && (person.bio ?? '').trim().length < 40) return false;
        if (exploreTag.kind === 'under28' && person.age >= 28) return false;
        if (exploreTag.kind === '28plus' && person.age < 28) return false;
        if (
          exploreTag.kind === 'city' &&
          exploreTag.cityValue &&
          person.city.toLowerCase() !== exploreTag.cityValue.toLowerCase()
        ) {
          return false;
        }
      }
      return true;
    });

    if (sortOrder === 'age-youngest') filtered.sort((a, b) => a.age - b.age);
    if (sortOrder === 'age-oldest') filtered.sort((a, b) => b.age - a.age);
    if (sortOrder === 'name') filtered.sort((a, b) => a.display_name.localeCompare(b.display_name));

    if (pinnedId) {
      const idx = filtered.findIndex(person => person.id === pinnedId);
      if (idx > 0) {
        const [chosen] = filtered.splice(idx, 1);
        filtered.unshift(chosen);
      }
    }
    return filtered;
  }, [activePool, cityFilter, exploreTag, sortOrder, pinnedId]);

  const topCard = visibleMembers[0] ?? null;
  const nextCard = visibleMembers[1] ?? null;
  const upcomingCards = visibleMembers.slice(1, 5);

  const like = useCallback(
    async (person: Member) => {
      if (!myProfile || busyId) return;
      setBusyId(person.id);
      setNotice('');
      setMatchedChat(null);
      setDetailsOpen(false);
      setDragOffset(0);
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          router.replace('/auth');
          return;
        }
        const { error: likeError } = await supabase
          .from('likes')
          .insert({ from_user: user.id, to_user: person.id });
        if (likeError && likeError.code !== '23505') throw likeError;

        const { data: reciprocal, error: reciprocalError } = await supabase
          .from('likes')
          .select('from_user')
          .eq('from_user', person.id)
          .eq('to_user', user.id)
          .maybeSingle();
        if (reciprocalError) throw reciprocalError;

        if (reciprocal) {
          const [first, second] = [user.id, person.id].sort();
          const { error: matchError } = await supabase
            .from('matches')
            .upsert({ user_one: first, user_two: second }, { onConflict: 'user_one,user_two', ignoreDuplicates: true });
          if (matchError) throw matchError;
          const { data: matchRow } = await supabase
            .from('matches')
            .select('id')
            .eq('user_one', first)
            .eq('user_two', second)
            .maybeSingle();
          if (matchRow?.id) {
            setMatchedChat({ matchId: String(matchRow.id), name: person.display_name });
          } else {
            setNotice(`It’s a match with ${person.display_name}! You both liked each other.`);
          }
        } else {
          setNotice(`Liked ${person.display_name}`);
        }
        setLikedIds(current => [...current, person.id]);
        if (pinnedId === person.id) setPinnedId(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not send your like. Please try again.');
      } finally {
        setBusyId('');
      }
    },
    [busyId, myProfile, pinnedId, router]
  );

  const pass = useCallback(
    async (id: string) => {
      if (busyId) return;
      setBusyId(id);
      setError('');
      setDetailsOpen(false);
      setDragOffset(0);
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          router.replace('/auth');
          return;
        }
        const { error: passError } = await supabase
          .from('user_passes')
          .upsert(
            { user_id: user.id, passed_user_id: id },
            { onConflict: 'user_id,passed_user_id', ignoreDuplicates: true }
          );
        if (passError) throw passError;
        setPassedIds(current => (current.includes(id) ? current : [...current, id]));
        setSessionPassHistory(current => (current.includes(id) ? current : [...current, id]));
        if (pinnedId === id) setPinnedId(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not save this decision. Please try again.');
      } finally {
        setBusyId('');
      }
    },
    [busyId, pinnedId, router]
  );

  const rewindLastPass = useCallback(async () => {
    if (!sessionPassHistory.length || busyId) return;
    const lastId = sessionPassHistory[sessionPassHistory.length - 1];
    setBusyId(lastId);
    setError('');
    setDetailsOpen(false);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      const { error: delError } = await supabase
        .from('user_passes')
        .delete()
        .eq('user_id', user.id)
        .eq('passed_user_id', lastId);
      if (delError) throw delError;
      setPassedIds(current => current.filter(id => id !== lastId));
      setSessionPassHistory(current => current.slice(0, -1));
      setPinnedId(lastId);
      setNotice('Rewound your last pass.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not rewind right now.');
    } finally {
      setBusyId('');
    }
  }, [busyId, router, sessionPassHistory]);

  useEffect(() => {
    if (viewMode !== 'deck' || loading || !topCard || reportingPerson || blockingPerson) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        void pass(topCard.id);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        void like(topCard);
      } else if (event.key.toLowerCase() === 'z' && sessionPassHistory.length) {
        event.preventDefault();
        void rewindLastPass();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [blockingPerson, like, loading, pass, reportingPerson, rewindLastPass, sessionPassHistory.length, topCard, viewMode]);

  async function confirmBlock(person: Member) {
    setBusyId(person.id);
    setError('');
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      const { error: blockError } = await supabase
        .from('user_blocks')
        .insert({ blocker_id: user.id, blocked_id: person.id });
      if (blockError && blockError.code !== '23505') throw blockError;
      setBlockedIds(current => [...current, person.id]);
      if (pinnedId === person.id) setPinnedId(null);
      setNotice(`${person.display_name} has been blocked.`);
      setBlockingPerson(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not block this member.');
    } finally {
      setBusyId('');
    }
  }

  async function submitReport(reason: string, details: string) {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.replace('/auth');
      throw new Error('Please sign in again.');
    }
    const { error: reportError } = await supabase.from('user_reports').insert({
      reporter_id: user.id,
      reported_id: reportingPerson?.id,
      reason,
      details: details.slice(0, 2000) || null,
    });
    if (reportError) throw reportError;
    setNotice('Thank you. Your report has been submitted for review.');
  }

  function onPointerDown(event: React.PointerEvent<HTMLElement>) {
    if ((event.target as HTMLElement).closest('button, a')) return;
    pointerStartX.current = event.clientX;
    setIsDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent<HTMLElement>) {
    if (pointerStartX.current === null) return;
    setDragOffset(event.clientX - pointerStartX.current);
  }

  function onPointerUp(person: Member) {
    if (pointerStartX.current === null) return;
    const delta = dragOffset;
    pointerStartX.current = null;
    setIsDragging(false);
    if (delta > 84) {
      void like(person);
    } else if (delta < -84) {
      void pass(person.id);
    } else {
      setDragOffset(0);
    }
  }

  const swipeStamp = dragOffset > 40 ? 'like' : dragOffset < -40 ? 'pass' : null;
  const isDarkStage = viewMode === 'deck';
  const hasFilters = Boolean(cityFilter.trim() || sortOrder !== 'recommended' || exploreTag);

  return (
    <div className={`member-shell${isDarkStage ? ' is-dark' : ''}`}>
      <MemberNav variant={isDarkStage ? 'dark' : 'light'} />
      <main className={isDarkStage ? 'swipe-main' : 'page-main'}>
        <div className="swipe-topbar">
          <div className="swipe-mode-pills" role="tablist" aria-label="Discovery modes">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'deck'}
              className={`swipe-mode-pill${viewMode === 'deck' ? ' active' : ''}`}
              onClick={() => setViewMode('deck')}
            >
              For You
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'explore'}
              className={`swipe-mode-pill${viewMode === 'explore' ? ' active' : ''}`}
              onClick={() => setViewMode('explore')}
            >
              Explore
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'grid'}
              className={`swipe-mode-pill${viewMode === 'grid' ? ' active' : ''}`}
              onClick={() => setViewMode('grid')}
            >
              Grid · {visibleMembers.length}
            </button>
          </div>

          <button
            type="button"
            className="swipe-filter-btn"
            aria-label="Toggle city and sort filters"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen(current => !current)}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="4" y1="6" x2="20" y2="6" />
              <line x1="8" y1="12" x2="16" y2="12" />
              <line x1="11" y1="18" x2="13" y2="18" />
            </svg>
            {hasFilters && <span className="swipe-filter-dot" aria-hidden="true" />}
          </button>
        </div>

        {filtersOpen && (
          <div className="swipe-filter-panel">
            <input
              id="city-filter"
              aria-label="Filter by city"
              value={cityFilter}
              onChange={event => setCityFilter(event.target.value)}
              placeholder="Filter city…"
            />
            <select
              id="discover-sort"
              aria-label="Sort profiles"
              value={sortOrder}
              onChange={event => setSortOrder(event.target.value)}
            >
              <option value="recommended">Recommended</option>
              <option value="age-youngest">Youngest first</option>
              <option value="age-oldest">Oldest first</option>
              <option value="name">Name A–Z</option>
            </select>
            {hasFilters && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setCityFilter('');
                  setSortOrder('recommended');
                  setExploreTag(null);
                }}
              >
                Reset
              </button>
            )}
          </div>
        )}

        {exploreTag && viewMode !== 'explore' && (
          <div>
            <button
              type="button"
              className="explore-active-bar"
              onClick={() => setExploreTag(null)}
            >
              <span>← {exploreTag.title}</span>
              <span>×</span>
            </button>
          </div>
        )}

        {matchedChat && (
          <div className="match-celebration-banner" role="status">
            <div>
              <strong>It’s a match with {matchedChat.name}!</strong>
              <span>Your private conversation is ready.</span>
            </div>
            <Link className="btn-light" href={`/messages/${matchedChat.matchId}`}>
              Message {matchedChat.name.split(' ')[0]} ↗
            </Link>
          </div>
        )}

        {notice && !matchedChat && (
          <p className="banner-notice" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="banner-error" role="alert">
            {error}
          </p>
        )}

        {loading ? (
          <p className="status-text">Finding compatible people…</p>
        ) : viewMode === 'explore' ? (
          <section aria-label="Explore categories">
            <div className="explore-header">
              <h1>Explore</h1>
              <p>Browse members by shared vibe, age range, or city.</p>
            </div>
            <div className="explore-grid">
              {exploreCategories.map(category => (
                <button
                  key={category.id}
                  type="button"
                  className="explore-tile"
                  onClick={() => {
                    setExploreTag(category.kind === 'all' ? null : category);
                    setViewMode('deck');
                  }}
                >
                  <div className="explore-tile-icon" aria-hidden="true">
                    {category.kind === 'city' ? (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                        <circle cx="12" cy="10" r="3" />
                      </svg>
                    ) : category.kind === 'detailed' ? (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                    ) : category.kind === 'all' ? (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
                      </svg>
                    ) : (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="9" />
                        <path d="M12 7v5l3 3" />
                      </svg>
                    )}
                  </div>
                  <div className="explore-tile-foot">
                    <div>
                      <strong>{category.title}</strong>
                      <span>{category.subtitle}</span>
                    </div>
                    <span className="explore-tile-count tabular-nums">{category.count}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        ) : visibleMembers.length === 0 ? (
          <div className="empty-state">
            <h2>
              {hasFilters ? 'No matches in this filter.' : 'You have seen everyone for now.'}
            </h2>
            <p>
              {hasFilters
                ? 'Clear your filters to return to the full discovery stack.'
                : 'Rewind your last pass for free or check your active matches.'}
            </p>
            <div className="card-action-row" style={{ justifyContent: 'center' }}>
              {sessionPassHistory.length > 0 && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void rewindLastPass()}
                >
                  ↩ Rewind last pass
                </button>
              )}
              {hasFilters && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setCityFilter('');
                    setSortOrder('recommended');
                    setExploreTag(null);
                  }}
                >
                  Reset filters
                </button>
              )}
              {!hasFilters && members.length === 0 && (
                <Link className="btn-primary" href="/profile">
                  Review my profile ↗
                </Link>
              )}
            </div>
          </div>
        ) : viewMode === 'deck' && topCard ? (
          <div className={upcomingCards.length ? 'swipe-stage-layout' : 'swipe-stage-layout single-column'}>
            <div className="swipe-deck-column">
              <div className="swipe-card-stack">
                {nextCard && nextCard.avatar_url && !brokenImages[nextCard.id] && (
                  <div className="swipe-card-behind" aria-hidden="true">
                    <img src={nextCard.avatar_url} alt="" referrerPolicy="no-referrer" />
                  </div>
                )}

                <article
                  className="swipe-card"
                  key={topCard.id}
                  style={{
                    transform: `translate3d(${dragOffset}px, ${Math.abs(dragOffset) * 0.05}px, 0) rotate(${dragOffset * 0.03}deg)`,
                    transition: isDragging
                      ? 'none'
                      : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
                    touchAction: 'pan-y',
                  }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={() => onPointerUp(topCard)}
                  onPointerCancel={() => onPointerUp(topCard)}
                >
                  {topCard.avatar_url && !brokenImages[topCard.id] ? (
                    <img
                      src={topCard.avatar_url}
                      alt={`${topCard.display_name} portrait`}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages(current => ({ ...current, [topCard.id]: true }))
                      }
                    />
                  ) : (
                    <span className="swipe-card-monogram">
                      {topCard.display_name.slice(0, 1).toUpperCase()}
                    </span>
                  )}

                  <div className="swipe-card-bars" aria-hidden="true">
                    <span className="active" />
                    <span />
                    <span />
                  </div>

                  {swipeStamp === 'like' && (
                    <span className="swipe-stamp swipe-stamp-like">LIKE</span>
                  )}
                  {swipeStamp === 'pass' && (
                    <span className="swipe-stamp swipe-stamp-pass">NOPE</span>
                  )}

                  <div className="swipe-card-scrim" />

                  <div className="swipe-card-overlay">
                    <div className="swipe-active-meta">
                      <span className="swipe-active-dot" aria-hidden="true" />
                      <span>Active · {topCard.city}</span>
                    </div>

                    <div className="swipe-name-row">
                      <div className="swipe-name-title">
                        <h2 className="tabular-nums">
                          {topCard.display_name} {topCard.age}
                        </h2>
                        <VerifiedBadge />
                      </div>
                      <button
                        type="button"
                        className="swipe-info-btn"
                        aria-label={detailsOpen ? 'Hide profile details' : 'Show profile details'}
                        aria-expanded={detailsOpen}
                        onClick={() => setDetailsOpen(current => !current)}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                          {detailsOpen ? (
                            <path d="M6 9l6 6 6-6" />
                          ) : (
                            <path d="M18 15l-6-6-6 6" />
                          )}
                        </svg>
                      </button>
                    </div>

                    {!detailsOpen ? (
                      <p className="swipe-bio-preview">
                        {topCard.bio || 'Ready to connect on VELO.'}
                      </p>
                    ) : (
                      <div className="swipe-details-sheet">
                        <p>{topCard.bio || 'Still writing their introduction.'}</p>
                        <div className="swipe-details-actions">
                          <button type="button" onClick={() => setReportingPerson(topCard)}>
                            Report member
                          </button>
                          <button type="button" onClick={() => setBlockingPerson(topCard)}>
                            Block member
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              </div>

              <div className="swipe-action-dock" aria-label="Profile decisions">
                <button
                  type="button"
                  className="dock-btn dock-btn-sm dock-btn-rewind"
                  onClick={() => void rewindLastPass()}
                  disabled={!sessionPassHistory.length || Boolean(busyId)}
                  aria-label="Rewind last pass"
                  title="Free rewind (Z)"
                >
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                    <path d="M3 7v6h6" />
                    <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
                  </svg>
                </button>

                <button
                  type="button"
                  className="dock-btn dock-btn-lg dock-btn-pass"
                  onClick={() => void pass(topCard.id)}
                  disabled={busyId === topCard.id}
                  aria-label={`Pass on ${topCard.display_name}`}
                  title="Pass (Left arrow)"
                >
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>

                <button
                  type="button"
                  className="dock-btn dock-btn-sm dock-btn-info"
                  onClick={() => setDetailsOpen(current => !current)}
                  aria-label="Toggle bio and safety options"
                  title="Details & safety"
                >
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 16v-4M12 8h.01" />
                  </svg>
                </button>

                <button
                  type="button"
                  className="dock-btn dock-btn-lg dock-btn-like"
                  onClick={() => void like(topCard)}
                  disabled={busyId === topCard.id}
                  aria-label={`Like ${topCard.display_name}`}
                  title="Like (Right arrow)"
                >
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                  </svg>
                </button>

                <button
                  type="button"
                  className="dock-btn dock-btn-sm dock-btn-grid"
                  onClick={() => setViewMode('grid')}
                  aria-label="Switch to grid view"
                  title="Grid browse"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <rect x="3" y="3" width="7" height="7" rx="1.5" />
                    <rect x="14" y="3" width="7" height="7" rx="1.5" />
                    <rect x="3" y="14" width="7" height="7" rx="1.5" />
                    <rect x="14" y="14" width="7" height="7" rx="1.5" />
                  </svg>
                </button>
              </div>
            </div>

            {upcomingCards.length > 0 && (
              <aside className="deck-queue" aria-label="Upcoming profiles">
                <div className="deck-queue-head">
                  <h3>Up next</h3>
                  <span className="tabular-nums">{visibleMembers.length - 1}</span>
                </div>
                <div className="deck-queue-list">
                  {upcomingCards.map(person => (
                    <button
                      key={person.id}
                      type="button"
                      className="deck-queue-item"
                      onClick={() => {
                        setPinnedId(person.id);
                        setDetailsOpen(false);
                      }}
                    >
                      <div className="deck-queue-thumb">
                        {person.avatar_url && !brokenImages[person.id] ? (
                          <img
                            src={person.avatar_url}
                            alt=""
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages(current => ({ ...current, [person.id]: true }))
                            }
                          />
                        ) : (
                          <span>{person.display_name.slice(0, 1).toUpperCase()}</span>
                        )}
                      </div>
                      <div className="deck-queue-meta">
                        <strong className="tabular-nums">
                          {person.display_name}, {person.age}
                        </strong>
                        <span>{person.city}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </aside>
            )}
          </div>
        ) : (
          <div className="member-grid">
            {visibleMembers.map(person => (
              <article className="member-card" key={person.id}>
                <div className="member-photo">
                  {person.avatar_url && !brokenImages[person.id] ? (
                    <img
                      src={person.avatar_url}
                      alt={`${person.display_name} portrait`}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages(current => ({ ...current, [person.id]: true }))
                      }
                    />
                  ) : (
                    <span className="member-monogram">
                      {person.display_name.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                </div>

                <div className="member-body">
                  <div className="member-card-head">
                    <h2 className="tabular-nums">
                      {person.display_name}, {person.age}
                    </h2>
                    <div className="member-meta-line">
                      <span>{person.city}</span>
                      <span aria-hidden="true"> · </span>
                      <span>Mutual preferences</span>
                    </div>
                  </div>
                  <p className="member-bio">
                    {person.bio || 'Still writing their introduction.'}
                  </p>
                  <div className="member-actions">
                    <div className="member-actions-left">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => void pass(person.id)}
                        disabled={busyId === person.id}
                      >
                        Pass
                      </button>
                      <button
                        type="button"
                        className="btn-text-action"
                        onClick={() => setReportingPerson(person)}
                      >
                        Report
                      </button>
                      <button
                        type="button"
                        className="btn-text-action"
                        onClick={() => setBlockingPerson(person)}
                      >
                        Block
                      </button>
                    </div>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => void like(person)}
                      disabled={busyId === person.id}
                    >
                      {busyId === person.id ? 'Sending…' : 'Like ♥'}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {reportingPerson && (
          <ReportDialog
            personName={reportingPerson.display_name}
            onClose={() => setReportingPerson(null)}
            onSubmit={submitReport}
          />
        )}

        {blockingPerson && (
          <div
            className="report-backdrop"
            role="presentation"
            onMouseDown={event => {
              if (event.target === event.currentTarget && !busyId) setBlockingPerson(null);
            }}
          >
            <section
              className="report-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="block-title"
            >
              <button
                className="report-close"
                type="button"
                onClick={() => setBlockingPerson(null)}
                disabled={Boolean(busyId)}
                aria-label="Close block confirmation"
              >
                ×
              </button>
              <span className="eyebrow-line">Trust &amp; Safety</span>
              <h2 id="block-title">Block {blockingPerson.display_name}?</h2>
              <p className="report-lead">
                They will be removed from your discovery feed and will not be able to match or
                message with you.
              </p>
              <div className="report-dialog-foot">
                <span />
                <div className="report-dialog-buttons">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setBlockingPerson(null)}
                    disabled={Boolean(busyId)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => void confirmBlock(blockingPerson)}
                    disabled={Boolean(busyId)}
                  >
                    {busyId ? 'Blocking…' : 'Block member'}
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
