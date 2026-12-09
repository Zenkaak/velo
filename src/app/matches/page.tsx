'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import type { MemberProfileModalData } from '@/components/MemberProfileModal';
import type { DoubleDateCrewData } from '@/components/SwipeExtrasModals';

const ReportDialog = dynamic(() => import('@/components/ReportDialog'), { ssr: false });
const MemberProfileModal = dynamic(() => import('@/components/MemberProfileModal'), { ssr: false });
const FriendsSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.FriendsSheet), { ssr: false });
const TierPerksSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.TierPerksSheet), { ssr: false });
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  type VeloFriend,
  type VeloSettingsState,
} from '@/lib/velo-local';
import { formatChatMessagePreview } from '@/lib/chat-media';
import { loadMemberSettings, patchMemberSettings, saveMemberSettings } from '@/lib/member-settings';
import { VeloMark } from '@/components/VeloLogo';
import { isOptimizableImageUrl } from '@/lib/image-optimize';
import { isUserOnline, useOnlineUsers } from '@/lib/presence';

type MatchRow = { id: string; user_one: string; user_two: string; created_at: string };
type Person = MemberProfileModalData & {
  age: number;
  city: string;
};
type MessageSummary = { match_id: string; sender_id: string; body: string; created_at: string };
type ReactionSummary = { message_id: string; user_id: string; reaction: string; created_at: string };
type MatchCard = MatchRow & {
  person: Person;
  latestMessage: MessageSummary | null;
  latestReaction?: ReactionSummary | null;
  unreadCount: number;
};

function formatInboxMessageBody(body: string): string {
  return formatChatMessagePreview(body);
}

