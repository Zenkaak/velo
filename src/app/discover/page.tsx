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
  const [viewMode, setViewMode] = useState<'deck' | 'grid'>('deck');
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

  const visibleMembers = useMemo(() => {
    const filtered = members.filter(
      person =>
        !likedIds.includes(person.id) &&
        !blockedIds.includes(person.id) &&
        !passedIds.includes(person.id) &&
        (!cityFilter.trim() || person.city.toLowerCase().includes(cityFilter.trim().toLowerCase()))
    );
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
  }, [members, likedIds, blockedIds, passedIds, cityFilter, sortOrder, pinnedId]);

  const topCard = visibleMembers[0] ?? null;
  const upcomingCards = visibleMembers.slice(1, 6);

  const like = useCallback(
    async (person: Member) => {
      if (!myProfile || busyId) return;
      setBusyId(person.id);
      setNotice('');
      setMatchedChat(null);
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
          setNotice(`You liked ${person.display_name}. If they like you too, you’ll match.`);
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
      setNotice('Rewound your last pass — free on VELO.');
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

  return (
    <div className="member-shell">
      <MemberNav />
      <main className="page-main">
        <div className="page-header">
          <div>
            <span className="eyebrow-line">Discovery</span>
            <h1>
              Meet someone <em>new.</em>
            </h1>
            <p className="page-lead">
              Complete profiles matched to your mutual preferences.
            </p>
          </div>

          <div className="discover-controls-row">
            <div className="view-mode-switch" role="tablist" aria-label="Discovery view mode">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'deck'}
                className={viewMode === 'deck' ? 'selected' : ''}
                onClick={() => setViewMode('deck')}
              >
                Card view
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'grid'}
                className={viewMode === 'grid' ? 'selected' : ''}
                onClick={() => setViewMode('grid')}
              >
                Grid view
              </button>
            </div>
            <div className="discover-control">
              <label htmlFor="city-filter">City</label>
              <input
                id="city-filter"
                value={cityFilter}
                onChange={event => setCityFilter(event.target.value)}
                placeholder="Filter by city…"
              />
            </div>
            <div className="discover-control">
              <label htmlFor="discover-sort">Arrange by</label>
              <select
                id="discover-sort"
                value={sortOrder}
                onChange={event => setSortOrder(event.target.value)}
              >
                <option value="recommended">Recommended</option>
                <option value="age-youngest">Age: youngest first</option>
                <option value="age-oldest">Age: oldest first</option>
                <option value="name">Name: A to Z</option>
              </select>
            </div>
            <span className="discover-count tabular-nums">
              {visibleMembers.length} {visibleMembers.length === 1 ? 'profile' : 'profiles'}
            </span>
          </div>
        </div>

        {matchedChat && (
          <div className="match-celebration-banner" role="status">
            <div>
              <strong>It’s a match with {matchedChat.name}!</strong>
              <span>You both liked each other — your private thread is open.</span>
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
          <p className="status-text">Finding compatible people near you…</p>
        ) : visibleMembers.length === 0 ? (
          <div className="empty-state">
            <h2>
              {cityFilter
                ? 'No one in that city just yet.'
                : 'You have seen everyone for now.'}
            </h2>
            <p>
              {cityFilter
                ? 'Try another city or clear the filter to see more people.'
                : 'Rewind your last pass for free or check your mutual matches.'}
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
              {(cityFilter || sortOrder !== 'recommended') && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setCityFilter('');
                    setSortOrder('recommended');
                  }}
                >
                  Reset discovery filters
                </button>
              )}
              {!cityFilter && members.length === 0 && (
                <Link className="btn-primary" href="/profile">
                  Review my profile ↗
                </Link>
              )}
            </div>
          </div>
        ) : viewMode === 'deck' && topCard ? (
          <div className={upcomingCards.length ? 'deck-workspace' : 'deck-workspace single-column'}>
            <article
              className="deck-split-card"
              key={topCard.id}
              style={{
                transform: `translate3d(${dragOffset}px, 0, 0) rotate(${dragOffset * 0.025}deg)`,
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
              <div className="deck-split-photo">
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
                  <span className="member-monogram">
                    {topCard.display_name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                {swipeStamp === 'like' && (
                  <span className="swipe-stamp swipe-stamp-like">LIKE</span>
                )}
                {swipeStamp === 'pass' && (
                  <span className="swipe-stamp swipe-stamp-pass">PASS</span>
                )}
              </div>

              <div className="deck-split-body">
                <div>
                  <div className="deck-body-top">
                    <div>
                      <span className="eyebrow-line">Compatible match</span>
                      <h2 className="tabular-nums">
                        {topCard.display_name}, {topCard.age}
                      </h2>
                      <div className="member-meta-line">
                        <span>{topCard.city}</span>
                        <span aria-hidden="true"> · </span>
                        <span>Mutual preferences</span>
                      </div>
                    </div>
                    <div className="deck-safety-links">
                      <button
                        type="button"
                        className="btn-text-action"
                        onClick={() => setReportingPerson(topCard)}
                      >
                        Report
                      </button>
                      <button
                        type="button"
                        className="btn-text-action"
                        onClick={() => setBlockingPerson(topCard)}
                      >
                        Block
                      </button>
                    </div>
                  </div>
                  <p className="deck-split-bio">
                    {topCard.bio || 'Still writing their introduction.'}
                  </p>
                </div>

                <div className="deck-split-footer">
                  <p className="deck-hint">Drag or press ← pass · Z rewind · → like</p>
                  <div className="deck-actions-inline">
                    <button
                      type="button"
                      className="circle-action circle-action-lg circle-pass"
                      onClick={() => void pass(topCard.id)}
                      disabled={busyId === topCard.id}
                      aria-label={`Pass on ${topCard.display_name}`}
                    >
                      ✕
                    </button>
                    <button
                      type="button"
                      className="circle-action circle-rewind"
                      onClick={() => void rewindLastPass()}
                      disabled={!sessionPassHistory.length || Boolean(busyId)}
                      aria-label="Rewind last pass"
                      title="Free rewind"
                    >
                      ↩
                    </button>
                    <button
                      type="button"
                      className="circle-action circle-action-lg circle-like"
                      onClick={() => void like(topCard)}
                      disabled={busyId === topCard.id}
                      aria-label={`Like ${topCard.display_name}`}
                    >
                      ♥
                    </button>
                  </div>
                </div>
              </div>
            </article>

            {upcomingCards.length > 0 && (
              <aside className="deck-queue" aria-label="Upcoming profiles">
                <div className="deck-queue-head">
                  <h3>Up next</h3>
                  <span className="tabular-nums">{visibleMembers.length - 1} waiting</span>
                </div>
                <div className="deck-queue-list">
                  {upcomingCards.map(person => (
                    <button
                      key={person.id}
                      type="button"
                      className="deck-queue-item"
                      onClick={() => setPinnedId(person.id)}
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

      <footer className="member-footer">
        <Link className="brand" href="/">
          VELO<span>.</span>
        </Link>
        <span>Meet people worth knowing.</span>
        <span>© {new Date().getFullYear()} VELO</span>
      </footer>
    </div>
  );
}
