'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

type MatchRow = { id: string; user_one: string; user_two: string; created_at: string };
type Person = { id: string; display_name: string; age: number; city: string; avatar_url: string | null; bio: string | null };
type MatchCard = MatchRow & { person: Person };

export default function MatchesPage() {
  const router = useRouter();
  const [matches, setMatches] = useState<MatchCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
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

      const byId = new Map(((people ?? []) as Person[]).map(person => [person.id, person]));
      setMatches(matchRows.flatMap(row => {
        const otherId = row.user_one === user.id ? row.user_two : row.user_one;
        const person = byId.get(otherId);
        return person ? [{ ...row, person }] : [];
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your matches.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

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
        </nav>
        <button className="dashboard-signout" onClick={signOut}>Sign out ↗</button>
      </header>
      <section className="matches-main">
        <div className="matches-heading">
          <div className="eyebrow"><i /> WHEN INTEREST IS MUTUAL</div>
          <h1>Good things<br /><em>start here.</em></h1>
          <p>Your mutual connections, all in one place.</p>
        </div>

        {error && <p className="discover-error" role="alert">{error}</p>}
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
                    <Link className="button button-primary match-message-link" href={`/messages/${match.id}`}>Message {match.person.display_name.split(' ')[0]} ↗</Link>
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
