'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import ReportDialog from '@/components/ReportDialog';
import { FriendsSheet } from '@/components/SwipeExtrasModals';
import { FRIENDS_STORAGE_KEY, readLocalArray, writeLocalState, type VeloFriend } from '@/lib/velo-local';
import { loadMemberSettings, saveMemberSettings } from '@/lib/member-settings';

type MatchRow = { id: string; user_one: string; user_two: string; created_at: string };
type Person = {
  id: string;
  display_name: string;
  age: number;
  city: string;
  avatar_url: string | null;
  bio: string | null;
};
type MessageSummary = { match_id: string; sender_id: string; body: string; created_at: string };
type ReadCursor = { match_id: string; last_read_at: string };
type MatchCard = MatchRow & { person: Person; latestMessage: MessageSummary | null; unreadCount: number };

export default function MatchesPage() {
  const router = useRouter();
  const [matches, setMatches] = useState<MatchCard[]>([]);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busyBlock, setBusyBlock] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [pendingLikesCount, setPendingLikesCount] = useState(0);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [friends, setFriends] = useState<VeloFriend[]>([]);
  const memberIdRef = useRef<string | null>(null);
  const [reportingPerson, setReportingPerson] = useState<Person | null>(null);
  const [blockingPerson, setBlockingPerson] = useState<Person | null>(null);

  const load = useCallback(
    async (showLoading = true) => {
      if (showLoading) setLoading(true);
      setError('');
      try {
        const supabase = createClient();
        const { data: { session }, error: authError } = await supabase.auth.getSession();
        const user = session?.user;
        if (authError || !user) {
          router.replace('/auth');
          return;
        }
        memberIdRef.current = user.id;
        const memberSettings = await loadMemberSettings(supabase, user.id);
        setFriends(memberSettings?.double_date_friends ?? readLocalArray<VeloFriend>(FRIENDS_STORAGE_KEY, []));
        if (!memberSettings) {
          await saveMemberSettings(supabase, user.id, { double_date_friends: readLocalArray<VeloFriend>(FRIENDS_STORAGE_KEY, []) });
        }

        const [matchesRes, incomingRes, outgoingRes, passesRes] = await Promise.all([
          supabase
            .from('matches')
            .select('id, user_one, user_two, created_at')
            .or(`user_one.eq.${user.id},user_two.eq.${user.id}`)
            .order('created_at', { ascending: false }),
          supabase.from('likes').select('from_user').eq('to_user', user.id),
          supabase.from('likes').select('to_user').eq('from_user', user.id),
          supabase.from('user_passes').select('passed_user_id').eq('user_id', user.id),
        ]);
        if (matchesRes.error) throw matchesRes.error;
        const outgoingSet = new Set((outgoingRes.data ?? []).map(r => r.to_user));
        const passedSet = new Set((passesRes.data ?? []).map(r => r.passed_user_id));
        const pendingIncoming = new Set(
          (incomingRes.data ?? [])
            .map(r => r.from_user)
            .filter(id => !outgoingSet.has(id) && !passedSet.has(id))
        );
        setPendingLikesCount(pendingIncoming.size);

        const matchRows = (matchesRes.data ?? []) as MatchRow[];
        if (!matchRows.length) {
          setMatches([]);
          return;
        }

        const otherIds = matchRows.map(row => (row.user_one === user.id ? row.user_two : row.user_one));
        const { data: people, error: peopleError } = await supabase
          .from('discover_profiles')
          .select('id, display_name, age, city, avatar_url, bio')
          .in('id', otherIds);
        if (peopleError) throw peopleError;

        const matchIds = matchRows.map(row => row.id);
        const [{ data: messageRows, error: messageError }, { data: readRows, error: readError }] =
          await Promise.all([
            supabase
              .from('messages')
              .select('match_id, sender_id, body, created_at')
              .in('match_id', matchIds)
              .order('created_at', { ascending: false }),
            supabase
              .from('conversation_reads')
              .select('match_id, last_read_at')
              .eq('user_id', user.id)
              .in('match_id', matchIds),
          ]);
        if (messageError) throw messageError;
        if (readError) throw readError;

        const byId = new Map(((people ?? []) as Person[]).map(person => [person.id, person]));
        const latestByMatch = new Map<string, MessageSummary>();
        const unreadByMatch = new Map<string, number>();
        const readByMatch = new Map(
          ((readRows ?? []) as ReadCursor[]).map(row => [row.match_id, row.last_read_at])
        );
        for (const message of (messageRows ?? []) as MessageSummary[]) {
          if (!latestByMatch.has(message.match_id)) latestByMatch.set(message.match_id, message);
          const lastRead = readByMatch.get(message.match_id);
          if (
            message.sender_id !== user.id &&
            (!lastRead || new Date(message.created_at) > new Date(lastRead))
          ) {
            unreadByMatch.set(message.match_id, (unreadByMatch.get(message.match_id) ?? 0) + 1);
          }
        }
        const cards = matchRows.flatMap(row => {
          const otherId = row.user_one === user.id ? row.user_two : row.user_one;
          const person = byId.get(otherId);
          return person
            ? [
                {
                  ...row,
                  person,
                  latestMessage: latestByMatch.get(row.id) ?? null,
                  unreadCount: unreadByMatch.get(row.id) ?? 0,
                },
              ]
            : [];
        });
        cards.sort(
          (a, b) =>
            new Date(b.latestMessage?.created_at ?? b.created_at).getTime() -
            new Date(a.latestMessage?.created_at ?? a.created_at).getTime()
        );
        setMatches(cards);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load your matches.');
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [router]
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!openMenuId) return;
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('.inbox-menu-wrap')) {
        setOpenMenuId(null);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpenMenuId(null);
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuId]);

  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let cancelled = false;
    void supabase.auth.getSession().then(({ data: { session } }) => {
      const user = session?.user;
      if (!user || cancelled) return;
      channel = supabase
        .channel('matches-inbox-updates')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => {
          void load(false);
        })
        .subscribe();
    });
    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [load]);

  async function confirmBlock(person: Person) {
    setBusyBlock(true);
    setError('');
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        router.replace('/auth');
        return;
      }
      const { error: blockError } = await supabase
        .from('user_blocks')
        .insert({ blocker_id: user.id, blocked_id: person.id });
      if (blockError && blockError.code !== '23505') throw blockError;
      setMatches(current => current.filter(match => match.person.id !== person.id));
      setNotice(`${person.display_name} has been blocked.`);
      setBlockingPerson(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not block this member.');
    } finally {
      setBusyBlock(false);
    }
  }

  async function submitReport(reason: string, details: string) {
    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();
    const user = session?.user;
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
    setNotice('Your report has been submitted for review.');
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredMatches = normalizedQuery
    ? matches.filter(
        match =>
          match.person.display_name.toLowerCase().includes(normalizedQuery) ||
          match.person.city.toLowerCase().includes(normalizedQuery) ||
          (match.latestMessage?.body.toLowerCase().includes(normalizedQuery) ?? false)
      )
    : matches;
  const newMatches = filteredMatches.filter(match => !match.latestMessage);
  const conversations = filteredMatches.filter(match => Boolean(match.latestMessage));

  return (
    <div className="member-shell">
      <MemberNav />
      <main className="page-main page-main-narrow">
        <div className="page-header" style={{ borderBottom: 0, paddingBottom: 4, marginBottom: 12 }}>
          <div>
            <h1>Chat</h1>
          </div>
          <div className="matches-header-actions">
            <button
              type="button"
              className="icon-plain-btn"
              aria-label="Safety Center"
              onClick={() => setSafetyOpen(true)}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
              </svg>
            </button>
            <button
              type="button"
              className="icon-plain-btn"
              aria-label="Double Date Friends"
              onClick={() => setFriendsOpen(true)}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
              </svg>
            </button>
          </div>
        </div>

        {error && (
          <p className="banner-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="banner-notice" role="status">
            {notice}
          </p>
        )}

        {loading ? (
          <p className="status-text">Loading matches…</p>
        ) : matches.length === 0 ? (
          <>
            <div className="matches-search-wrap">
              <span className="matches-search-icon" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </span>
              <input
                type="search"
                aria-label="Search matches"
                className="matches-search-input"
                value={searchQuery}
                onChange={event => setSearchQuery(event.target.value)}
                placeholder="Search 0 Matches"
              />
            </div>

            {pendingLikesCount > 0 && (
              <section aria-label="New matches">
                <p className="matches-section-label">New Matches</p>
                <div className="new-matches-strip">
                  <Link href="/notifications" className="new-match-tile">
                    <div
                      className="new-match-avatar"
                      style={{
                        background: 'linear-gradient(145deg, #fde68a 0%, #f59e0b 100%)',
                        color: '#7c2d12',
                      }}
                    >
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="#d97706" aria-hidden="true">
                        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                      </svg>
                    </div>
                    <strong className="tabular-nums">
                      {pendingLikesCount} {pendingLikesCount === 1 ? 'Like' : 'Likes'}
                    </strong>
                  </Link>
                </div>
              </section>
            )}

            <div className="empty-state" style={{ border: 0, background: 'transparent', paddingBlock: 28 }}>
              <div style={{ margin: '0 auto 14px', width: 112, height: 112, display: 'grid', placeItems: 'center' }} aria-hidden="true">
                <svg width="108" height="108" viewBox="0 0 120 120" fill="none">
                  <defs>
                    <linearGradient id="dice-top" x1="28" y1="18" x2="92" y2="54" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#60a5fa" />
                      <stop offset="100%" stopColor="#2563eb" />
                    </linearGradient>
                    <linearGradient id="dice-left" x1="22" y1="42" x2="60" y2="104" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#3b82f6" />
                      <stop offset="100%" stopColor="#1d4ed8" />
                    </linearGradient>
                    <linearGradient id="dice-right" x1="60" y1="42" x2="98" y2="102" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#1d4ed8" />
                      <stop offset="100%" stopColor="#1e3a8a" />
                    </linearGradient>
                  </defs>
                  <path d="M60 16 96 36 60 56 24 36 60 16Z" fill="url(#dice-top)" />
                  <path d="M24 36 60 56v46L24 82V36Z" fill="url(#dice-left)" />
                  <path d="M96 36 60 56v46l36-20V36Z" fill="url(#dice-right)" />
                  <path d="M60 32c1.2-1.4 3.4-1.2 4.3.3.8 1.4.2 3.2-1 4.4L60 39.5l-3.3-2.8c-1.2-1.2-1.8-3-1-4.4.9-1.5 3.1-1.7 4.3-.3Z" fill="#ffffff" />
                  <path d="M36 52c.9-1 2.5-.9 3.1.2.6 1 .1 2.3-.7 3.2L36 57.4l-2.4-2c-.8-.9-1.3-2.2-.7-3.2.6-1.1 2.2-1.2 3.1-.2Z" fill="#ffffff" />
                  <path d="M48 72c.9-1 2.5-.9 3.1.2.6 1 .1 2.3-.7 3.2L48 77.4l-2.4-2c-.8-.9-1.3-2.2-.7-3.2.6-1.1 2.2-1.2 3.1-.2Z" fill="#ffffff" />
                  <path d="M78 58c.9-1 2.5-.9 3.1.2.6 1 .1 2.3-.7 3.2L78 63.4l-2.4-2c-.8-.9-1.3-2.2-.7-3.2.6-1.1 2.2-1.2 3.1-.2Z" fill="#ffffff" />
                  <path d="M78 78c.9-1 2.5-.9 3.1.2.6 1 .1 2.3-.7 3.2L78 83.4l-2.4-2c-.8-.9-1.3-2.2-.7-3.2.6-1.1 2.2-1.2 3.1-.2Z" fill="#ffffff" />
                </svg>
              </div>
              <h2 style={{ fontSize: 24 }}>Get Swiping</h2>
              <p>
                When you match with other users they’ll appear here where you can send them a message.
              </p>
              <Link className="btn-dark-pill" href="/discover" style={{ maxWidth: 240, marginInline: 'auto' }}>
                Start Swiping
              </Link>
            </div>
          </>
        ) : (
          <>
            <div className="matches-search-wrap">
              <span className="matches-search-icon" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </span>
              <input
                type="search"
                aria-label="Search matches"
                className="matches-search-input"
                value={searchQuery}
                onChange={event => setSearchQuery(event.target.value)}
                placeholder={`Search ${matches.length} ${matches.length === 1 ? 'match' : 'matches'}…`}
              />
            </div>

            {newMatches.length > 0 && (
              <section aria-label="New matches">
                <p className="matches-section-label tabular-nums">
                  New Matches · {newMatches.length}
                </p>
                <div className="new-matches-strip">
                  {newMatches.map(match => (
                    <Link
                      key={match.id}
                      href={`/messages/${match.id}`}
                      className="new-match-tile"
                    >
                      <div className="new-match-avatar">
                        {match.person.avatar_url && !brokenImages[match.person.id] ? (
                          <img
                            src={match.person.avatar_url}
                            alt={`${match.person.display_name} portrait`}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages(current => ({ ...current, [match.person.id]: true }))
                            }
                          />
                        ) : (
                          <span>{match.person.display_name.slice(0, 1).toUpperCase()}</span>
                        )}
                      </div>
                      <strong>{match.person.display_name.split(' ')[0]}</strong>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            <section aria-label="Messages">
              <p className="matches-section-label tabular-nums">
                Messages · {conversations.length}
              </p>
              {conversations.length > 0 ? (
                <div className="inbox-list">
                  {conversations.map(match => (
                    <article
                      className={match.unreadCount > 0 ? 'inbox-row unread' : 'inbox-row'}
                      key={match.id}
                    >
                      <Link className="inbox-main-link" href={`/messages/${match.id}`}>
                        <div className="inbox-avatar">
                          {match.person.avatar_url && !brokenImages[match.person.id] ? (
                            <img
                              src={match.person.avatar_url}
                              alt={`${match.person.display_name} avatar`}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenImages(current => ({ ...current, [match.person.id]: true }))
                              }
                            />
                          ) : (
                            <span>{match.person.display_name.slice(0, 1).toUpperCase()}</span>
                          )}
                        </div>
                        <div className="inbox-copy">
                          <div className="inbox-title-row">
                            <h2 className="tabular-nums">
                              {match.person.display_name}, {match.person.age}
                            </h2>
                            <span className="inbox-city">{match.person.city}</span>
                          </div>
                          <p className="inbox-snippet">
                            {match.latestMessage
                              ? (match.latestMessage.sender_id === match.person.id ? '' : 'You: ') +
                                match.latestMessage.body
                              : 'Say hello'}
                          </p>
                        </div>
                      </Link>

                      <div className="inbox-right">
                        <div className="inbox-meta">
                          {match.latestMessage && (
                            <time className="tabular-nums">
                              {new Date(match.latestMessage.created_at).toLocaleDateString(
                                undefined,
                                {
                                  month: 'short',
                                  day: 'numeric',
                                }
                              )}
                            </time>
                          )}
                          {match.unreadCount > 0 && (
                            <span className="inbox-unread-count tabular-nums">
                              {match.unreadCount > 99 ? '99+' : match.unreadCount} new
                            </span>
                          )}
                        </div>
                        <div className="inbox-menu-wrap">
                          <button
                            type="button"
                            className="inbox-menu-btn"
                            aria-label={`Safety options for ${match.person.display_name}`}
                            aria-expanded={openMenuId === match.id}
                            onClick={() =>
                              setOpenMenuId(current => (current === match.id ? null : match.id))
                            }
                          >
                            ⋯
                          </button>
                          {openMenuId === match.id && (
                            <div className="inbox-popover">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setReportingPerson(match.person);
                                }}
                              >
                                Report
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setBlockingPerson(match.person);
                                }}
                              >
                                Block
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="surface-card">
                  <h2>{normalizedQuery ? 'No matching chats.' : 'Start a conversation.'}</h2>
                  <p>
                    {normalizedQuery
                      ? 'Try searching another name, city, or keyword.'
                      : 'Tap any new match above to send your first message.'}
                  </p>
                </div>
              )}
            </section>
          </>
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
              if (event.target === event.currentTarget && !busyBlock) setBlockingPerson(null);
            }}
          >
            <section
              className="report-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="match-block-title"
            >
              <button
                className="report-close"
                type="button"
                onClick={() => setBlockingPerson(null)}
                disabled={busyBlock}
                aria-label="Close block confirmation"
              >
                ×
              </button>
              <span className="eyebrow-line">Trust &amp; Safety</span>
              <h2 id="match-block-title">Block {blockingPerson.display_name}?</h2>
              <p className="report-lead">
                This will remove your match and prevent further messages between both accounts.
              </p>
              <div className="report-dialog-foot">
                <span />
                <div className="report-dialog-buttons">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setBlockingPerson(null)}
                    disabled={busyBlock}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => void confirmBlock(blockingPerson)}
                    disabled={busyBlock}
                  >
                    {busyBlock ? 'Blocking…' : 'Block member'}
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
        {safetyOpen && (
          <div
            className="report-backdrop"
            role="presentation"
            onMouseDown={event => {
              if (event.target === event.currentTarget) setSafetyOpen(false);
            }}
          >
            <section
              className="report-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="safety-center-title"
            >
              <button
                className="report-close"
                type="button"
                onClick={() => setSafetyOpen(false)}
                aria-label="Close Safety Center"
              >
                ×
              </button>
              <span className="eyebrow-line">VELO Safety Center</span>
              <h2 id="safety-center-title">Your conversations stay mutual</h2>
              <p className="report-lead">
                Only people you mutually match with can message you. Use the menu on any thread to report or block immediately.
              </p>
              <div className="settings-menu-card" style={{ marginBottom: 16 }}>
                <div className="settings-menu-row">
                  <div>
                    <strong>Instant Block</strong>
                    <span>Removes the match and stops all future messages immediately.</span>
                  </div>
                </div>
                <div className="settings-menu-row">
                  <div>
                    <strong>Moderation Review</strong>
                    <span>Every safety report is logged for human review.</span>
                  </div>
                </div>
              </div>
              <div className="report-dialog-foot">
                <span />
                <button type="button" className="btn-dark-pill" onClick={() => setSafetyOpen(false)}>
                  Got it
                </button>
              </div>
            </section>
          </div>
        )}
        {friendsOpen && (
          <FriendsSheet
            friends={friends}
            onAddFriend={friend => {
              const next = [...friends, friend].slice(0, 3);
              setFriends(next);
              writeLocalState(FRIENDS_STORAGE_KEY, next);
              if (memberIdRef.current) void saveMemberSettings(createClient(), memberIdRef.current, { double_date_friends: next }).catch(error => setError(error instanceof Error ? error.message : 'Could not save Double Date friends.'));
            }}
            onRemoveFriend={id => {
              const next = friends.filter(item => item.id !== id);
              setFriends(next);
              writeLocalState(FRIENDS_STORAGE_KEY, next);
              if (memberIdRef.current) void saveMemberSettings(createClient(), memberIdRef.current, { double_date_friends: next }).catch(error => setError(error instanceof Error ? error.message : 'Could not save Double Date friends.'));
            }}
            onClose={() => setFriendsOpen(false)}
          />
        )}
      </main>
    </div>
  );
}
