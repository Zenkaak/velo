'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import MemberProfileModal, { type MemberProfileModalData } from '@/components/MemberProfileModal';

type Message = { id: string; match_id: string; sender_id: string; body: string; created_at: string };
type Person = MemberProfileModalData & { city: string };

export default function ConversationPage() {
  const { matchId } = useParams<{ matchId: string }>();
  const router = useRouter();
  const [userId, setUserId] = useState('');
  const [person, setPerson] = useState<Person | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const loadConversation = useCallback(async () => {
    if (!matchId) return;
    setLoading(true);
    setError('');
    const supabase = createClient();
    try {
      const { data: { session }, error: authError } = await supabase.auth.getSession();
      const user = session?.user;
      if (authError || !user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      const { data: bundle, error: bundleError } = await supabase.rpc('get_conversation_bundle', {
        p_match_id: matchId,
      });
      if (bundleError) throw bundleError;
      if (!bundle) {
        setError('This conversation is not available to your account.');
        return;
      }

      const payload = bundle as { person?: Person; messages?: Message[] };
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

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !userId || sending) return;
    setSending(true);
    setError('');
    try {
      const { data, error: sendError } = await createClient()
        .from('messages')
        .insert({ match_id: matchId, sender_id: userId, body })
        .select('id, match_id, sender_id, body, created_at')
        .single();
      if (sendError) throw sendError;
      const sent = data as Message;
      setMessages(current =>
        current.some(message => message.id === sent.id) ? current : [...current, sent]
      );
      setDraft('');
      const {
        data: { session },
      } = await createClient().auth.getSession();
      if (session?.access_token) {
        void fetch('/api/push/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            match_id: matchId,
            message_id: sent.id,
            preview: sent.body,
          }),
        }).catch(() => undefined);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Your message could not be sent.');
    } finally {
      setSending(false);
    }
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
          <p className="status-text">Opening your conversation…</p>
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
              <div>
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
                <p>{person.city} · Mutual match · Tap name for full profile</p>
              </div>
              <span className="chat-live-status" title="Realtime messaging active">
                <span className="chat-live-dot" aria-hidden="true" />
                <span>Live</span>
              </span>
            </div>

            <div className="chat-messages" aria-live="polite">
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
                  <p>Pick a quick icebreaker below or write your own opener.</p>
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

            <form className="chat-composer" onSubmit={sendMessage}>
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
                disabled={!draft.trim() || sending}
              >
                {sending ? 'Sending…' : 'Send ↗'}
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
          />
        )}
      </main>
    </div>
  );
}
