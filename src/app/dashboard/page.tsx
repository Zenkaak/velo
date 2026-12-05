'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import PushNotificationToggle from '@/components/PushNotificationToggle';
import PWAInstallButton from '@/components/PWAInstallButton';
import { DashboardSkeleton } from '@/components/VeloLoader';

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
        const { data: { session }, error: authError } = await supabase.auth.getSession();
        const user = session?.user;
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
        if (active) setError(e instanceof Error ? e.message : 'Could not load your overview.');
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
      <main className="page-main page-main-narrow">
        <div className="page-header">
          <div>
            <h1>
              {profile?.display_name ? (
                <>
                  Hi, <em>{profile.display_name}.</em>
                </>
              ) : (
                'Overview'
              )}
            </h1>
            {email && <p className="page-lead">{email}</p>}
          </div>
          <div className="dash-header-actions">
            <Link className="btn-secondary" href="/profile">
              Profile
            </Link>
            <Link className="btn-primary" href={ready ? '/discover' : '/profile'}>
              {ready ? 'Swipe now ↗' : 'Complete profile ↗'}
            </Link>
          </div>
        </div>

        {loading ? (
          <DashboardSkeleton />
        ) : error ? (
          <p className="banner-error" role="alert">
            {error}
          </p>
        ) : (
          <div className="dash-stack">
            <PWAInstallButton variant="dashboard" label="Install app" />
            <div className="kpi-strip-card">
              <Link href="/matches" className="kpi-strip-item">
                <strong className="tabular-nums">{matchCount}</strong>
                <span>Matches</span>
              </Link>
              <Link href="/discover" className="kpi-strip-item">
                <strong className="tabular-nums">{likesCount}</strong>
                <span>Likes sent</span>
              </Link>
              <Link href="/notifications" className="kpi-strip-item">
                <strong className="tabular-nums">{unreadAlerts}</strong>
                <span>Unread alerts</span>
              </Link>
            </div>

            <div className="dashboard-grid">
              <div className="settings-menu-card">
                <Link href="/profile" className="settings-menu-row">
                  <div>
                    <strong>Edit profile &amp; photo</strong>
                    <span className="tabular-nums">
                      {ready ? '100% complete · Visible in discovery' : `${progress}% complete`}
                    </span>
                  </div>
                  <span className="settings-chevron" aria-hidden="true">›</span>
                </Link>
                <Link href="/discover" className="settings-menu-row">
                  <div>
                    <strong>Discovery preferences</strong>
                    <span>
                      {profile?.interested_in?.[0]
                        ? `Showing ${profile.interested_in[0]} · ${profile.city ?? 'All cities'}`
                        : 'Set who you want to meet'}
                    </span>
                  </div>
                  <span className="settings-chevron" aria-hidden="true">›</span>
                </Link>
                <Link href="/matches" className="settings-menu-row">
                  <div>
                    <strong>Matches &amp; conversations</strong>
                    <span className="tabular-nums">{matchCount} active mutual matches</span>
                  </div>
                  <span className="settings-chevron" aria-hidden="true">›</span>
                </Link>
                <Link href="/notifications" className="settings-menu-row">
                  <div>
                    <strong>Alerts inbox</strong>
                    <span className="tabular-nums">{unreadAlerts} unread updates</span>
                  </div>
                  <span className="settings-chevron" aria-hidden="true">›</span>
                </Link>
              </div>

              <article className="surface-card">
                <div className="progress-header">
                  <h2>Push alerts</h2>
                  <span className="progress-pct tabular-nums">{progress}%</span>
                </div>
                <p>Get notified on this device when someone matches or messages you.</p>
                <div className="progress-track">
                  <span style={{ width: `${progress}%` }} />
                </div>
                <div style={{ marginTop: 16 }}>
                  <PushNotificationToggle />
                </div>
              </article>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
