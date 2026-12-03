'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import NotificationBell from '@/components/NotificationBell';

type MatchRow = { id: string; user_one: string; user_two: string; created_at: string };
type Person = { id: string; display_name: string; age: number; city: string; avatar_url: string | null; bio: string | null };
type MessageSummary = { match_id: string; sender_id: string; body: string; created_at: string };
type ReadCursor = { match_id: string; last_read_at: string };
type MatchCard = MatchRow & { person: Person; latestMessage: MessageSummary | null; unreadCount: number };

export default function MatchesPage() {
  const router = useRouter();
  const [matches, setMatches] = useState<MatchCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError('');
    try {
      const supabase = createClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) { router.replace('/auth'); return; }

      const { data: rows, error: matchError } = await supabase
        .from('matches')
        .select('id, user_one, user_two, created_at')
        .or(`user_one.eq.${user.id},user_two.eq.${user.id}`)
        .order('created_at', { ascending: false });
      if (matchError) throw matchError;

      const matchRows = (rows ?? []) as MatchRow[];
      if (!matchRows.length) { setMatches([]); return; }

      const otherIds = matchRows.map(row => row.user_one === user.id ? row.user_two : row.user_one);
      const { data: people, error: peopleError } = await supabase
        .from('discover_profiles')
        .select('id, display_name, age, city, avatar_url, bio')
        .in('id', otherIds);
      if (peopleError) throw peopleError;

      const matchIds = matchRows.map(row => row.id);
      const [{ data: messageRows, error: messageError }, { data: readRows, error: readError }] = await Promise.all([
        supabase.from('messages').select('match_id, sender_id, body, created_at').in('match_id', matchIds).order('created_at', { ascending: false }),
        supabase.from('conversation_reads').select('match_id, last_read_at').eq('user_id', user.id).in('match_id', matchIds)
      ]);
      if (messageError) throw messageError;
      if (readError) throw readError;

      const byId = new Map(((people ?? []) as Person[]).map(person => [person.id, person]));
      const latestByMatch = new Map<string, MessageSummary>();
      const unreadByMatch = new Map<string, number>();
      const readByMatch = new Map(((readRows ?? []) as ReadCursor[]).map(row => [row.match_id, row.last_read_at]));
      for (const message of (messageRows ?? []) as MessageSummary[]) {
        if (!latestByMatch.has(message.match_id)) latestByMatch.set(message.match_id, message);
        const lastRead = readByMatch.get(message.match_id);
        if (message.sender_id !== user.id && (!lastRead || new Date(message.created_at) > new Date(lastRead))) {
          unreadByMatch.set(message.match_id, (unreadByMatch.get(message.match_id) ?? 0) + 1);
        }
      }
      const cards = matchRows.flatMap(row => {
        const otherId = row.user_one === user.id ? row.user_two : row.user_one;
        const person = byId.get(otherId);
        return person ? [{
          ...row,
          person,
          latestMessage: latestByMatch.get(row.id) ?? null,
          unreadCount: unreadByMatch.get(row.id) ?? 0
        }] : [];
      });
      cards.sort((a, b) =>
        new Date(b.latestMessage?.created_at ?? b.created_at).getTime() -
        new Date(a.latestMessage?.created_at ?? a.created_at).getTime()
      );
      setMatches(cards);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your matches.');
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let cancelled = false;
    void supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user || cancelled) return;
      channel = supabase.channel('matches-inbox-updates')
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

  async function blockPerson(person: Person) {
    if (!window.confirm(`Block ${person.display_name}? This will hide the match and stop further messages.`)) return;
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace('/auth'); return; }
    const { error: blockError } = await supabase.from('user_blocks').insert({ blocker_id: user.id, blocked_id: person.id });
    if (blockError && blockError.code !== '23505') { setError(blockError.message); return; }
    setMatches(current => current.filter(match => match.person.id !== person.id));
  }

  async function reportPerson(person: Person) {
    const reason = window.prompt('Report reason: fake_profile, harassment, inappropriate_content, spam, underage, or other');
    if (!reason) return;
    const allowed = ['fake_profile', 'harassment', 'inappropriate_content', 'spam', 'underage', 'other'];
    const normalized = reason.trim().toLowerCase();
    if (!allowed.includes(normalized)) { setError('Please enter one of the listed report reasons.'); return; }
    const details = window.prompt('Additional details (optional, max 2000 characters).') ?? '';
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace('/auth'); return; }
    const { error: reportError } = await supabase.from('user_reports').insert({ reporter_id: user.id, reported_id: person.id, reason: normalized, details: details.slice(0, 2000) || null });
    if (reportError) setError(reportError.message);
    else setNotice('Your report has been submitted for review.');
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
      <section className="matches-main">
        <div className="matches-heading">
          <div className="eyebrow"><i /> WHEN INTEREST IS MUTUAL</div>
          <h1>Good things<br /><em>start here.</em></h1>
          <p>Your mutual connections, all in one place.</p>
        </div>

        {error && <p className="discover-error" role="alert">{error}</p>}
        {notice && <p className="discover-notice" role="status">{notice}</p>}
        {loading ? <p className="dashboard-status">Gathering your connections…</p> :
          matches.length ? (
            <div className="matches-grid">
              {matches.map(match => (
                <article className="match-card" key={match.id}>
                  <div className="match-photo">
                    {match.person.avatar_url
                      ? <img src={match.person.avatar_url} alt={match.person.display_name} />
                      : <span>{match.person.display_name.slice(0, 1).toUpperCase()}</span>}
                    <div className="member-photo-shade" />
                    <div className="member-name">
                      <h2>{match.person.display_name}, {match.person.age}</h2>
                      <p>{match.person.city}</p>
                    </div>
                    <span className="match-heart" aria-label="Mutual match">♡</span>
                  </div>
                  <div className="match-copy">
                    <p>{match.person.bio || 'A new connection to get to know.'}</p>
                    <span>Matched {new Date(match.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                    <div className="match-preview">
                      <p>{match.latestMessage ? (match.latestMessage.sender_id === match.person.id ? '' : 'You: ') + match.latestMessage.body : 'No messages yet — say hello.'}</p>
                      {match.latestMessage && <time>{new Date(match.latestMessage.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</time>}
                    </div>
                    <div className="match-safety-actions">
                      <button className="member-safety" onClick={() => void reportPerson(match.person)}>Report</button>
                      <button className="member-safety" onClick={() => void blockPerson(match.person)}>Block</button>
                    </div>
                    <Link className="button button-primary match-message-link" href={`/messages/${match.id}`}>
                      Message {match.person.display_name.split(' ')[0]} ↗
                      {match.unreadCount > 0 && <span className="unread-pill">{match.unreadCount > 99 ? '99+' : match.unreadCount} new</span>}
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="discover-empty">
              <div className="empty-mark">♡</div>
              <h2>Your story is still unfolding.</h2>
              <p>When someone you like likes you back, you’ll find your mutual connection here.</p>
              <Link className="button button-primary" href="/discover">Discover people ↗</Link>
            </div>
          )}
        <footer className="dashboard-footer"><span>VELO<span className="footer-dot">.</span></span><span>Meet with intention.</span><span>© {new Date().getFullYear()} VELO</span></footer>
      </section>
    </main>
  );
}
