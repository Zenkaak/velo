'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';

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
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const supabase = createClient();
    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();
      if (authError || !user) {
        router.replace('/auth');
        return;
      }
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
      channel = supabase
        .channel('notifications-feed')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'notifications',
            filter: `recipient_id=eq.${user.id}`,
          },
          () => {
            void load();
          }
        )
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
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setItems(current =>
      current.map(item => ({ ...item, read_at: item.read_at ?? new Date().toISOString() }))
    );
  }

  const unreadCount = items.filter(item => !item.read_at).length;
  const visibleItems = filter === 'unread' ? items.filter(item => !item.read_at) : items;

  return (
    <div className="member-shell">
      <MemberNav />
      <main className="page-main page-main-narrow">
        <div className="page-header">
          <div>
            <h1>Alerts</h1>
          </div>
          <div className="discover-controls-row">
            <div className="view-mode-switch" role="tablist" aria-label="Filter alerts">
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'all'}
                className={filter === 'all' ? 'selected' : ''}
                onClick={() => setFilter('all')}
              >
                All
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'unread'}
                className={filter === 'unread' ? 'selected' : ''}
                onClick={() => setFilter('unread')}
              >
                Unread · {unreadCount}
              </button>
            </div>
            {unreadCount > 0 && (
              <button type="button" className="btn-secondary" onClick={markAllRead}>
                Mark read
              </button>
            )}
          </div>
        </div>

        {error && (
          <p className="banner-error" role="alert">
            {error}
          </p>
        )}

        {loading ? (
          <p className="status-text">Checking your updates…</p>
        ) : visibleItems.length ? (
          <div className="notification-list">
            {visibleItems.map(item => {
              const actor = actors[item.actor_id];
              return (
                <Link
                  className={item.read_at ? 'notification-item' : 'notification-item unread'}
                  href={
                    item.notification_type === 'new_match' ? '/matches' : `/messages/${item.match_id}`
                  }
                  key={item.id}
                  onClick={() => {
                    if (!item.read_at) {
                      void createClient()
                        .from('notifications')
                        .update({ read_at: new Date().toISOString() })
                        .eq('id', item.id);
                    }
                  }}
                >
                  <div className="notification-avatar">
                    {actor?.avatar_url && !brokenImages[item.actor_id] ? (
                      <img
                        src={actor.avatar_url}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImages(current => ({ ...current, [item.actor_id]: true }))
                        }
                      />
                    ) : (
                      actor?.display_name?.slice(0, 1).toUpperCase() ?? 'V'
                    )}
                  </div>
                  <div className="notification-copy">
                    <strong>
                      {item.notification_type === 'new_match'
                        ? `You and ${actor?.display_name ?? 'someone'} liked each other`
                        : `${actor?.display_name ?? 'Someone'} sent you a message`}
                    </strong>
                    <span>
                      {item.notification_type === 'new_match'
                        ? 'You have a new mutual match. Say hello.'
                        : 'Open your conversation to reply.'}
                    </span>
                    <time dateTime={item.created_at} className="tabular-nums">
                      {new Date(item.created_at).toLocaleString([], {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </time>
                  </div>
                  {!item.read_at && <span className="notification-unread-label">Unread</span>}
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="empty-state">
            <h2>{filter === 'unread' && items.length > 0 ? 'You’re all caught up.' : 'All quiet for now.'}</h2>
            <p>
              {filter === 'unread' && items.length > 0
                ? 'Every alert has been read.'
                : 'When you match with someone or receive a message, you’ll find an alert here.'}
            </p>
            {filter === 'unread' && items.length > 0 ? (
              <button type="button" className="btn-primary" onClick={() => setFilter('all')}>
                Show all alerts
              </button>
            ) : (
              <Link className="btn-primary" href="/matches">
                View matches ↗
              </Link>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
