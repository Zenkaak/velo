'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import MemberProfileModal, {
  formatRelativeActive,
  type MemberProfileModalData,
} from '@/components/MemberProfileModal';

type NotificationRow = {
  id: string;
  actor_id: string;
  match_id: string;
  notification_type: string;
  created_at: string;
  read_at: string | null;
};

type Actor = {
  id: string;
  display_name: string;
  avatar_url: string | null;
};

type LikedByMember = MemberProfileModalData & {
  age: number;
  gender: string;
  interested_in: string[] | null;
  city: string;
  liked_at: string;
};

type MyProfile = {
  gender: string | null;
  interested_in: string[] | null;
};

type LikesTab = 'type' | 'all' | 'recent' | 'alerts';

function isCompatible(me: MyProfile | null, person: LikedByMember) {
  if (!me?.gender || !me.interested_in?.length) return true;
  const target = me.interested_in[0];
  const myGenderMatch =
    target === 'everyone' ||
    (target === 'men' && person.gender === 'man') ||
    (target === 'women' && person.gender === 'woman') ||
    (target === 'non-binary' && person.gender === 'non-binary');

  const theirTarget = person.interested_in?.[0];
  const theirMatch =
    !theirTarget ||
    theirTarget === 'everyone' ||
    (theirTarget === 'men' && me.gender === 'man') ||
    (theirTarget === 'women' && me.gender === 'woman') ||
    (theirTarget === 'non-binary' && me.gender === 'non-binary');

  return myGenderMatch && theirMatch;
}

