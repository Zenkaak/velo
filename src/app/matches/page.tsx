'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import ReportDialog from '@/components/ReportDialog';
import MemberProfileModal, { type MemberProfileModalData } from '@/components/MemberProfileModal';
import { FriendsSheet, TierPerksSheet } from '@/components/SwipeExtrasModals';
import {
  DEFAULT_SETTINGS,
  FRIENDS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  normalizeSettings,
  readLocalArray,
  readLocalState,
  writeLocalState,
  type VeloFriend,
  type VeloSettingsState,
} from '@/lib/velo-local';
import { loadMemberSettings, saveMemberSettings } from '@/lib/member-settings';

type MatchRow = { id: string; user_one: string; user_two: string; created_at: string };
type Person = MemberProfileModalData & {
  age: number;
  city: string;
};
type MessageSummary = { match_id: string; sender_id: string; body: string; created_at: string };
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
  const [detailMatch, setDetailMatch] = useState<MatchCard | null>(null);
  const [reportingPerson, setReportingPerson] = useState<Person | null>(null);
  const [blockingPerson, setBlockingPerson] = useState<Person | null>(null);
  const [teamVeloOpen, setTeamVeloOpen] = useState(false);
  const [teamVeloDismissed, setTeamVeloDismissed] = useState(false);
  const [settings, setSettings] = useState<VeloSettingsState>(DEFAULT_SETTINGS);
  const [upgradeTierOpen, setUpgradeTierOpen] = useState(false);

  const likesUnlocked = settings.membershipTier === 'gold' || settings.membershipTier === 'platinum';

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

        const [inboxRes, memberSettings] = await Promise.all([
          supabase.rpc('get_matches_inbox'),
          loadMemberSettings(supabase, user.id).catch(() => null),
        ]);
        if (inboxRes.error) throw inboxRes.error;

        const loadedSettings = memberSettings?.settings
          ? normalizeSettings(memberSettings.settings)
          : normalizeSettings(readLocalState(SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS));
        setSettings(loadedSettings);

        const payload = (inboxRes.data ?? {}) as {
          friends?: VeloFriend[];
          pending_likes_count?: number;
          matches?: MatchCard[];
        };

        setFriends(
          Array.isArray(payload.friends) && payload.friends.length
            ? payload.friends
            : readLocalArray<VeloFriend>(FRIENDS_STORAGE_KEY, [])
        );
        setPendingLikesCount(Number(payload.pending_likes_count ?? 0));
        setMatches(payload.matches ?? []);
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
    let supabase: ReturnType<typeof createClient> | undefined;
    let channel: ReturnType<ReturnType<typeof createClient>['channel']> | undefined;
    let cancelled = false;
    try {
      supabase = createClient();
      const client = supabase;
      void client.auth.getSession().then(({ data: { session } }) => {
        const user = session?.user;
        if (!user || cancelled) return;
        channel = client
          .channel('matches-inbox-updates')
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => {
            void load(false);
          })
          .subscribe();
      });
    } catch {
      // Missing backend config is surfaced by load()
    }
    return () => {
      cancelled = true;
      if (supabase && channel) void supabase.removeChannel(channel);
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
      setDetailMatch(curr => (curr?.person.id === person.id ? null : curr));
      setNotice(`${person.display_name} has been blocked.`);
      setBlockingPerson(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not block this member.');
    } finally {
      setBusyBlock(false);
    }
  }

  function toggleMuteMatch(match: MatchCard) {
    const currentlyMuted =
      settings.mutedMatchIds.includes(match.id) || settings.mutedMatchIds.includes(match.person.id);
    const nextIds = currentlyMuted
      ? settings.mutedMatchIds.filter(id => id !== match.id && id !== match.person.id)
      : [...settings.mutedMatchIds, match.id];
    const nextSettings = { ...settings, mutedMatchIds: nextIds };
    setSettings(nextSettings);
    writeLocalState(SETTINGS_STORAGE_KEY, nextSettings);
    if (memberIdRef.current) {
      void saveMemberSettings(createClient(), memberIdRef.current, { settings: nextSettings }).catch(() => undefined);
    }
    setNotice(
      currentlyMuted
        ? `Unmuted notifications for ${match.person.display_name.split(' ')[0]}.`
        : `Muted notifications for ${match.person.display_name.split(' ')[0]}.`
    );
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
                  {likesUnlocked ? (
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
                  ) : (
                    <button
                      type="button"
                      className="new-match-tile"
                      style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer' }}
                      onClick={() => setUpgradeTierOpen(true)}
                    >
                      <div
                        className="new-match-avatar is-blurred"
                        style={{
                          position: 'relative',
                          background: 'linear-gradient(145deg, #fde68a 0%, #f59e0b 100%)',
                          color: '#7c2d12',
                        }}
                      >
                        <img src="/portraits/lady-1.jpg" alt="" />
                        <span
                          style={{
                            position: 'absolute',
                            inset: 0,
                            display: 'grid',
                            placeItems: 'center',
                            background: 'rgba(245, 158, 11, 0.25)',
                          }}
                        >
                          <svg width="28" height="28" viewBox="0 0 24 24" fill="#f59e0b" aria-hidden="true">
                            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                          </svg>
                        </span>
                      </div>
                      <strong className="tabular-nums">
                        {pendingLikesCount} {pendingLikesCount === 1 ? 'Like' : 'Likes'}
                      </strong>
                    </button>
                  )}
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

            {(newMatches.length > 0 || pendingLikesCount > 0) && (
              <section aria-label="New matches">
                <p className="matches-section-label tabular-nums">
                  New Matches{newMatches.length > 0 ? ` · ${newMatches.length}` : ''}
                </p>
                <div className="new-matches-strip">
                  {pendingLikesCount > 0 &&
                    (likesUnlocked ? (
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
                    ) : (
                      <button
                        type="button"
                        className="new-match-tile"
                        style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer' }}
                        onClick={() => setUpgradeTierOpen(true)}
                      >
                        <div
                          className="new-match-avatar is-blurred"
                          style={{
                            position: 'relative',
                            background: 'linear-gradient(145deg, #fde68a 0%, #f59e0b 100%)',
                            color: '#7c2d12',
                          }}
                        >
                          <img src="/portraits/lady-1.jpg" alt="" />
                          <span
                            style={{
                              position: 'absolute',
                              inset: 0,
                              display: 'grid',
                              placeItems: 'center',
                              background: 'rgba(245, 158, 11, 0.25)',
                            }}
                          >
                            <svg width="28" height="28" viewBox="0 0 24 24" fill="#f59e0b" aria-hidden="true">
                              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                            </svg>
                          </span>
                        </div>
                        <strong className="tabular-nums">
                          {pendingLikesCount} {pendingLikesCount === 1 ? 'Like' : 'Likes'}
                        </strong>
                      </button>
                    ))}
                  {newMatches.map(match => (
                    <div key={match.id} className="new-match-tile">
                      <Link href={`/messages/${match.id}`} className="new-match-avatar">
                        {match.person.avatar_url && !brokenImages[match.person.id] ? (
                          <Image unoptimized width={1200} height={1200}
                            src={match.person.avatar_url}
                            alt={`${match.person.display_name} portrait`}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages(current => ({ ...current, [match.person.id]: true }))
                            }
                          />
                        ) : (
                          <span>{match.person.display_name.slice(0, 1).toUpperCase()}</span>
                        )}
                      </Link>
                      <button
                        type="button"
                        className="name-detail-btn"
                        style={{ justifyContent: 'center' }}
                        onClick={() => setDetailMatch(match)}
                      >
                        <strong>{match.person.display_name.split(' ')[0]}</strong>
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section aria-label="Messages">
              <p className="matches-section-label tabular-nums">
                Messages · {conversations.length}
              </p>
              {!likesUnlocked && pendingLikesCount > 0 && !normalizedQuery && (
                <button
                  type="button"
                  className="team-velo-row"
                  style={{ width: '100%', maxWidth: '100%', minWidth: 0, overflow: 'hidden', textAlign: 'left', cursor: 'pointer', borderColor: '#fde68a' }}
                  onClick={() => setUpgradeTierOpen(true)}
                >
                  <span className="inbox-avatar" style={{ border: '2px solid #f59e0b', padding: 2, background: '#fef3c7' }}>
                    <span
                      style={{
                        width: '100%',
                        height: '100%',
                        borderRadius: '50%',
                        background: 'linear-gradient(145deg, #fde68a, #f59e0b)',
                        filter: 'blur(3px)',
                        display: 'block',
                      }}
                    />
                  </span>
                  <div className="inbox-copy">
                    <div className="inbox-title-row">
                      <span
                        style={{ width: 92, height: 14, borderRadius: 999, background: '#e5e7eb', display: 'inline-block' }}
                        aria-hidden="true"
                      />
                      <span className="likes-you-badge">Likes you</span>
                    </div>
                    <span className="inbox-snippet" style={{ display: 'block' }}>
                      {pendingLikesCount} {pendingLikesCount === 1 ? 'person' : 'people'} recently active, match now!
                    </span>
                  </div>
                </button>
              )}
              {!teamVeloDismissed && !normalizedQuery && (
                <div className="team-velo-row">
                  <button
                    type="button"
                    onClick={() => setTeamVeloOpen(true)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      flex: 1,
                      minWidth: 0,
                      border: 0,
                      background: 'transparent',
                      padding: 0,
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      className="inbox-avatar"
                      style={{
                        background: 'linear-gradient(135deg, #ff4458 0%, #d61f5a 100%)',
                        color: '#ffffff',
                        fontWeight: 800,
                        fontSize: 18,
                      }}
                    >
                      V
                    </span>
                    <div className="inbox-copy">
                      <div className="inbox-title-row">
                        <h2 style={{ fontSize: 15, margin: 0 }}>Team VELO</h2>
                        <span className="velo-free-badge" style={{ fontSize: 10, padding: '2px 7px' }}>
                          Tips
                        </span>
                      </div>
                      <span className="inbox-snippet" style={{ display: 'block' }}>
                        Welcome to VELO! Tap for 3 ways to turn matches into dates.
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    className="btn-text-action"
                    style={{ fontSize: 12, color: 'var(--ink-muted)' }}
                    onClick={() => setTeamVeloDismissed(true)}
                    aria-label="Dismiss Team VELO card"
                  >
                    Hide
                  </button>
                </div>
              )}
              {conversations.length > 0 ? (
                <div className="inbox-list">
                  {conversations.map(match => (
                    <article
                      className={match.unreadCount > 0 ? 'inbox-row unread' : 'inbox-row'}
                      key={match.id}
                    >
                      <div className="inbox-main-link">
                        <Link href={`/messages/${match.id}`} className="inbox-avatar">
                          {match.person.avatar_url && !brokenImages[match.person.id] ? (
                            <Image unoptimized width={1200} height={1200}
                              src={match.person.avatar_url}
                              alt={`${match.person.display_name} avatar`}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenImages(current => ({ ...current, [match.person.id]: true }))
                              }
                            />
                          ) : (
                            <span>{match.person.display_name.slice(0, 1).toUpperCase()}</span>
                          )}
                        </Link>
                        <div className="inbox-copy">
                          <div className="inbox-title-row">
                            <h2 className="tabular-nums">
                              <button
                                type="button"
                                className="name-detail-btn"
                                onClick={() => setDetailMatch(match)}
                              >
                                {match.person.display_name}, {match.person.age}
                              </button>
                            </h2>
                            <span className="inbox-city">{match.person.city}</span>
                          </div>
                          <Link href={`/messages/${match.id}`} className="inbox-snippet" style={{ display: 'block' }}>
                            {match.latestMessage
                              ? (match.latestMessage.sender_id === match.person.id ? '' : 'You: ') +
                                match.latestMessage.body
                              : 'Say hello'}
                          </Link>
                        </div>
                      </div>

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
                                  toggleMuteMatch(match);
                                }}
                              >
                                {settings.mutedMatchIds.includes(match.id) || settings.mutedMatchIds.includes(match.person.id)
                                  ? 'Unmute'
                                  : 'Mute'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setDetailMatch(match);
                                }}
                              >
                                View profile
                              </button>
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

        {detailMatch && (
          <MemberProfileModal
            member={detailMatch.person}
            onClose={() => setDetailMatch(null)}
            onMessage={() => {
              const id = detailMatch.id;
              setDetailMatch(null);
              router.push(`/messages/${id}`);
            }}
            onReport={() => {
              const p = detailMatch.person;
              setDetailMatch(null);
              setReportingPerson(p);
            }}
            onBlock={() => {
              const p = detailMatch.person;
              setDetailMatch(null);
              setBlockingPerson(p);
            }}
          />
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
        {teamVeloOpen && (
          <div
            className="report-backdrop"
            role="presentation"
            onMouseDown={event => {
              if (event.target === event.currentTarget) setTeamVeloOpen(false);
            }}
          >
            <section className="report-dialog" role="dialog" aria-modal="true" aria-label="Team VELO Tips">
              <button
                className="report-close"
                type="button"
                onClick={() => setTeamVeloOpen(false)}
                aria-label="Close Team VELO tips"
              >
                ×
              </button>
              <span className="eyebrow-line">Team VELO</span>
              <h2>Make your next match count</h2>
              <p className="report-lead">
                Great conversations start with genuine curiosity and clear intentions.
              </p>
              <div className="settings-menu-card" style={{ marginBottom: 16 }}>
                <div className="settings-menu-row">
                  <div>
                    <strong>1. Lead with something specific</strong>
                    <span>Mention a photo prompt, favorite artist, or coffee spot from their card.</span>
                  </div>
                </div>
                <div className="settings-menu-row">
                  <div>
                    <strong>2. Use First Impressions wisely</strong>
                    <span>Adding a short note gets up to 5x more replies than a plain swipe.</span>
                  </div>
                </div>
                <div className="settings-menu-row">
                  <div>
                    <strong>3. Add 4–6 clear photos</strong>
                    <span>Profiles with 6 photos see up to 2x more Likes on VELO.</span>
                  </div>
                </div>
              </div>
              <div className="report-dialog-foot">
                <span />
                <button type="button" className="btn-dark-pill" onClick={() => setTeamVeloOpen(false)}>
                  Got it
                </button>
              </div>
            </section>
          </div>
        )}
        {upgradeTierOpen && (
          <TierPerksSheet
            initialTier="gold"
            onConfirm={tier => {
              const nextSettings = { ...settings, membershipTier: tier };
              setSettings(nextSettings);
              writeLocalState(SETTINGS_STORAGE_KEY, nextSettings);
              if (memberIdRef.current) {
                void saveMemberSettings(createClient(), memberIdRef.current, { settings: nextSettings }).catch(() => undefined);
              }
              setNotice(`VELO ${tier.charAt(0).toUpperCase() + tier.slice(1)} unlocked! Your Likes are now visible.`);
            }}
            onClose={() => setUpgradeTierOpen(false)}
          />
        )}
      </main>
    </div>
  );
}
