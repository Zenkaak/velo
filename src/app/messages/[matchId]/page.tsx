'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import { VeloMark } from '@/components/VeloLogo';
import ReportDialog from '@/components/ReportDialog';
import MemberProfileModal, { type MemberProfileModalData } from '@/components/MemberProfileModal';
import { loadMemberSettings, saveMemberSettings } from '@/lib/member-settings';
import { ChatThreadSkeleton } from '@/components/VeloLoader';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  normalizeSettings,
  readLocalState,
  writeLocalState,
  type VeloSettingsState,
} from '@/lib/velo-local';

type Message = { id: string; match_id: string; sender_id: string; body: string; created_at: string };
type PersonExtras = {
  zodiac?: string;
  lookingForGoal?: string;
  [key: string]: unknown;
};
type Person = MemberProfileModalData & {
  city: string;
  interests?: string[];
  profile_extras?: PersonExtras;
};

const QUICK_GIFS = [
  { label: '☕ Coffee walk?', sub: 'Casual first meet', text: '☕ Coffee walk this week? I know a great sunny spot.' },
  { label: '✨ Instant vibe', sub: 'Warm hello', text: '✨ Hey! Instant good energy from your profile.' },
  { label: '🥂 Weekend drinks?', sub: 'Date night', text: '🥂 Down for rooftop drinks or dinner this weekend?' },
  { label: '🎵 Top track', sub: 'Music opener', text: '🎵 Send me the track you currently have on repeat!' },
  { label: '😂 Made me laugh', sub: 'Reaction', text: '😂 Okay your prompt legitimately made me laugh.' },
  { label: '🔥 10/10 energy', sub: 'Compliment', text: '🔥 10/10 energy—so glad we matched!' },
];

const ZODIAC_GLYPHS: Record<string, string> = {
  Aries: '♈',
  Taurus: '♉',
  Gemini: '♊',
  Cancer: '♋',
  Leo: '♌',
  Virgo: '♍',
  Libra: '♎',
  Scorpio: '♏',
  Sagittarius: '♐',
  Capricorn: '♑',
  Aquarius: '♒',
  Pisces: '♓',
};