export default function NotificationsPage() {
  const router = useRouter();
  const [tab, setTab] = useState<LikesTab>('all');
  const [myProfile, setMyProfile] = useState<MyProfile | null>(null);
  const [pendingLikes, setPendingLikes] = useState<LikedByMember[]>([]);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [actors, setActors] = useState<Record<string, Actor>>({});
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [detailMember, setDetailMember] = useState<LikedByMember | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [matchedBanner, setMatchedBanner] = useState<{ matchId: string; name: string } | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const supabase = createClient();
    try {
      const {
        data: { session },
        error: authError,
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (authError || !user) {
        router.replace('/auth');
        return;
      }

      const { data, error: feedError } = await supabase.rpc('get_likes_alerts_feed');
      if (feedError) throw feedError;
      if (!data) throw new Error('Your likes and alerts are unavailable. Please try again.');

      const feed = data as {
        profile: MyProfile | null;
        pending_likes: LikedByMember[];
        notifications: Array<NotificationRow & { actor: Actor | null }>;
      };
      setMyProfile(feed.profile ?? null);
      setPendingLikes(feed.pending_likes ?? []);
      const rows = feed.notifications ?? [];
      setItems(rows);
      setActors(Object.fromEntries(
        rows.flatMap(row => row.actor ? [[row.actor_id, row.actor] as const] : [])
      ));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load likes and alerts.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let cancelled = false;
    void supabase.auth.getSession().then(({ data: { session } }) => {
      const user = session?.user;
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

  async function matchBack(person: LikedByMember) {
    if (busyId) return;
    setBusyId(person.id);
    setError('');
    setMatchedBanner(null);
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        router.replace('/auth');
        return;
      }

      const { error: likeError } = await supabase
        .from('likes')
        .insert({ from_user: user.id, to_user: person.id });
      if (likeError && likeError.code !== '23505') throw likeError;

      const [first, second] = [user.id, person.id].sort();
      const { error: matchError } = await supabase
        .from('matches')
        .upsert(
          { user_one: first, user_two: second },
          { onConflict: 'user_one,user_two', ignoreDuplicates: true }
        );
      if (matchError) throw matchError;

      const { data: matchRow } = await supabase
        .from('matches')
        .select('id')
        .eq('user_one', first)
        .eq('user_two', second)
        .maybeSingle();

      setPendingLikes(current => current.filter(item => item.id !== person.id));
      setDetailMember(curr => (curr?.id === person.id ? null : curr));
      if (matchRow?.id) {
        setMatchedBanner({ matchId: String(matchRow.id), name: person.display_name });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not confirm this match.');
    } finally {
      setBusyId('');
    }
  }

  async function passLike(personId: string) {
    if (busyId) return;
    setBusyId(personId);
    setError('');
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        router.replace('/auth');
        return;
      }
      const { error: passError } = await supabase
        .from('user_passes')
        .upsert(
          { user_id: user.id, passed_user_id: personId },
          { onConflict: 'user_id,passed_user_id', ignoreDuplicates: true }
        );
      if (passError) throw passError;
      setPendingLikes(current => current.filter(item => item.id !== personId));
      setDetailMember(curr => (curr?.id === personId ? null : curr));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update your choice.');
    } finally {
      setBusyId('');
    }
  }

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

  const visibleLikes = useMemo(() => {
    const base = [...pendingLikes];
    if (tab === 'type') {
      return base.filter(person => isCompatible(myProfile, person));
    }
    if (tab === 'recent') {
      return base.sort((a, b) => new Date(b.liked_at).getTime() - new Date(a.liked_at).getTime());
    }
    return base;
  }, [myProfile, pendingLikes, tab]);

  return (
    <div className="member-shell">
      <MemberNav />
      <main className="page-main page-main-narrow">
        <div className="page-header" style={{ borderBottom: 0, paddingBottom: 4, marginBottom: 12 }}>
          <div className="likes-title-row">
            <h1>{tab === 'alerts' ? 'Alerts' : 'Likes'}</h1>
            <span className="likes-count-pill tabular-nums">
              {tab === 'alerts' ? unreadCount : pendingLikes.length}
            </span>
          </div>
          {tab === 'alerts' && unreadCount > 0 && (
            <button type="button" className="btn-secondary" onClick={markAllRead}>
              Mark read
            </button>
          )}
        </div>

        <div className="likes-filter-row" role="tablist" aria-label="Filter likes and alerts">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'type'}
            className={tab === 'type' ? 'likes-filter-pill active' : 'likes-filter-pill'}
            onClick={() => setTab('type')}
          >
            Your Type
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'all'}
            className={tab === 'all' ? 'likes-filter-pill active tabular-nums' : 'likes-filter-pill tabular-nums'}
            onClick={() => setTab('all')}
          >
            All Likes{pendingLikes.length > 0 ? ` · ${pendingLikes.length}` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'recent'}
            className={tab === 'recent' ? 'likes-filter-pill active' : 'likes-filter-pill'}
            onClick={() => setTab('recent')}
          >
            Most Recent
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'alerts'}
            className={
              tab === 'alerts' ? 'likes-filter-pill active tabular-nums' : 'likes-filter-pill tabular-nums'
            }
            onClick={() => setTab('alerts')}
          >
            Alerts{unreadCount > 0 ? ` · ${unreadCount}` : ''}
          </button>
        </div>

        {matchedBanner && (
          <div className="match-celebration-banner" role="status">
            <div>
              <strong>It’s a match with {matchedBanner.name}</strong>
              <span>You both liked each other. Your private chat is open now.</span>
            </div>
            <Link className="btn-secondary" href={`/messages/${matchedBanner.matchId}`}>
              Say hello ↗
            </Link>
          </div>
        )}

        {error && (
          <p className="banner-error" role="alert">
            {error}
          </p>
        )}

        {loading ? (
          <p className="status-text">Loading likes and alerts…</p>
        ) : tab === 'alerts' ? (
          items.length ? (
            <div className="notification-list">
              {items.map(item => {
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
                        <Image unoptimized width={1200} height={1200}
                          src={actor.avatar_url}
                          alt=""
                          loading="lazy"
                          decoding="async"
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
              <h2>All quiet for now.</h2>
              <p>When you match with someone or receive a message, you’ll find an alert here.</p>
              <Link className="btn-dark-pill" href="/discover" style={{ maxWidth: 260, marginInline: 'auto' }}>
                Discover More Profiles
              </Link>
            </div>
          )
        ) : visibleLikes.length ? (
          <>
            <div className="likes-grid">
              {visibleLikes.map(person => (
                <article key={person.id} className="likes-portrait-card">
                  {person.avatar_url && !brokenImages[person.id] ? (
                    <Image unoptimized width={1200} height={1200}
                      src={person.avatar_url}
                      alt={`${person.display_name}, ${person.age}`}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      style={{ cursor: 'pointer' }}
                      onClick={() => setDetailMember(person)}
                      onError={() =>
                        setBrokenImages(current => ({ ...current, [person.id]: true }))
                      }
                    />
                  ) : (
                    <span className="swipe-card-monogram" onClick={() => setDetailMember(person)} style={{ cursor: 'pointer' }}>
                      {person.display_name.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="likes-portrait-scrim" style={{ pointerEvents: 'none' }} />
                  <div className="likes-portrait-overlay">
                    <div className="swipe-status-pill" style={{ marginBottom: 6 }}>
                      <span className="swipe-active-dot" aria-hidden="true" />
                      <span>{formatRelativeActive(person.last_active_at)}</span>
                    </div>
                    <button
                      type="button"
                      className="name-detail-btn"
                      onClick={() => setDetailMember(person)}
                    >
                      <strong className="tabular-nums">
                        {person.display_name.split(' ')[0]}, {person.age}
                      </strong>
                    </button>
                    <span>{person.city || 'Nearby'}</span>
                    {person.first_impression && (
                      <span style={{ display: 'block', marginTop: 6, padding: '7px 9px', borderRadius: 10, background: 'rgba(255,255,255,0.16)', fontSize: 12, lineHeight: 1.35 }}>
                        “{person.first_impression}”
                      </span>
                    )}
                    <div className="likes-card-actions">
                      <button
                        type="button"
                        className="likes-mini-btn pass"
                        aria-label={`Pass on ${person.display_name}`}
                        disabled={Boolean(busyId)}
                        onClick={() => void passLike(person.id)}
                      >
                        ✕
                      </button>
                      <button
                        type="button"
                        className="likes-mini-btn like"
                        aria-label={`Match with ${person.display_name}`}
                        disabled={Boolean(busyId)}
                        onClick={() => void matchBack(person)}
                      >
                        ♥ Match
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            <div style={{ marginTop: 18 }}>
              <Link className="btn-dark-pill" href="/discover">
                Discover More Profiles
              </Link>
            </div>
          </>
        ) : (
          <div className="empty-state">
            <h2>{tab === 'type' && pendingLikes.length > 0 ? 'No matches for this filter yet.' : 'No new likes waiting yet.'}</h2>
            <p>
              {tab === 'type' && pendingLikes.length > 0
                ? 'Switch back to All Likes or keep swiping to meet more people.'
                : 'Every person who likes your profile shows up right here—free to see and match back.'}
            </p>
            <Link className="btn-dark-pill" href="/discover" style={{ maxWidth: 280, marginInline: 'auto' }}>
              Discover More Profiles
            </Link>
          </div>
        )}

        {detailMember && (
          <MemberProfileModal
            member={detailMember}
            busy={Boolean(busyId)}
            likeLabel="Match ♥"
            onClose={() => setDetailMember(null)}
            onLike={() => void matchBack(detailMember)}
            onPass={() => void passLike(detailMember.id)}
          />
        )}
      </main>
    </div>
  );
}
