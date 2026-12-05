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
type Person = MemberProfileModalData & { city: string };

const QUICK_GIFS = [
  { label: '☕ Coffee walk?', sub: 'Casual first meet', text: '☕ Coffee walk this week? I know a great sunny spot.' },
  { label: '✨ Instant vibe', sub: 'Warm hello', text: '✨ Hey! Instant good energy from your profile.' },
  { label: '🥂 Weekend drinks?', sub: 'Date night', text: '🥂 Down for rooftop drinks or dinner this weekend?' },
  { label: '🎵 Top track', sub: 'Music opener', text: '🎵 Send me the track you currently have on repeat!' },
  { label: '😂 Made me laugh', sub: 'Reaction', text: '😂 Okay your prompt legitimately made me laugh.' },
  { label: '🔥 10/10 energy', sub: 'Compliment', text: '🔥 10/10 energy—so glad we matched!' },
];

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

    // Instant 0ms optimistic render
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

  const starters = person
    ? [
        `Hey ${person.display_name.split(' ')[0]}! What’s your favorite spot in ${person.city}?`,
        'Coffee walk or dinner for a first hangout?',
        'What’s been the highlight of your week so far?',
      ]
    : [];

  return (
    <div className="member-shell">
      <MemberNav />
      <main className="page-main page-main-narrow">
        <div style={{ marginBottom: 12 }}>
          <Link className="text-anchor" href="/matches">
            ← Back to matches
          </Link>
        </div>

        {loading ? (
          <ChatThreadSkeleton />
        ) : error && !person ? (
          <div className="empty-state">
            <h2>Conversation unavailable</h2>
            <p>{error}</p>
            <Link className="btn-primary" href="/matches">
              Back to matches
            </Link>
          </div>
        ) : person ? (
          <div className="chat-shell">
            <div className="chat-header">
              <button
                type="button"
                className="chat-avatar"
                aria-label={`View ${person.display_name}'s full profile`}
                onClick={() => setDetailOpen(true)}
                style={{ border: 0, cursor: 'pointer', padding: 0 }}
              >
                {person.avatar_url && !avatarBroken ? (
                  <Image unoptimized width={1200} height={1200}
                    src={person.avatar_url}
                    alt={`${person.display_name} avatar`}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarBroken(true)}
                  />
                ) : (
                  person.display_name.slice(0, 1).toUpperCase()
                )}
              </button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h1>
                  <button
                    type="button"
                    className="name-detail-btn"
                    onClick={() => setDetailOpen(true)}
                  >
                    {person.display_name}
                    {person.age ? `, ${person.age}` : ''}
                  </button>
                </h1>
                <p>{person.city} · Mutual match</p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto', flexShrink: 0 }}>
                {isMuted ? (
                  <span
                    className="velo-free-badge"
                    style={{ fontSize: 11, padding: '3px 8px', background: '#f3f4f6', color: '#4b5563' }}
                  >
                    Muted
                  </span>
                ) : (
                  <span className="chat-live-status" title="Realtime messaging active">
                    <span className="chat-live-dot" aria-hidden="true" />
                    <span>Live</span>
                  </span>
                )}
                <div className="inbox-menu-wrap">
                  <button
                    type="button"
                    className="inbox-menu-btn"
                    aria-label={`Chat actions for ${person.display_name}`}
                    aria-expanded={menuOpen}
                    onClick={() => setMenuOpen(open => !open)}
                  >
                    ⋯
                  </button>
                  {menuOpen && (
                    <div className="inbox-popover" role="menu" aria-label="Chat safety options">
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
              </div>
            </div>

            {notice && (
              <p className="banner-notice" role="status" style={{ margin: '10px 16px 0' }}>
                {notice}
              </p>
            )}

            <div className="chat-messages" aria-live="polite">
              <div className="chat-matched-banner">
                You matched with {person.display_name.split(' ')[0]} · Private conversation
              </div>
              {messages.length ? (
                messages.map(message => (
                  <div
                    key={message.id}
                    className={message.sender_id === userId ? 'chat-row own' : 'chat-row'}
                  >
                    <div className="chat-bubble">
                      <p>{message.body}</p>
                      <time dateTime={message.created_at} className="tabular-nums">
                        {new Date(message.created_at).toLocaleTimeString([], {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </time>
                    </div>
                  </div>
                ))
              ) : (
                <div className="chat-empty">
                  <h2>Say hello to {person.display_name.split(' ')[0]}.</h2>
                  <p>Pick a quick icebreaker below or tap GIF to send an instant opener.</p>
                  <div className="icebreaker-list">
                    {starters.map(starter => (
                      <button
                        key={starter}
                        type="button"
                        className="icebreaker-btn"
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
            </div>

            {error && (
              <p className="banner-error" role="alert" style={{ margin: '12px 18px 0' }}>
                {error}
              </p>
            )}

            {gifTrayOpen && (
              <div className="chat-gif-tray" aria-label="Quick Openers and GIF Reactions">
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

            <form className="chat-composer" onSubmit={sendMessage}>
              <button
                type="button"
                className={`chat-gif-btn${gifTrayOpen ? ' active' : ''}`}
                aria-expanded={gifTrayOpen}
                aria-label="Open GIF & Quick Openers"
                onClick={() => setGifTrayOpen(open => !open)}
              >
                GIF
              </button>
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
                placeholder={`Write a message to ${person.display_name}…`}
                maxLength={2000}
                rows={1}
                aria-label="Message. Press Enter to send, Shift plus Enter for a new line."
              />
              <button
                className="btn-primary"
                type="submit"
                disabled={!draft.trim()}
              >
                Send ↗
              </button>
            </form>
            <p className="chat-note">
              Private thread · Only visible to you and {person.display_name.split(' ')[0]}.
            </p>
          </div>
        ) : null}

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
            className="report-backdrop"
            role="presentation"
            onMouseDown={event => {
              if (event.target === event.currentTarget && !busyBlock) setBlockOpen(false);
            }}
          >
            <section className="report-dialog" role="dialog" aria-modal="true" aria-labelledby="chat-block-title">
              <button
                className="report-close"
                type="button"
                onClick={() => setBlockOpen(false)}
                disabled={busyBlock}
                aria-label="Close block confirmation"
              >
                ×
              </button>
              <span className="eyebrow-line">Trust &amp; Safety</span>
              <h2 id="chat-block-title">Block {person.display_name}?</h2>
              <p className="report-lead">
                This will remove your match and prevent further messages between both accounts.
              </p>
              <div className="report-dialog-foot">
                <span />
                <div className="report-dialog-buttons">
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
                    className="btn-primary"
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
      </main>
    </div>
  );
}
