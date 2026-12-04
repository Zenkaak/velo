'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import NotificationBell from '@/components/NotificationBell';

type Member = {
  id: string;
  display_name: string;
  age: number;
  gender: string | null;
  interested_in: string[];
  city: string;
  bio: string;
  avatar_url: string | null;
};

type MyProfile = {
  gender: string | null;
  interested_in: string[];
  is_complete: boolean;
};

function preferenceForGender(gender: string | null) {
  if (gender === 'man') return 'men';
  if (gender === 'woman') return 'women';
  if (gender === 'non-binary') return 'non-binary';
  return '';
}

function isCompatible(me: MyProfile, person: Member) {
  const myPreferences = me.interested_in ?? [];
  const theirPreferences = person.interested_in ?? [];
  const iLikeThem = myPreferences.includes('everyone') || myPreferences.includes(preferenceForGender(person.gender));
  const theyLikeMe = theirPreferences.includes('everyone') || theirPreferences.includes(preferenceForGender(me.gender));
  return Boolean(iLikeThem && theyLikeMe);
}

export default function DiscoverPage() {
  const router = useRouter();
  const [members, setMembers] = useState<Member[]>([]);
  const [myProfile, setMyProfile] = useState<MyProfile | null>(null);
  const [likedIds, setLikedIds] = useState<string[]>([]);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [passedIds, setPassedIds] = useState<string[]>([]);
  const [cityFilter, setCityFilter] = useState('');
  const [sortOrder, setSortOrder] = useState('recommended');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const supabase = createClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) {
        router.replace('/auth');
        return;
      }

      const [mine, people, likes, blocks, passes] = await Promise.all([
        supabase.from('profiles').select('gender, interested_in, is_complete').eq('id', user.id).maybeSingle(),
        supabase.from('discover_profiles').select('id, display_name, age, gender, interested_in, city, bio, avatar_url').neq('id', user.id).limit(100),
        supabase.from('likes').select('to_user').eq('from_user', user.id),
        supabase.from('user_blocks').select('blocked_id').eq('blocker_id', user.id),
        supabase.from('user_passes').select('passed_user_id').eq('user_id', user.id),
      ]);
      if (mine.error) throw mine.error;
      if (people.error) throw people.error;
      if (likes.error) throw likes.error;
      if (blocks.error) throw blocks.error;
      if (passes.error) throw passes.error;

      const me = mine.data as MyProfile | null;
      if (!me?.is_complete) {
        router.replace('/profile');
        return;
      }
      setMyProfile(me);
      setLikedIds((likes.data ?? []).map(row => row.to_user));
      setBlockedIds((blocks.data ?? []).map(row => row.blocked_id));
      setPassedIds((passes.data ?? []).map(row => row.passed_user_id));
      setMembers(((people.data ?? []) as Member[]).filter(person => isCompatible(me, person)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load people right now.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  const visibleMembers = useMemo(() => {
    const filtered = members.filter(person =>
      !likedIds.includes(person.id) &&
      !blockedIds.includes(person.id) &&
      !passedIds.includes(person.id) &&
      (!cityFilter.trim() || person.city.toLowerCase().includes(cityFilter.trim().toLowerCase()))
    );
    if (sortOrder === 'age-youngest') filtered.sort((a, b) => a.age - b.age);
    if (sortOrder === 'age-oldest') filtered.sort((a, b) => b.age - a.age);
    if (sortOrder === 'name') filtered.sort((a, b) => a.display_name.localeCompare(b.display_name));
    return filtered;
  }, [members, likedIds, blockedIds, passedIds, cityFilter, sortOrder]);

  async function like(person: Member) {
    if (!myProfile) return;
    setBusyId(person.id);
    setNotice('');
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace('/auth'); return; }
      const { error: likeError } = await supabase.from('likes').insert({ from_user: user.id, to_user: person.id });
      if (likeError && likeError.code !== '23505') throw likeError;

      const { data: reciprocal, error: reciprocalError } = await supabase
        .from('likes').select('id').eq('from_user', person.id).eq('to_user', user.id).maybeSingle();
      if (reciprocalError) throw reciprocalError;

      if (reciprocal) {
        const [first, second] = [user.id, person.id].sort();
        const { error: matchError } = await supabase.from('matches').upsert(
          { user_one: first, user_two: second },
          { onConflict: 'user_one,user_two', ignoreDuplicates: true }
        );
        if (matchError) throw matchError;
        setNotice(`It’s a match with ${person.display_name}! You both liked each other.`);
      } else {
        setNotice(`You liked ${person.display_name}. If they like you too, you’ll match.`);
      }
      setLikedIds(current => [...current, person.id]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send your like. Please try again.');
    } finally {
      setBusyId('');
    }
  }

  async function block(person: Member) {
    const confirmed = window.confirm(`Block ${person.display_name}? They will be removed from your discovery list.`);
    if (!confirmed) return;
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace('/auth'); return; }
    const { error: blockError } = await supabase.from('user_blocks').insert({ blocker_id: user.id, blocked_id: person.id });
    if (blockError && blockError.code !== '23505') { setError(blockError.message); return; }
    setBlockedIds(current => [...current, person.id]);
    setNotice(`${person.display_name} has been blocked.`);
  }

  async function report(person: Member) {
    const reason = window.prompt('Why are you reporting this profile? Enter: fake_profile, harassment, inappropriate_content, spam, underage, or other');
    if (!reason) return;
    const allowed = ['fake_profile', 'harassment', 'inappropriate_content', 'spam', 'underage', 'other'];
    const normalized = reason.trim().toLowerCase();
    if (!allowed.includes(normalized)) { setError('Please enter one of the listed report reasons.'); return; }
    const details = window.prompt('Add any helpful details (optional, max 2000 characters).') ?? '';
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace('/auth'); return; }
    const { error: reportError } = await supabase.from('user_reports').insert({ reporter_id: user.id, reported_id: person.id, reason: normalized, details: details.slice(0, 2000) || null });
    if (reportError) { setError(reportError.message); return; }
    setNotice('Thank you. Your report has been submitted for review.');
  }

  async function pass(id: string) {
    if (busyId) return;
    setBusyId(id);
    setError('');
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace('/auth'); return; }
      const { error: passError } = await supabase
        .from('user_passes')
        .upsert({ user_id: user.id, passed_user_id: id }, { onConflict: 'user_id,passed_user_id', ignoreDuplicates: true });
      if (passError) throw passError;
      setPassedIds(current => current.includes(id) ? current : [...current, id]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save this decision. Please try again.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <main className="dashboard-shell">
      <header className="dashboard-nav">
        <Link className="brand" href="/">VELO<span>.</span></Link>
        <nav aria-label="Main navigation">
          <Link href="/dashboard">Overview</Link>
          <Link href="/profile">My profile</Link>
          <Link className="active" href="/discover">Discover</Link><Link href="/matches">Matches</Link>
        <NotificationBell /></nav>
        <button className="dashboard-signout" onClick={async () => { await createClient().auth.signOut(); router.replace('/'); }}>Sign out ↗</button>
      </header>
      <section className="discover-main">
        <div className="discover-heading">
          <div>
            <div className="eyebrow"><i /> A MORE THOUGHTFUL WAY TO MEET</div>
            <h1>People worth<br /><em>getting to know.</em></h1>
            <p>Discover complete profiles that fit what you’re both looking for.</p>
          </div>
          <div className="discover-search">
            <label htmlFor="city-filter">Explore by city</label>
            <input id="city-filter" value={cityFilter} onChange={event => setCityFilter(event.target.value)} placeholder="Filter by city…" />
            <label htmlFor="discover-sort">Arrange introductions</label>
            <select id="discover-sort" value={sortOrder} onChange={event => setSortOrder(event.target.value)}>
              <option value="recommended">Recommended</option>
              <option value="age-youngest">Age: youngest first</option>
              <option value="age-oldest">Age: oldest first</option>
              <option value="name">Name: A to Z</option>
            </select>
            <span className="discover-result-count">{visibleMembers.length} {visibleMembers.length === 1 ? 'introduction' : 'introductions'} to explore</span>
          </div>
        </div>

        {notice && <p className="discover-notice" role="status">{notice}</p>}
        {error && <p className="discover-error" role="alert">{error}</p>}
        {loading ? <p className="dashboard-status">Finding people who may be right for you…</p> :
          visibleMembers.length ? (
            <div className="discover-grid">
              {visibleMembers.map(person => (
                <article className="member-card" key={person.id}>
                  <div className="member-photo">
                    {person.avatar_url ? <img src={person.avatar_url} alt={person.display_name} /> : <span>{person.display_name.slice(0, 1).toUpperCase()}</span>}
                    <div className="member-photo-shade" />
                    <div className="member-name"><h2>{person.display_name}, {person.age}</h2><p>{person.city}</p><span className="member-fit-label">MUTUAL PREFERENCES</span></div>
                  </div>
                  <div className="member-details">
                    <p>{person.bio || 'Still writing their introduction.'}</p>
                    <div className="member-actions">
                      <button className="member-pass" onClick={() => pass(person.id)} disabled={busyId === person.id}>Not now</button>
                      <button className="member-safety" onClick={() => void report(person)}>Report</button>
                      <button className="member-safety" onClick={() => void block(person)}>Block</button>
                      <button className="button button-primary member-like" onClick={() => like(person)} disabled={busyId === person.id}>{busyId === person.id ? 'Sending…' : 'Like ♡'}</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="discover-empty">
              <div className="empty-mark">V.</div>
              <h2>{cityFilter ? 'No one in that city just yet.' : 'Your next introduction is on its way.'}</h2>
              <p>{cityFilter ? 'Try another city or clear the filter to see more people.' : 'There are no new compatible profiles to show right now. Check back soon as more people join VELO.'}</p>
              {(cityFilter || sortOrder !== 'recommended') && <button className="member-pass" onClick={() => { setCityFilter(''); setSortOrder('recommended'); }}>Reset discovery filters</button>}{!cityFilter && members.length === 0 && <Link className="button button-primary" href="/profile">Review my profile ↗</Link>}
            </div>
          )}
        <footer className="dashboard-footer"><span>VELO<span className="footer-dot">.</span></span><span>Meet with intention.</span><span>© {new Date().getFullYear()} VELO</span></footer>
      </section>
    </main>
  );
}
