'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import NotificationBell from '@/components/NotificationBell';

type Message = { id: string; match_id: string; sender_id: string; body: string; created_at: string };
type Person = { display_name: string; avatar_url: string | null; city: string };

export default function ConversationPage() {
  const { matchId } = useParams<{ matchId: string }>();
  const router = useRouter();
  const [userId, setUserId] = useState('');
  const [person, setPerson] = useState<Person | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadConversation = useCallback(async () => {
    if (!matchId) return;
    setLoading(true);
    setError('');
    const supabase = createClient();
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) { router.replace('/auth'); return; }
      setUserId(user.id);

      const { data: match, error: matchError } = await supabase
        .from('matches')
        .select('id, user_one, user_two')
        .eq('id', matchId)
        .maybeSingle();
      if (matchError) throw matchError;
      if (!match || (match.user_one !== user.id && match.user_two !== user.id)) {
        setError('This conversation is not available to your account.');
        return;
      }

      const otherId = match.user_one === user.id ? match.user_two : match.user_one;
      const [{ data: profile, error: profileError }, { data: rows, error: messagesError }] = await Promise.all([
        supabase.from('discover_profiles').select('display_name, avatar_url, city').eq('id', otherId).maybeSingle(),
        supabase.from('messages').select('id, match_id, sender_id, body, created_at').eq('match_id', matchId).order('created_at', { ascending: true })
      ]);
      if (profileError) throw profileError;
      if (messagesError) throw messagesError;
      if (!profile) throw new Error('This member profile is unavailable.');
      setPerson(profile as Person);
      setMessages((rows ?? []) as Message[]);
      const { error: readError } = await supabase.from('conversation_reads').upsert({
        match_id: matchId,
        user_id: user.id,
        last_read_at: new Date().toISOString()
      }, { onConflict: 'match_id,user_id' });
      if (readError) throw readError;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open this conversation.');
    } finally {
      setLoading(false);
    }
  }, [matchId, router]);

  useEffect(() => { void loadConversation(); }, [loadConversation]);

  useEffect(() => {
    if (!matchId || !userId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`conversation-${matchId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `match_id=eq.${matchId}`
      }, payload => {
        const incoming = payload.new as Message;
        setMessages(current => current.some(message => message.id === incoming.id) ? current : [...current, incoming]);
        if (incoming.sender_id !== userId) {
          void supabase.from('conversation_reads').upsert({
            match_id: matchId,
            user_id: userId,
            last_read_at: new Date().toISOString()
          }, { onConflict: 'match_id,user_id' });
        }
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [matchId, userId]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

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
      setMessages(current => current.some(message => message.id === sent.id) ? current : [...current, sent]);
      setDraft('');
      const { data: { session } } = await createClient().auth.getSession();
      if (session?.access_token) {
        void fetch('/api/push/send', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ match_id: matchId, message_id: sent.id, preview: sent.body }) }).catch(() => undefined);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Your message could not be sent.');
    } finally {
      setSending(false);
    }
  }

  async function signOut() {
    await createClient().auth.signOut();
    router.replace('/');
  }

  return (
    <main className="dashboard-shell">
      <header className="dashboard-nav">
        <Link className="brand" href="/">VELO<span>.</span></Link>
        <nav aria-label="Main navigation">
          <Link href="/dashboard">Overview</Link>
          <Link href="/profile">My profile</Link>
          <Link href="/discover">Discover</Link>
          <Link className="active" href="/matches">Matches</Link>
        <NotificationBell /></nav>
        <button className="dashboard-signout" onClick={signOut}>Sign out ↗</button>
      </header>
      <section className="chat-main">
        <Link className="chat-back" href="/matches">← Back to matches</Link>
        {loading ? <p className="dashboard-status">Opening your conversation…</p> : error && !person ? (
          <div className="discover-empty"><h2>Conversation unavailable</h2><p>{error}</p><Link className="button button-primary" href="/matches">Back to matches</Link></div>
        ) : person ? (
          <div className="chat-panel">
            <div className="chat-person">
              <div className="chat-avatar">
                {person.avatar_url ? <img src={person.avatar_url} alt="" /> : person.display_name.slice(0, 1).toUpperCase()}
              </div>
              <div><h1>{person.display_name}</h1><p>{person.city} · Your mutual match</p></div>
              <span className="chat-live-dot" title="Realtime messaging enabled" />
            </div>
            <div className="chat-messages" aria-live="polite">
              {messages.length ? messages.map(message => (
                <div key={message.id} className={message.sender_id === userId ? 'chat-row own' : 'chat-row'}>
                  <div className="chat-bubble">
                    <p>{message.body}</p>
                    <time dateTime={message.created_at}>{new Date(message.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>
                  </div>
                </div>
              )) : <div className="chat-first"><span>♡</span><h2>Say hello.</h2><p>A mutual match is a lovely place to start a conversation.</p></div>}
              <div ref={bottomRef} />
            </div>
            {error && <p className="discover-error chat-error" role="alert">{error}</p>}
            <form className="chat-compose" onSubmit={sendMessage}>
              <textarea value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} placeholder={`Write a message to ${person.display_name}…`} maxLength={2000} rows={1} aria-label="Message. Press Enter to send, Shift plus Enter for a new line." />
              <button className="button button-primary" type="submit" disabled={!draft.trim() || sending}>{sending ? 'Sending…' : 'Send ↗'}</button>
            </form>
            <p className="chat-note">Keep it kind. Your conversation is only visible to the two people in this match.</p>
          </div>
        ) : null}
      </section>
    </main>
  );
}
