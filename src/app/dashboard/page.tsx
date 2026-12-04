'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import PushNotificationToggle from '@/components/PushNotificationToggle';

type Profile = {
  display_name: string | null;
  city: string | null;
  bio: string | null;
  birth_date: string | null;
  gender: string | null;
  interested_in: string[] | null;
  avatar_url: string | null;
  is_complete: boolean | null;
};

export default function DashboardPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [matchCount, setMatchCount] = useState(0);
  const [likesCount, setLikesCount] = useState(0);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const supabase = createClient();
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();
        if (authError || !user) {
          router.replace('/auth');
          return;
        }
        const [profileRes, matchesRes, likesRes, alertsRes] = await Promise.all([
          supabase
            .from('profiles')
            .select('display_name, city, bio, birth_date, gender, interested_in, avatar_url, is_complete')
            .eq('id', user.id)
            .maybeSingle(),
          supabase
            .from('matches')
            .select('id', { count: 'exact', head: true })
            .or(`user_one.eq.${user.id},user_two.eq.${user.id}`),
          supabase
            .from('likes')
            .select('to_user', { count: 'exact', head: true })
            .eq('from_user', user.id),
          supabase
            .from('notifications')
            .select('id', { count: 'exact', head: true })
            .eq('recipient_id', user.id)
            .is('read_at', null),
        ]);
        if (profileRes.error) throw profileRes.error;
        if (active) {
          setEmail(user.email ?? '');
          setIsAdmin(user.app_metadata?.role === 'admin');
          setProfile(profileRes.data as Profile | null);
          setMatchCount(matchesRes.count ?? 0);
          setLikesCount(likesRes.count ?? 0);
          setUnreadAlerts(alertsRes.count ?? 0);
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Could not load your dashboard.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [router]);

  const fields = profile
    ? [
        profile.display_name,
        profile.birth_date,
        profile.gender,
        profile.interested_in?.length ? profile.interested_in : null,
        profile.city,
        profile.bio,
        profile.avatar_url,
      ]
    : [];
  const completed = fields.filter(Boolean).length;
  const progress = Math.round((completed / 7) * 100);
  const ready = Boolean(profile?.is_complete) || progress === 100;

  return (
    <div className="member-shell">
      <MemberNav isAdmin={isAdmin} />
      <main className="page-main">
        <section className="dashboard-welcome">
          <div>
            <span className="eyebrow-line">Overview</span>
            <h1>
              {profile?.display_name ? (
                <>
                  Welcome back, <em>{profile.display_name}.</em>
                </>
              ) : (
                <>
                  Good to have <em>you here.</em>
                </>
              )}
            </h1>
            <p className="dashboard-welcome-meta">
              {email ? `Signed in as ${email}` : 'Your space for meaningful connections.'}
            </p>
          </div>
          <Link className="btn-primary" href={ready ? '/discover' : '/profile'}>
            {ready ? 'Open discovery ↗' : 'Complete profile ↗'}
          </Link>
        </section>

        {loading ? (
          <p className="status-text">Preparing your space…</p>
        ) : error ? (
          <p className="banner-error" role="alert">
            {error}
          </p>
        ) : (
          <div className="dashboard-grid">
            <article className="surface-card">
              <div className="progress-header">
                <span className="eyebrow-line">Profile status</span>
                <span className="progress-pct tabular-nums">{progress}%</span>
              </div>
              <h2>{ready ? 'You’re visible in discovery.' : 'Finish your profile card.'}</h2>
              <p>
                {ready
                  ? 'Your profile is complete. Compatible members can discover and match with you.'
                  : 'Complete all 7 profile details and upload a photo to start matching.'}
              </p>
              <div className="progress-track">
                <span style={{ width: `${progress}%` }} />
              </div>
              <div className="progress-caption tabular-nums">
                <span>Profile completion</span>
                <span>{completed} of 7 details</span>
              </div>
              <div className="card-action-row">
                <Link className="btn-primary" href="/profile">
                  {profile ? 'Edit profile ↗' : 'Create profile ↗'}
                </Link>
                <Link className="text-anchor" href="/matches">
                  View matches
                </Link>
              </div>

              <div className="dashboard-push">
                <span className="eyebrow-line">Message alerts</span>
                <p>Get notified when a mutual match sends a new message.</p>
                <PushNotificationToggle />
              </div>
            </article>

            <article className="surface-card">
              <span className="eyebrow-line">Activity</span>
              <h2>Your connections at a glance.</h2>
              <p>Live totals synced with your VELO account.</p>
              <div className="dashboard-stats-list">
                <Link href="/matches" className="dashboard-stat-row">
                  <span>Mutual matches</span>
                  <strong className="tabular-nums">{matchCount}</strong>
                </Link>
                <Link href="/discover" className="dashboard-stat-row">
                  <span>Likes sent</span>
                  <strong className="tabular-nums">{likesCount}</strong>
                </Link>
                <Link href="/notifications" className="dashboard-stat-row">
                  <span>Unread alerts</span>
                  <strong className="tabular-nums">{unreadAlerts}</strong>
                </Link>
              </div>
              <div className="card-action-row">
                <Link className="text-anchor" href={ready ? '/discover' : '/profile'}>
                  {ready ? 'Browse compatible profiles →' : 'Update your introduction →'}
                </Link>
              </div>
            </article>

            <article className="surface-card dashboard-feature">
              <div>
                <span className="eyebrow-line">Discovery</span>
                <h2>
                  Meaningful connections. <em>Not endless guesswork.</em>
                </h2>
                <p>
                  Filter by city, switch between card-stack and grid views, and chat immediately
                  when interest is mutual.
                </p>
              </div>
              <Link className="btn-secondary" href={ready ? '/discover' : '/profile'}>
                {ready ? 'Explore compatible people →' : 'Finish your profile →'}
              </Link>
            </article>
          </div>
        )}
      </main>

      <footer className="member-footer">
        <Link className="brand" href="/">
          VELO<span>.</span>
        </Link>
        <span>Meet people worth knowing.</span>
        <span>© {new Date().getFullYear()} VELO</span>
      </footer>
    </div>
  );
}
