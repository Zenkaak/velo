'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

type NotificationRow = {
  id: string;
  actor_id: string;
  match_id: string;
  notification_type: string;
  created_at: string;
  read_at: string | null;
};
type Actor = { id: string; display_name: string; avatar_url: string | null };

export default function NotificationsPage() {
  const router = useRouter();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [actors, setActors] = useState<Record<string, Actor>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const supabase = createClient();
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) { router.replace('/auth'); return; }
      const { data, error: queryError } = await supabase
        .from('notifications')
        .select('id, actor_id, match_id, notification_type, created_at, read_at')
        .eq('recipient_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (queryError) throw queryError;
      const rows = (data ?? []) as NotificationRow[];
      setItems(rows);
      const actorIds = [...new Set(rows.map(row => row.actor_id))];
      if (actorIds.length) {
        const { data: people, error: peopleError } = await supabase
          .from('discover_profiles')
          .select('id, display_name, avatar_url')
          .in('id', actorIds);
        if (peopleError) throw peopleError;
        setActors(Object.fromEntries(((people ?? []) as Actor[]).map(person => [person.id, person])));
      } else {
        setActors({});
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let cancelled = false;
    void supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user || cancelled) return;
      channel = supabase.channel('notifications-feed')
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${user.id}`
        }, () => { void load(); })
        .subscribe();
    });
    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [load]);

  async function markAllRead() {
    const unreadIds = items.filter(item => !item.read_at).map(item => item.id);
    if (!unreadIds.length) return;
    const { error: updateError } = await createClient()
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .in('id', unreadIds);
    if (updateError) { setError(updateError.message); return; }
    setItems(current => current.map(item => ({ ...item, read_at: item.read_at ?? new Date().toISOString() })));
  }

  async function signOut() {
    await createClient().auth.signOut();
    router.replace('/');
  }

  const unreadCount = items.filter(item => !item.read_at).length;

  return (
    <main className="dashboard-shell">
      <header className="dashboard-nav">
        <Link className="brand" href="/">VELO<span>.</span></Link>
        <nav aria-label="Main navigation">
          <Link href="/dashboard">Overview</Link>
          <Link href="/profile">My profile</Link>
          <Link href="/discover">Discover</Link>
          <Link href="/matches">Matches</Link>
          <Link className="active" href="/notifications">Alerts</Link>
        </nav>
        <button className="dashboard-signout" onClick={signOut}>Sign out ↗</button>
      </header>
      <section className="notifications-main">
        <div className="notifications-heading">
          <div className="eyebrow"><i /> YOUR VELO UPDATES</div>
          <h1>A little <em>something.</em></h1>
          <p>New messages and activity from your connections.</p>
          {unreadCount > 0 && <button className="notification-mark-all" onClick={markAllRead}>Mark all as read</button>}
        </div>
        {error && <p className="discover-error" role="alert">{error}</p>}
        {loading ? <p className="dashboard-status">Checking your updates…</p> : items.length ? (
          <div className="notification-list">
            {items.map(item => {
              const actor = actors[item.actor_id];
              return (
                <Link className={item.read_at ? 'notification-item' : 'notification-item unread'} href={item.notification_type === 'new_match' ? '/matches' : `/messages/${item.match_id}`} key={item.id} onClick={() => { if (!item.read_at) void createClient().from("notifications").update({ read_at: new Date().toISOString() }).eq("id", item.id); }}>
                  <div className="notification-avatar">
                    {actor?.avatar_url ? <img src={actor.avatar_url} alt="" /> : (actor?.display_name?.slice(0, 1).toUpperCase() ?? '♡')}
                  </div>
                  <div className="notification-copy">
                    <strong>{item.notification_type === 'new_match' ? `You and ${actor?.display_name ?? 'someone'} liked each other` : `${actor?.display_name ?? 'Someone'} sent you a message`}</strong>
                    <span>{item.notification_type === 'new_match' ? 'You have a new mutual match. Say hello.' : 'Open your conversation to reply.'}</span>
                    <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</time>
                  </div>
                  {!item.read_at && <span className="notification-unread-dot" aria-label="Unread" />}
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="discover-empty">
            <div className="empty-mark">♡</div>
            <h2>All quiet for now.</h2>
            <p>When you match with someone or receive a message, you’ll find an alert here.</p>
            <Link className="button button-primary" href="/matches">View matches ↗</Link>
          </div>
        )}
        <footer className="dashboard-footer"><span>VELO<span className="footer-dot">.</span></span><span>Meet with intention.</span><span>© {new Date().getFullYear()} VELO</span></footer>
      </section>
    </main>
  );
}
