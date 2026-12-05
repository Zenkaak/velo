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

function BrandVerifiedTick({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      role="img"
      aria-label="Verified brand"
      style={{ display: 'inline-block', flexShrink: 0, verticalAlign: '-3px' }}
    >
      <circle cx="10" cy="10" r="9.5" fill="#F5C542" />
      <path d="M5.3 10.2 8.5 13.2 14.8 6.9" fill="none" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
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
    if (!matchId) return;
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
    if (!matchId || !userId) return;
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
      <div className="member-shell">
        <MemberNav />
        <main className="page-main page-main-narrow">
          <div style={{ marginBottom: 12 }}>
            <Link className="text-anchor" href="/matches">← Back to matches</Link>
          </div>
          <div className="chat-shell">
            <div className="chat-header">
              <span className="chat-avatar" style={{ display: 'grid', placeItems: 'center', background: '#17171a' }}>
                <VeloMark size={34} boxed={false} />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h1 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>Team VELO <BrandVerifiedTick size={20} /></h1>
                <p>Official VELO updates</p>
              </div>
              <span className="velo-free-badge">Official</span>
            </div>
            <div className="chat-messages" aria-live="polite">
              <div className="chat-matched-banner">Welcome to VELO · Your official message thread</div>
              <div className="chat-row">
                <div className="chat-bubble">
                  <p>Welcome to VELO! Come back here for tips to make your matches count.</p>
                  <time>Team VELO</time>
                </div>
              </div>
              <div className="chat-row">
                <div className="chat-bubble">
                  <p><strong>Make your next match count</strong></p>
                  <p>Great conversations start with genuine curiosity and clear intentions.</p>
                  <p>1. Lead with something specific — mention a photo prompt, favorite artist, or coffee spot from their profile.</p>
                  <p>2. Use First Impressions wisely — a thoughtful note helps your introduction stand out.</p>
                  <p>3. Add 4–6 clear photos — give people a better sense of who you are.</p>
                  <time>Team VELO · Welcome tips</time>
                </div>
              </div>
              <div ref={bottomRef} />
            </div>
            <p className="chat-note">Official messages from the VELO team.</p>
          </div>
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