export default function MatchesPage() {
  const router = useRouter();
  const [matches, setMatches] = useState<MatchCard[]>([]);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const onlineUsers = useOnlineUsers();
  const [busyBlock, setBusyBlock] = useState(false);
  const [busyUnmatch, setBusyUnmatch] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [pendingLikesCount, setPendingLikesCount] = useState(0);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [friends, setFriends] = useState<VeloFriend[]>([]);
  const [doubleDateCrew, setDoubleDateCrew] = useState<DoubleDateCrewData | null>(null);
  const memberIdRef = useRef<string | null>(null);
  const crewInviteProcessedRef = useRef(false);
  const [detailMatch, setDetailMatch] = useState<MatchCard | null>(null);
  const [reportingPerson, setReportingPerson] = useState<Person | null>(null);
  const [blockingPerson, setBlockingPerson] = useState<Person | null>(null);
  const [unmatchingMatch, setUnmatchingMatch] = useState<MatchCard | null>(null);
  const [settings, setSettings] = useState<VeloSettingsState>(DEFAULT_SETTINGS);
  const [verifiedTier, setVerifiedTier] = useState<'free' | 'plus' | 'gold' | 'platinum'>('free');
  const [upgradeTierOpen, setUpgradeTierOpen] = useState(false);
  const [quietOpen, setQuietOpen] = useState(false);
  const [nowMs] = useState(() => Date.now());

  const likesUnlocked = verifiedTier === 'gold' || verifiedTier === 'platinum';

  const refreshCrew = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data, error: crewErr } = await supabase.rpc('get_my_double_date_crew');
      if (!crewErr) {
        setDoubleDateCrew((data ?? null) as DoubleDateCrewData | null);
      }
    } catch {
      // Non-critical crew refresh failure
    }
  }, []);

  const load = useCallback(
    async (showLoading = true) => {
      if (showLoading) setLoading(true);
      setError('');
      try {
        const supabase = createClient();
        const inviteToken =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('crewInvite')?.trim() || ''
            : '';

        const { data: { session }, error: authError } = await supabase.auth.getSession();
        const user = session?.user;
        if (authError || !user) {
          if (inviteToken) {
            router.replace(`/auth?next=${encodeURIComponent(`/matches?crewInvite=${inviteToken}`)}`);
          } else {
            router.replace('/auth');
          }
          return;
        }
        memberIdRef.current = user.id;

        if (inviteToken && !crewInviteProcessedRef.current) {
          crewInviteProcessedRef.current = true;
          const { data: joinData, error: joinError } = await supabase.rpc('accept_double_date_invite', {
            p_token: inviteToken,
          });
          if (typeof window !== 'undefined') {
            window.history.replaceState({}, '', '/matches');
          }
          if (joinError) {
            setError(joinError.message || 'Could not join Double Date crew.');
          } else {
            const joined = joinData as { already_member?: boolean; owner_name?: string } | null;
            setNotice(
              joined?.already_member
                ? 'You are already in this Double Date crew.'
                : `Joined ${joined?.owner_name || 'your friend'}’s Double Date crew!`
            );
            setFriendsOpen(true);
          }
        }

        const [inboxRes, memberSettings, tierRes, crewRes] = await Promise.all([
          supabase.rpc('get_matches_inbox'),
          loadMemberSettings(supabase, user.id).catch(() => null),
          supabase.rpc('get_my_membership_tier'),
          Promise.resolve(supabase.rpc('get_my_double_date_crew')).catch(() => ({ data: null, error: true })),
        ]);
        if (inboxRes.error) throw inboxRes.error;

        if (memberSettings?.settings) {
          setSettings(normalizeSettings(memberSettings.settings));
        }
        if (!tierRes.error) setVerifiedTier(tierRes.data === 'gold' || tierRes.data === 'platinum' ? tierRes.data : 'free');
        if (!crewRes.error) {
          setDoubleDateCrew((crewRes.data ?? null) as DoubleDateCrewData | null);
        }

        const payload = (inboxRes.data ?? {}) as {
          friends?: VeloFriend[];
          pending_likes_count?: number;
          matches?: MatchCard[];
        };

        setFriends(
          Array.isArray(payload.friends)
            ? payload.friends
            : Array.isArray(memberSettings?.double_date_friends)
            ? memberSettings.double_date_friends
            : []
        );
        setPendingLikesCount(Number(payload.pending_likes_count ?? 0));
        setMatches(payload.matches ?? []);
      } catch (e) {
        if (showLoading) {
          setError(e instanceof Error ? e.message : 'Could not load your matches.');
        }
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
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        void load(false);
        void refreshCrew();
      }
    };
    const onOnline = () => {
      void load(false);
      void refreshCrew();
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('online', onOnline);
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
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'double_date_messages' }, () => {
            void refreshCrew();
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, () => {
            void load(false);
          })
          .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'matches' }, () => {
            void load(false);
          })
          .subscribe();
      });
    } catch {
      // Missing backend config is surfaced by load()
    }
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('online', onOnline);
      if (supabase && channel) void supabase.removeChannel(channel);
    };
  }, [load, refreshCrew]);

  async function confirmUnmatch(match: MatchCard) {
    setBusyUnmatch(true);
    setError('');
    try {
      const supabase = createClient();
      const { error: unmatchError } = await supabase.rpc('unmatch_member', {
        p_match_id: match.id,
      });
      if (unmatchError) throw unmatchError;
      setMatches(current => current.filter(item => item.id !== match.id));
      setDetailMatch(curr => (curr?.id === match.id ? null : curr));
      setNotice(`Unmatched ${match.person.display_name.split(' ')[0]}.`);
      setUnmatchingMatch(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not unmatch this member.');
    } finally {
      setBusyUnmatch(false);
    }
  }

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
    const prevSettings = settings;
    if (memberIdRef.current) {
      void patchMemberSettings(createClient(), memberIdRef.current, {
        settings: { mutedMatchIds: nextIds },
      })
        .then(row => {
          if (row.settings) setSettings(normalizeSettings(row.settings));
        })
        .catch(err => {
          setSettings(prevSettings);
          setError(err instanceof Error ? err.message : 'Could not update mute setting.');
        });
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
  const quietHours = settings.autoArchiveHours === 168 ? 168 : settings.autoArchiveHours === 48 ? 48 : 72;
  const quietThresholdMs = quietHours * 60 * 60 * 1000;
  const fortyEightHoursMs = 48 * 60 * 60 * 1000;
  const isQuietThread = (match: MatchCard) => {
    if (!settings.autoArchiveSilentChats || Boolean(normalizedQuery) || match.unreadCount > 0) {
      return false;
    }
    const ts = match.latestMessage?.created_at
      ? new Date(match.latestMessage.created_at).getTime()
      : 0;
    return ts > 0 && nowMs - ts >= quietThresholdMs;
  };
  const quietConversations = conversations.filter(isQuietThread);
  const activeConversations = conversations.filter(match => !isQuietThread(match));
  const recentActiveThreadCount = matches.filter(match => {
    const ts = match.latestMessage?.created_at ? new Date(match.latestMessage.created_at).getTime() : 0;
    const baseTs = ts || new Date(match.created_at).getTime();
    return baseTs > 0 && nowMs - baseTs < 7 * 24 * 60 * 60 * 1000;
  }).length;

  const placeholderSlots = Math.max(0, 3 - newMatches.length);

  function renderConversationRow(match: MatchCard) {
    const sentByMe = Boolean(
      match.latestMessage && match.latestMessage.sender_id !== match.person.id
    );
    const firstName = match.person.display_name.split(' ')[0] || match.person.display_name;
    const reactionTs = match.latestReaction?.created_at
      ? new Date(match.latestReaction.created_at).getTime()
      : 0;
    const msgTs = match.latestMessage?.created_at
      ? new Date(match.latestMessage.created_at).getTime()
      : 0;
    const showReactionPreview = Boolean(match.latestReaction && reactionTs >= msgTs);
    const reactionPreviewText =
      match.latestReaction?.user_id === memberIdRef.current
        ? 'You liked a message'
        : `${firstName} liked your message`;
    const previewText = showReactionPreview
      ? reactionPreviewText
      : match.latestMessage?.body
        ? formatInboxMessageBody(match.latestMessage.body)
        : 'Say hello';
    const partnerOnline = isUserOnline(
      match.person.last_active_at,
      onlineUsers.has(match.person.id),
      nowMs
    );
    return (
      <article
        className={`chat-thread-row${match.unreadCount > 0 ? ' is-unread' : ''}`}
        key={match.id}
      >
        <Link href={`/messages/${match.id}`} className="chat-thread-avatar-wrap">
          <span className="chat-thread-avatar">
            {match.person.avatar_url && !brokenImages[match.person.id] ? (
              <Image
                unoptimized={!isOptimizableImageUrl(match.person.avatar_url)}
                width={240}
                height={240}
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
              <span>{firstName.slice(0, 1).toUpperCase()}</span>
            )}
          </span>
          {partnerOnline && (
            <span className="chat-online-dot" aria-label="Online now" title="Online now" />
          )}
        </Link>

        <div className="chat-thread-body">
          <div className="chat-thread-title-line">
            <button
              type="button"
              className="chat-thread-name-btn"
              onClick={() => setDetailMatch(match)}
            >
              {firstName}
            </button>
            {partnerOnline && <span className="chat-inline-online">Online</span>}
            {match.unreadCount > 0 && (
              <span className="chat-unread-dot" aria-label={`${match.unreadCount} unread`} />
            )}
          </div>
          <Link href={`/messages/${match.id}`} className="chat-thread-preview">
            {sentByMe && !showReactionPreview && (
              <svg
                className="chat-reply-arrow"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-label="You replied"
              >
                <polyline points="9 14 4 9 9 4" />
                <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
              </svg>
            )}
            <span>{previewText}</span>
          </Link>
        </div>

        <div className="chat-thread-end">
          {!sentByMe && match.latestMessage && (
            <span className="chat-your-turn-pill" aria-label="Your turn to reply">
              {msgTs > 0 && nowMs - msgTs >= fortyEightHoursMs ? 'Your Turn · 48h+' : 'Your Turn'}
            </span>
          )}
          {sentByMe && match.latestMessage && msgTs > 0 && nowMs - msgTs >= fortyEightHoursMs && (
            <Link
              href={`/messages/${match.id}?icebreaker=1`}
              className="chat-your-turn-pill v4-nudge-pill"
              title="Thread quiet for 48+ hours — open with a smart icebreaker"
            >
              48h+ · Nudge
            </Link>
          )}
          <div className="inbox-menu-wrap">
            <button
              type="button"
              className="inbox-menu-btn chat-row-menu-btn"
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
                  {settings.mutedMatchIds.includes(match.id) ||
                  settings.mutedMatchIds.includes(match.person.id)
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
                    setUnmatchingMatch(match);
                  }}
                >
                  Unmatch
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
    );
  }

  return (
    <div className="member-shell chat-screen-shell">
      <MemberNav />
      <main className="chat-inbox-page">
        <div className="chat-inbox-top">
          <header className="chat-inbox-header">
            <h1>Chat</h1>
            <div className="matches-header-actions">
              <button
                type="button"
                className="icon-plain-btn chat-header-icon"
                aria-label="Safety Center"
                onClick={() => setSafetyOpen(true)}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 21.5s7.5-3.6 7.5-9.5V5.2L12 2.5 4.5 5.2V12c0 5.9 7.5 9.5 7.5 9.5Z" />
                </svg>
              </button>
              <button
                type="button"
                className="icon-plain-btn chat-header-icon"
                aria-label="Double Date Friends"
                onClick={() => setFriendsOpen(true)}
              >
                <svg
                  width="21"
                  height="21"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.85"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="9.5" cy="14" r="5.5" />
                  <path d="M7.5 14.8c.5.9 1.2 1.3 2 1.3s1.5-.4 2-1.3" />
                  <circle cx="8" cy="12.7" r="0.55" fill="currentColor" stroke="none" />
                  <circle cx="11" cy="12.7" r="0.55" fill="currentColor" stroke="none" />
                  <path d="M12.2 8.9a5 5 0 1 1 2.7 6.8" />
                  <circle cx="15.3" cy="9.2" r="0.5" fill="currentColor" stroke="none" />
                  <circle cx="17.7" cy="9.7" r="0.5" fill="currentColor" stroke="none" />
                </svg>
              </button>
            </div>
          </header>

          {error && (
            <p className="banner-error" role="alert" style={{ marginBottom: 12 }}>
              {error}
            </p>
          )}
          {notice && (
            <p className="banner-notice" role="status" style={{ marginBottom: 12 }}>
              {notice}
            </p>
          )}

          <div className="chat-search-pill">
            <span className="chat-search-icon" aria-hidden="true">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.8-3.8" />
              </svg>
            </span>
            <input
              type="search"
              aria-label="Search matches"
              value={searchQuery}
              onChange={event => setSearchQuery(event.target.value)}
              placeholder={`Search ${matches.length} ${matches.length === 1 ? 'Match' : 'Matches'}`}
            />
          </div>

          <section aria-label="New matches" className="chat-new-matches-section">
            <h2 className="chat-section-heading">New Matches</h2>
            <div className="chat-matches-rail">
              {loading ? (
                [0, 1, 2, 3].map(idx => (
                  <div key={`rail-skel-${idx}`} className="chat-match-card" aria-hidden="true">
                    <div className="chat-match-frame is-skeleton" />
                    <span className="chat-match-skeleton-label" />
                  </div>
                ))
              ) : (
                <>
                  {pendingLikesCount > 0 &&
                    (likesUnlocked ? (
                      <Link href="/notifications" className="chat-match-card">
                        <div className="chat-match-frame is-gold">
                          <Image width={180} height={225} sizes="96px" quality={65} loading="lazy" src="/portraits/lady-1.jpg" alt="" />
                        </div>
                        <strong className="tabular-nums">
                          {pendingLikesCount} {pendingLikesCount === 1 ? 'Like' : 'Likes'}
                        </strong>
                      </Link>
                    ) : (
                      <button
                        type="button"
                        className="chat-match-card"
                        onClick={() => setUpgradeTierOpen(true)}
                      >
                        <div className="chat-match-frame is-gold is-blurred">
                          <Image width={180} height={225} sizes="96px" quality={65} loading="lazy" src="/portraits/lady-1.jpg" alt="" />
                        </div>
                        <strong className="tabular-nums">
                          {pendingLikesCount} {pendingLikesCount === 1 ? 'Like' : 'Likes'}
                        </strong>
                      </button>
                    ))}

                  {newMatches.map(match => {
                    const ageHours = Math.max(0, (nowMs - new Date(match.created_at).getTime()) / 3_600_000);
                    const hoursLeft = Math.max(1, Math.ceil(72 - ageHours));
                    const showNudge = ageHours >= 24 && ageHours < 72;
                    const matchOnline = isUserOnline(
                      match.person.last_active_at,
                      onlineUsers.has(match.person.id),
                      nowMs
                    );
                    return (
                    <div key={match.id} className="chat-match-card">
                      <Link href={`/messages/${match.id}`} className="chat-match-frame">
                        {match.person.avatar_url && !brokenImages[match.person.id] ? (
                          <Image
                            unoptimized={!isOptimizableImageUrl(match.person.avatar_url)}
                            width={360}
                            height={480}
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
                          <span className="chat-match-initial">
                            {match.person.display_name.slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        {matchOnline && (
                          <span className="chat-match-online-dot" aria-label="Online now" title="Online now" />
                        )}
                        {showNudge && (
                          <span className="v5-match-nudge-badge tabular-nums" title="Say hello before this match goes quiet">
                            {hoursLeft}h · Say hi
                          </span>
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
                    );
                  })}

                  {Array.from({ length: placeholderSlots }).map((_, idx) => (
                    <Link
                      key={`slot-${idx}`}
                      href="/discover"
                      className="chat-match-card is-placeholder"
                      aria-label="Swipe to discover new matches"
                    >
                      <div className="chat-match-frame is-empty" />
                    </Link>
                  ))}
                </>
              )}
            </div>
          </section>
        </div>

        <section className="chat-messages-sheet" aria-label="Messages">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingInline: 20 }}>
            <h2 className="chat-section-heading chat-sheet-heading" style={{ paddingInline: 0 }}>Messages</h2>
            {settings.activeCapEnabled && (
              <span className="v4-active-cap-pill tabular-nums" title="Active 5 Focus Limit enabled in Settings">
                Active 5 Focus · {recentActiveThreadCount}/5
              </span>
            )}
          </div>

          {loading ? (
            <div className="chat-skeleton-list" aria-busy="true">
              {[0, 1, 2, 3].map(idx => (
                <div key={idx} className="chat-skeleton-row">
                  <span className="chat-skeleton-circle" />
                  <div className="chat-skeleton-lines">
                    <span style={{ width: '38%' }} />
                    <span style={{ width: '64%' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="chat-thread-list">
              {doubleDateCrew && doubleDateCrew.members.length > 0 && !normalizedQuery && (
                <button
                  type="button"
                  className="chat-thread-row is-button dd-inbox-row"
                  onClick={() => setFriendsOpen(true)}
                >
                  <span className="chat-thread-avatar-wrap">
                    <span className="chat-thread-avatar dd-crew-avatar-badge" aria-hidden="true">
                      🥂
                    </span>
                  </span>
                  <div className="chat-thread-body">
                    <div className="chat-thread-title-line">
                      <strong className="chat-thread-name">
                        Double Date Crew · {doubleDateCrew.members.length}/4
                      </strong>
                      <span className="dd-crew-pill">{doubleDateCrew.vibe}</span>
                    </div>
                    <p className="chat-thread-preview">
                      {doubleDateCrew.messages.length > 0
                        ? `${doubleDateCrew.messages[doubleDateCrew.messages.length - 1].sender_name}: ${doubleDateCrew.messages[doubleDateCrew.messages.length - 1].body}`
                        : 'Open group chat or share invite link with friends'}
                    </p>
                  </div>
                </button>
              )}

              {!likesUnlocked && pendingLikesCount > 0 && !normalizedQuery && (
                <Link
                  href="/notifications"
                  className="chat-thread-row is-button"
                >
                  <span className="chat-thread-avatar-wrap">
                    <span className="chat-thread-avatar is-blurred">
                      <Image width={180} height={225} sizes="72px" quality={65} loading="lazy" src="/portraits/lady-2.jpg" alt="" />
                    </span>
                  </span>
                  <div className="chat-thread-body">
                    <div className="chat-thread-title-line">
                      <strong className="chat-thread-name">
                        {pendingLikesCount} {pendingLikesCount === 1 ? 'person likes' : 'people like'} you
                      </strong>
                      <span className="chat-likes-you-pill">Free reveal</span>
                    </div>
                    <p className="chat-thread-preview">
                      Claim 1 free weekly reveal or unlock with a 24h Pass.
                    </p>
                  </div>
                </Link>
              )}

              {activeConversations.map(renderConversationRow)}

              {quietConversations.length > 0 && (
                <>
                  <button
                    type="button"
                    className="chat-quiet-folder-btn"
                    aria-expanded={quietOpen}
                    onClick={() => setQuietOpen(open => !open)}
                  >
                    <span>
                      Quiet ({quietConversations.length}) ·{' '}
                      {quietHours === 48 ? '48h+' : quietHours === 72 ? '72h+' : '7+ days'} inactive
                    </span>
                    <span aria-hidden="true">{quietOpen ? '▾' : '▸'}</span>
                  </button>
                  {quietOpen && quietConversations.map(renderConversationRow)}
                </>
              )}

              {!normalizedQuery && (
                <div className="chat-thread-row">
                  <button
                    type="button"
                    className="chat-thread-main-btn"
                    onClick={() => router.push('/messages/team-velo')}
                  >
                    <span className="chat-thread-avatar-wrap">
                      <span className="chat-thread-avatar team-velo-avatar-circle">
                        <VeloMark size={20} variant="light" boxed={false} />
                      </span>
                    </span>
                    <div className="chat-thread-body">
                      <div className="chat-thread-title-line">
                        <strong className="chat-thread-name team-velo-name-inline">
                          Team VELO
                          <svg
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            role="img"
                            aria-label="Official verified account"
                            style={{ display: 'inline-block', flexShrink: 0 }}
                          >
                            <path
                              d="M12 1.8 14.9 3.6 18.3 3.4 19.6 6.6 22.3 8.8 21.5 12 22.3 15.2 19.6 17.4 18.3 20.6 14.9 20.4 12 22.2 9.1 20.4 5.7 20.6 4.4 17.4 1.7 15.2 2.5 12 1.7 8.8 4.4 6.6 5.7 3.4 9.1 3.6 12 1.8Z"
                              fill="#141414"
                            />
                            <path
                              d="m8.4 12.2 2.4 2.4 4.9-5"
                              fill="none"
                              stroke="#ffffff"
                              strokeWidth="2.3"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </strong>
                      </div>
                      <p className="chat-thread-preview">
                        Welcome to VELO! Come back here for tips to make sure you have the best possible experience.
                      </p>
                    </div>
                  </button>
                </div>
              )}

              {conversations.length === 0 && (
                <div className="chat-empty-inline">
                  <h3>{normalizedQuery ? 'No matching chats' : 'Get Swiping'}</h3>
                  <p>
                    {normalizedQuery
                      ? 'Try searching another name, city, or keyword.'
                      : 'When you match with other members, they will appear here ready to message.'}
                  </p>
                  {!normalizedQuery && (
                    <Link className="btn-dark-pill" href="/discover" style={{ maxWidth: 210, marginInline: 'auto' }}>
                      Start Swiping
                    </Link>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {detailMatch && (
          <MemberProfileModal
            member={detailMatch.person}
            onClose={() => setDetailMatch(null)}
            onMessage={() => {
              const id = detailMatch.id;
              setDetailMatch(null);
              router.push(`/messages/${id}`);
            }}
            onUnmatch={() => {
              const target = detailMatch;
              setDetailMatch(null);
              setUnmatchingMatch(target);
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

        {unmatchingMatch && (
          <div
            className="report-backdrop"
            role="presentation"
            onMouseDown={event => {
              if (event.target === event.currentTarget && !busyUnmatch) setUnmatchingMatch(null);
            }}
          >
            <section
              className="report-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="match-unmatch-title"
            >
              <button
                className="report-close"
                type="button"
                onClick={() => setUnmatchingMatch(null)}
                disabled={busyUnmatch}
                aria-label="Close unmatch confirmation"
              >
                ×
              </button>
              <span className="eyebrow-line">Manage Match</span>
              <h2 id="match-unmatch-title">Unmatch {unmatchingMatch.person.display_name.split(' ')[0]}?</h2>
              <p className="report-lead">
                This will remove your match and conversation history. They will not be blocked.
              </p>
              <div className="report-dialog-foot">
                <span />
                <div className="report-dialog-buttons">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setUnmatchingMatch(null)}
                    disabled={busyUnmatch}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => void confirmUnmatch(unmatchingMatch)}
                    disabled={busyUnmatch}
                  >
                    {busyUnmatch ? 'Unmatching…' : 'Unmatch'}
                  </button>
                </div>
              </div>
            </section>
          </div>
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
            onRemoveFriend={id => {
              const next = friends.filter(item => item.id !== id);
              setFriends(next);
              if (memberIdRef.current) void saveMemberSettings(createClient(), memberIdRef.current, { double_date_friends: next }).catch(error => setError(error instanceof Error ? error.message : 'Could not save Double Date friends.'));
            }}
            onCrewUpdated={() => void refreshCrew()}
            onClose={() => {
              setFriendsOpen(false);
              void refreshCrew();
            }}
          />
        )}
        {upgradeTierOpen && (
          <TierPerksSheet
            initialTier="gold"
            initialDuration={1}
            promptReason="Start with a 24h Pass to see everyone who liked you right now."
            onClose={() => setUpgradeTierOpen(false)}
          />
        )}
      </main>
    </div>
  );
}