function formatDayAndTime(iso: string): { day: string; time: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { day: '', time: '' };
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();

  const day = sameDay
    ? 'Today'
    : isYesterday
      ? 'Yesterday'
      : date.toLocaleDateString(undefined, { weekday: 'long' });

  const rawTime = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return { day, time: rawTime.replace(/\s+/g, '') };
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getMonth() + 1}/${date.getDate()}/${String(date.getFullYear()).slice(-2)}`;
}

function BrandVerifiedTick({ size = 19 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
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
  );
}

export default function ConversationPage() {
  const { matchId } = useParams<{ matchId: string }>();
  const router = useRouter();
  const [userId, setUserId] = useState('');
  const [person, setPerson] = useState<Person | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const [draft, setDraft] = useState('');
  const [gifTrayOpen, setGifTrayOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [busyBlock, setBusyBlock] = useState(false);
  const [notice, setNotice] = useState('');
  const [settings, setSettings] = useState<VeloSettingsState>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const accessTokenRef = useRef<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!matchId || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(`velo_msg_likes_${matchId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, boolean>;
        if (parsed && typeof parsed === 'object') setLikedIds(parsed);
      }
    } catch {
      // Ignore storage errors
    }
  }, [matchId]);

  function toggleMessageLike(messageId: string) {
    setLikedIds(curr => {
      const next = { ...curr, [messageId]: !curr[messageId] };
      if (!next[messageId]) delete next[messageId];
      if (matchId && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(`velo_msg_likes_${matchId}`, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
      }
      return next;
    });
  }

  const loadConversation = useCallback(async () => {
    if (!matchId || matchId === 'team-velo') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const supabase = createClient();
      const { data: { session }, error: authError } = await supabase.auth.getSession();
      const user = session?.user;
      if (authError || !user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);
      accessTokenRef.current = session.access_token ?? null;

      const [bundleRes, memberSettings] = await Promise.all([
        supabase.rpc('get_conversation_bundle', { p_match_id: matchId }),
        loadMemberSettings(supabase, user.id).catch(() => null),
      ]);
      if (bundleRes.error) throw bundleRes.error;
      if (!bundleRes.data) {
        setError('This conversation is not available to your account.');
        return;
      }

      const loadedSettings = memberSettings?.settings
        ? normalizeSettings(memberSettings.settings)
        : normalizeSettings(readLocalState(SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS));
      setSettings(loadedSettings);

      const payload = bundleRes.data as { person?: Person; messages?: Message[] };
      if (!payload.person) throw new Error('This member profile is unavailable.');

      setPerson(payload.person);
      setAvatarBroken(false);
      setMessages(payload.messages ?? []);

      const { error: readError } = await supabase.from('conversation_reads').upsert(
        {
          match_id: matchId,
          user_id: user.id,
          last_read_at: new Date().toISOString(),
        },
        { onConflict: 'match_id,user_id' }
      );
      if (readError) throw readError;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open this conversation.');
    } finally {
      setLoading(false);
    }
  }, [matchId, router]);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('.inbox-menu-wrap')) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    void loadConversation();
  }, [loadConversation]);

  useEffect(() => {
    if (!matchId || matchId === 'team-velo' || !userId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`conversation-${matchId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `match_id=eq.${matchId}`,
        },
        payload => {
          const incoming = payload.new as Message;
          setMessages(current =>
            current.some(message => message.id === incoming.id) ? current : [...current, incoming]
          );
          if (incoming.sender_id !== userId) {
            void supabase.from('conversation_reads').upsert(
              {
                match_id: matchId,
                user_id: userId,
                last_read_at: new Date().toISOString(),
              },
              { onConflict: 'match_id,user_id' }
            );
          }
        }
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [matchId, userId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function deliverMessage(rawText: string, clearComposer = false) {
    const body = rawText.trim();
    if (!body || !userId) return;
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const optimistic: Message = {
      id: tempId,
      match_id: matchId,
      sender_id: userId,
      body,
      created_at: new Date().toISOString(),
    };

    setError('');
    setGifTrayOpen(false);
    if (clearComposer) setDraft('');
    setMessages(current => [...current, optimistic]);

    try {
      const { data, error: sendError } = await createClient()
        .from('messages')
        .insert({ match_id: matchId, sender_id: userId, body })
        .select('id, match_id, sender_id, body, created_at')
        .single();
      if (sendError) throw sendError;
      const sent = data as Message;
      setMessages(current => {
        const withoutTemp = current.filter(m => m.id !== tempId);
        return withoutTemp.some(m => m.id === sent.id) ? withoutTemp : [...withoutTemp, sent];
      });
      if (accessTokenRef.current) {
        void fetch('/api/push/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessTokenRef.current}`,
          },
          body: JSON.stringify({
            match_id: matchId,
            message_id: sent.id,
            preview: sent.body,
          }),
        }).catch(() => undefined);
      }
    } catch (e) {
      setMessages(current => current.filter(m => m.id !== tempId));
      if (clearComposer) setDraft(body);
      setError(e instanceof Error ? e.message : 'Your message could not be sent.');
    }
  }

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void deliverMessage(draft, true);
  }

  const isMuted = Boolean(
    matchId && (settings.mutedMatchIds.includes(matchId) || (person && settings.mutedMatchIds.includes(person.id)))
  );

  function toggleMute() {
    if (!matchId || !person) return;
    const nextIds = isMuted
      ? settings.mutedMatchIds.filter(id => id !== matchId && id !== person.id)
      : [...settings.mutedMatchIds, matchId];
    const nextSettings = { ...settings, mutedMatchIds: nextIds };
    setSettings(nextSettings);
    writeLocalState(SETTINGS_STORAGE_KEY, nextSettings);
    const prevSettings = settings;
    if (userId) {
      void saveMemberSettings(createClient(), userId, { settings: nextSettings }).catch(err => {
        setSettings(prevSettings);
        writeLocalState(SETTINGS_STORAGE_KEY, prevSettings);
        setError(err instanceof Error ? err.message : 'Could not save mute setting.');
      });
    }
    setNotice(
      isMuted
        ? `Notifications unmuted for ${person.display_name.split(' ')[0]}.`
        : `${person.display_name.split(' ')[0]} is muted. You can still message anytime.`
    );
  }

  async function confirmBlock() {
    if (!person || !userId) return;
    setBusyBlock(true);
    setError('');
    try {
      const { error: blockError } = await createClient()
        .from('user_blocks')
        .insert({ blocker_id: userId, blocked_id: person.id });
      if (blockError && blockError.code !== '23505') throw blockError;
      setBlockOpen(false);
      router.replace('/matches');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not block this member.');
    } finally {
      setBusyBlock(false);
    }
  }

  async function submitReport(reason: string, details: string) {
    if (!person || !userId) throw new Error('Please sign in again.');
    const { error: reportError } = await createClient().from('user_reports').insert({
      reporter_id: userId,
      reported_id: person.id,
      reason,
      details: details.slice(0, 2000) || null,
    });
    if (reportError) throw reportError;
    setNotice('Your report has been submitted for review.');
  }

  if (matchId === 'team-velo') {
    return (
      <div className="team-velo-screen">
        <header className="team-velo-header">
          <Link href="/matches" className="team-velo-back-btn" aria-label="Back to messages">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
          </Link>

          <span className="team-velo-avatar-circle is-header" aria-hidden="true">
            <VeloMark size={20} variant="light" boxed={false} />
          </span>

          <div className="team-velo-title-group">
            <h1>Team VELO</h1>
            <BrandVerifiedTick size={19} />
          </div>

          <div className="inbox-menu-wrap team-velo-menu-wrap">
            <button
              type="button"
              className="team-velo-dots-btn"
              aria-label="Conversation options"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(curr => !curr)}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="12" cy="5" r="2" />
                <circle cx="12" cy="12" r="2" />
                <circle cx="12" cy="19" r="2" />
              </svg>
            </button>
            {menuOpen && (
              <div className="team-velo-dropdown" role="menu">
                <Link href="/discover" role="menuitem" onClick={() => setMenuOpen(false)}>
                  Start Swiping
                </Link>
                <Link href="/privacy" role="menuitem" onClick={() => setMenuOpen(false)}>
                  Privacy Policy
                </Link>
                <Link href="/terms" role="menuitem" onClick={() => setMenuOpen(false)}>
                  Terms &amp; Conditions
                </Link>
                <Link href="/matches" role="menuitem" onClick={() => setMenuOpen(false)}>
                  Back to messages
                </Link>
              </div>
            )}
          </div>
        </header>

        <main className="team-velo-canvas" aria-live="polite">
          <div className="team-velo-thread-bottom">
            <p className="team-velo-timestamp">
              <strong>Friday</strong> 2:00PM
            </p>
            <div className="team-velo-msg-row">
              <span className="team-velo-avatar-circle is-msg" aria-hidden="true">
                <VeloMark size={16} variant="light" boxed={false} />
              </span>
              <div className="team-velo-bubble-wrap">
                <div className="team-velo-bubble">
                  Welcome to VELO! Come back here for tips to make sure you have the best possible experience. And when in doubt? Swipe Right.
                </div>
                <svg className="team-velo-bubble-tail" width="16" height="14" viewBox="0 0 16 14" aria-hidden="true">
                  <path d="M5 0C5 5.5 2.5 9.8 0 12.2c5.4-.4 10.6-2.5 14.5-6.2L5 0Z" fill="#e2e2df" />
                </svg>
              </div>
            </div>
          </div>
          <div ref={bottomRef} />
        </main>
      </div>
    );
  }

  const firstName = person?.display_name.split(' ')[0] || 'Match';
  const personZodiac = typeof person?.profile_extras?.zodiac === 'string' ? person.profile_extras.zodiac.trim() : '';
  const personLookingFor =
    typeof person?.profile_extras?.lookingForGoal === 'string' ? person.profile_extras.lookingForGoal.trim() : '';
  const personInterests = Array.isArray(person?.interests) ? person.interests.filter(Boolean).slice(0, 3) : [];
  const matchedDateStr = formatShortDate(messages[0]?.created_at);

  const starters = person
    ? [
        `Hey ${firstName}! What’s your favorite spot in ${person.city}?`,
        'Coffee walk or dinner for a first hangout?',
        'What’s been the highlight of your week so far?',
      ]
    : [];

  if (loading) {
    return (
      <div className="member-shell">
        <MemberNav />
        <main className="page-main page-main-narrow">
          <ChatThreadSkeleton />
        </main>
      </div>
    );
  }

  if (error && !person) {
    return (
      <div className="member-shell">
        <MemberNav />
        <main className="page-main page-main-narrow">
          <div className="empty-state">
            <h2>Conversation unavailable</h2>
            <p>{error}</p>
            <Link className="btn-primary" href="/matches">
              Back to matches
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="dm-screen">
      <header className="dm-header">
        <Link href="/matches" className="dm-back-btn" aria-label="Back to messages">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
        </Link>

        {person && (
          <button
            type="button"
            className="dm-person-btn"
            onClick={() => setDetailOpen(true)}
            aria-label={`View ${person.display_name}'s full profile`}
          >
            <span className="dm-header-avatar">
              {person.avatar_url && !avatarBroken ? (
                <Image
                  unoptimized
                  width={120}
                  height={120}
                  src={person.avatar_url}
                  alt={person.display_name}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarBroken(true)}
                />
              ) : (
                <span>{firstName.slice(0, 1).toUpperCase()}</span>
              )}
            </span>
            <span className="dm-header-name">{firstName}</span>
            {isMuted && <span className="dm-muted-tag">Muted</span>}
          </button>
        )}

        {person && (
          <div className="inbox-menu-wrap dm-menu-wrap">
            <button
              type="button"
              className="dm-dots-btn"
              aria-label={`Chat actions for ${person.display_name}`}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(open => !open)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="5" cy="12" r="1.9" />
                <circle cx="12" cy="12" r="1.9" />
                <circle cx="19" cy="12" r="1.9" />
              </svg>
            </button>
            {menuOpen && (
              <div className="inbox-popover" role="menu" aria-label="Chat safety options">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setDetailOpen(true);
                  }}
                >
                  View profile
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    toggleMute();
                  }}
                >
                  {isMuted ? 'Unmute' : 'Mute'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setBlockOpen(true);
                  }}
                >
                  Block
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setReportOpen(true);
                  }}
                >
                  Report
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      {notice && (
        <p className="banner-notice dm-notice-banner" role="status">
          {notice}
        </p>
      )}

      {person && (
        <main className="dm-canvas" aria-live="polite">
          <p className="dm-matched-caption">
            You matched with {firstName}
            {matchedDateStr ? ` on ${matchedDateStr}` : ''}
          </p>

          {(personZodiac || personLookingFor || personInterests.length > 0 || person.city) && (
            <button
              type="button"
              className="dm-compat-card"
              onClick={() => setDetailOpen(true)}
            >
              <div className="dm-compat-head">
                <span aria-hidden="true">{personZodiac ? '☀' : '✨'}</span>
                <strong>{personZodiac || `${person.city || 'Mutual Match'}`}</strong>
                {personZodiac && ZODIAC_GLYPHS[personZodiac] && (
                  <span className="dm-zodiac-glyph" aria-hidden="true">
                    {ZODIAC_GLYPHS[personZodiac]}
                  </span>
                )}
              </div>
              <p className="dm-compat-body">
                {personZodiac ? (
                  <>
                    <strong>{personZodiac} match</strong> · Share good energy and spark a real conversation together.
                  </>
                ) : personInterests.length > 0 ? (
                  <>
                    <strong>Shared vibes</strong> · Into {personInterests.join(', ')}
                    {personLookingFor ? ` · ${personLookingFor}` : ''}.
                  </>
                ) : (
                  <>
                    <strong>{person.city}</strong>
                    {personLookingFor ? ` · Looking for ${personLookingFor}` : ' · Say hello and see where it goes.'}
                  </>
                )}
              </p>
              <span className="dm-compat-link">
                {personZodiac ? 'View compatibility ›' : 'View profile ›'}
              </span>
            </button>
          )}

          {messages.length ? (
            <div className="dm-thread-list">
              {messages.map((message, index) => {
                const isOwn = message.sender_id === userId;
                const prev = index > 0 ? messages[index - 1] : null;
                const next = index < messages.length - 1 ? messages[index + 1] : null;
                const currTs = new Date(message.created_at).getTime();
                const prevTs = prev ? new Date(prev.created_at).getTime() : 0;
                const nextTs = next ? new Date(next.created_at).getTime() : 0;

                const showTimestamp = index === 0 || currTs - prevTs > 20 * 60 * 1000;
                const nextStartsNewGroup =
                  !next || next.sender_id !== message.sender_id || nextTs - currTs > 20 * 60 * 1000;
                const showTail = nextStartsNewGroup;
                const showAvatar = !isOwn && nextStartsNewGroup;
                const stamp = formatDayAndTime(message.created_at);
                const isLiked = Boolean(likedIds[message.id]);

                return (
                  <div key={message.id} className="dm-msg-block">
                    {showTimestamp && stamp.time && (
                      <p className="dm-timestamp">
                        <strong>{stamp.day}</strong> {stamp.time}
                      </p>
                    )}

                    <div className={`dm-row ${isOwn ? 'is-own' : 'is-them'}${showTail ? ' has-tail' : ''}`}>
                      {!isOwn && (
                        <div className="dm-avatar-gutter">
                          {showAvatar && (
                            <button
                              type="button"
                              className="dm-msg-avatar"
                              onClick={() => setDetailOpen(true)}
                              aria-label={`View ${firstName}'s profile`}
                            >
                              {person.avatar_url && !avatarBroken ? (
                                <Image
                                  unoptimized
                                  width={64}
                                  height={64}
                                  src={person.avatar_url}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  onError={() => setAvatarBroken(true)}
                                />
                              ) : (
                                <span>{firstName.slice(0, 1).toUpperCase()}</span>
                              )}
                            </button>
                          )}
                        </div>
                      )}

                      <div className={`dm-bubble-wrap ${isOwn ? 'is-own' : 'is-them'}`}>
                        <div className={`dm-bubble ${isOwn ? 'is-own' : 'is-them'}`}>
                          <p>{message.body}</p>
                        </div>
                        {showTail && (
                          <svg
                            className={`dm-bubble-tail ${isOwn ? 'is-own' : 'is-them'}`}
                            width="13"
                            height="11"
                            viewBox="0 0 13 11"
                            aria-hidden="true"
                          >
                            {isOwn ? (
                              <path d="M2 0C2 4.6 6.2 8.6 12 10.6c-4-.2-8-1.9-10-4.6V0Z" fill="#440f14" />
                            ) : (
                              <path d="M11 0C11 4.6 6.8 8.6 1 10.6c4-.2 8-1.9 10-4.6V0Z" fill="#ffffff" />
                            )}
                          </svg>
                        )}
                      </div>

                      {!isOwn && (
                        <button
                          type="button"
                          className={`dm-heart-btn${isLiked ? ' is-liked' : ''}`}
                          onClick={() => toggleMessageLike(message.id)}
                          aria-label={isLiked ? 'Unlike message' : 'Like message'}
                          aria-pressed={isLiked}
                        >
                          {isLiked ? (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="#dc1e0e" aria-hidden="true">
                              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                            </svg>
                          ) : (
                            <svg
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.7"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                            </svg>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="dm-empty-state">
              <h2>Break the ice with {firstName}</h2>
              <p>Pick a quick opener below or send your own message.</p>
              <div className="dm-icebreakers">
                {starters.map(starter => (
                  <button
                    key={starter}
                    type="button"
                    className="dm-icebreaker-btn"
                    onClick={() => {
                      setDraft(starter);
                      composerRef.current?.focus();
                    }}
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </main>
      )}

      {error && person && (
        <p className="banner-error dm-error-banner" role="alert">
          {error}
        </p>
      )}

      {gifTrayOpen && (
        <div className="dm-gif-tray" aria-label="Quick Openers and GIF Reactions">
          {QUICK_GIFS.map(item => (
            <button
              key={item.label}
              type="button"
              className="chat-gif-tile"
              onClick={() => void deliverMessage(item.text)}
            >
              <strong>{item.label}</strong>
              <span>{item.sub}</span>
            </button>
          ))}
        </div>
      )}

      <form className="dm-composer-bar" onSubmit={sendMessage}>
        <button
          type="button"
          className={`dm-gif-circle${gifTrayOpen ? ' active' : ''}`}
          aria-expanded={gifTrayOpen}
          aria-label="Open GIF & Quick Openers"
          onClick={() => setGifTrayOpen(open => !open)}
        >
          GIF
        </button>
        <div className="dm-input-pill">
          <textarea
            ref={composerRef}
            value={draft}
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Message..."
            maxLength={2000}
            rows={1}
            aria-label="Message. Press Enter to send, Shift plus Enter for a new line."
          />
          {draft.trim() && (
            <button className="dm-send-btn" type="submit" aria-label="Send message">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
            </button>
          )}
        </div>
      </form>

      {detailOpen && person && (
        <MemberProfileModal
          member={person}
          onClose={() => setDetailOpen(false)}
          onReport={() => {
            setDetailOpen(false);
            setReportOpen(true);
          }}
          onBlock={() => {
            setDetailOpen(false);
            setBlockOpen(true);
          }}
        />
      )}

      {reportOpen && person && (
        <ReportDialog
          personName={person.display_name}
          onClose={() => setReportOpen(false)}
          onSubmit={submitReport}
        />
      )}

      {blockOpen && person && (
        <div
          className="report-backdrop is-sheet"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget && !busyBlock) setBlockOpen(false);
          }}
        >
          <section className="report-dialog is-sheet" role="dialog" aria-modal="true" aria-labelledby="chat-block-title">
            <span className="settings-modal-handle" aria-hidden="true" />
            <div className="settings-modal-head">
              <h2 id="chat-block-title">Block {person.display_name}?</h2>
              <button
                className="report-close"
                type="button"
                onClick={() => setBlockOpen(false)}
                disabled={busyBlock}
                aria-label="Close block confirmation"
              >
                ×
              </button>
            </div>
            <p className="report-lead">
              This will remove your match and prevent further messages between both accounts.
            </p>
            <div className="report-dialog-foot">
              <div className="report-dialog-buttons is-full">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setBlockOpen(false)}
                  disabled={busyBlock}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-dark-pill"
                  onClick={() => void confirmBlock()}
                  disabled={busyBlock}
                >
                  {busyBlock ? 'Blocking…' : 'Block member'}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
