'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import type { MemberProfileModalData } from '@/components/MemberProfileModal';
import { loadMemberSettings, patchMemberSettings } from '@/lib/member-settings';
import { formatPresenceStatus, useOnlineUsers } from '@/lib/presence';
import { triggerPushNotification } from '@/lib/push-client';
import { AlertsListSkeleton, LikesGridSkeleton } from '@/components/VeloLoader';
import { isOptimizableImageUrl } from '@/lib/image-optimize';
import {
  DEFAULT_PREFS,
  DEFAULT_SETTINGS,
  isUnlimitedDistance,
  normalizePrefs,
  normalizeSettings,
  type VeloPrefsState,
  type VeloSettingsState,
} from '@/lib/velo-local';

const LikesFilterModal = dynamic(() => import('@/components/LikesFilterModal'), { ssr: false });
const MemberProfileModal = dynamic(() => import('@/components/MemberProfileModal'), { ssr: false });
const TierPerksSheet = dynamic(
  () => import('@/components/SwipeExtrasModals').then(mod => mod.TierPerksSheet),
  { ssr: false }
);

type NotificationRow = {
  id: string;
  actor_id: string | null;
  match_id: string | null;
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
  age: number | null;
  gender: string | null;
  interested_in: string[] | null;
  city: string;
  liked_at: string;
  distance_km?: number | null;
  is_weekly_reveal?: boolean;
};

type WeeklyRevealState = {
  available: boolean;
  revealed_user_id: string | null;
  revealed_at: string | null;
  expires_at: string | null;
  next_available_at: string | null;
};

type MyProfile = {
  gender: string | null;
  interested_in: string[] | null;
  is_complete?: boolean | null;
};

type LikesTab = 'all' | 'type' | 'recent' | 'distance' | 'online' | 'alerts';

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

function VerifiedBadgeIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="currentColor"
      className="likes-v7-verified-icon"
      aria-label="3D-verified profile"
    >
      <path d="M12 2 9.2 4.1l-3.4-.3-.9 3.3-2.9 1.8.8 3.3-1.4 3.1 2.5 2.3.5 3.4 3.4.5L12 22l2.8-2.1 3.4.3.9-3.3 2.9-1.8-.8-3.3 1.4-3.1-2.5-2.3-.5-3.4-3.4-.5L12 2Zm-1.2 13.4-3.1-3.1 1.4-1.4 1.7 1.7 4.2-4.2 1.4 1.4-5.6 5.6Z" />
    </svg>
  );
}

function HeartIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 21.35 10.55 20.03C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35Z" />
    </svg>
  );
}

function PassIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="4" y="11" width="16" height="10" rx="2.5" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

function formatLikedDistance(distanceKm: number | null | undefined, unit: 'km' | 'mi') {
  if (typeof distanceKm !== 'number' || !Number.isFinite(distanceKm)) return null;
  if (unit === 'mi') {
    return `${Math.max(1, Math.round(distanceKm * 0.621371))} mi away`;
  }
  return `${Math.max(1, Math.round(distanceKm))} km away`;
}

function formatRelativeLikeDate(iso: string) {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return null;
  const diffHours = Math.max(0, Math.floor((Date.now() - ts) / 3_600_000));
  if (diffHours < 1) return 'Just now';
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export default function NotificationsPage() {
  const router = useRouter();
  const [tab, setTab] = useState<LikesTab>('all');
  const [lastLikesTab, setLastLikesTab] = useState<Exclude<LikesTab, 'alerts'>>('all');
  const [myProfile, setMyProfile] = useState<MyProfile | null>(null);
  const [pendingLikes, setPendingLikes] = useState<LikedByMember[]>([]);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [actors, setActors] = useState<Record<string, Actor>>({});
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [detailMember, setDetailMember] = useState<LikedByMember | null>(null);
  const memberIdRef = useRef<string | null>(null);
  const accessTokenRef = useRef<string | null>(null);
  const pendingActionIds = useRef<Set<string>>(new Set());
  const [likesFilterOpen, setLikesFilterOpen] = useState(false);
  const [likesFilterActive, setLikesFilterActive] = useState(false);
  const [likesPrefs, setLikesPrefs] = useState<VeloPrefsState>(DEFAULT_PREFS);
  const [discoveryPrefs, setDiscoveryPrefs] = useState<VeloPrefsState>(DEFAULT_PREFS);
  const [settings, setSettings] = useState<VeloSettingsState>(DEFAULT_SETTINGS);
  const [verifiedTier, setVerifiedTier] = useState<'free' | 'plus' | 'gold' | 'platinum'>('free');
  const [upgradeTierOpen, setUpgradeTierOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [matchedBanner, setMatchedBanner] = useState<{ matchId: string; name: string } | null>(null);
  const [needsProfileComplete, setNeedsProfileComplete] = useState(false);
  const [verifiedToggleBusy, setVerifiedToggleBusy] = useState(false);
  const [weeklyReveal, setWeeklyReveal] = useState<WeeklyRevealState | null>(null);
  const [claimingReveal, setClaimingReveal] = useState(false);
  const [error, setError] = useState('');
  const onlineUsers = useOnlineUsers();

  const likesUnlocked = verifiedTier === 'gold' || verifiedTier === 'platinum';
  const isAlertsMode = tab === 'alerts';

  const selectLikesSubTab = useCallback((next: Exclude<LikesTab, 'alerts'>) => {
    setLastLikesTab(next);
    setTab(next);
  }, []);

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const supabase = createClient();
      const {
        data: { session },
        error: authError,
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (authError || !user) {
        router.replace('/auth');
        return;
      }
      memberIdRef.current = user.id;
      accessTokenRef.current = session.access_token ?? null;

      const [feedResult, memberSettings, tierResult] = await Promise.all([
        supabase.rpc('get_likes_alerts_feed'),
        loadMemberSettings(supabase, user.id).catch(() => null),
        supabase.rpc('get_my_membership_tier'),
      ]);
      if (feedResult.error) throw feedResult.error;
      if (!feedResult.data) throw new Error('Your likes and alerts are unavailable. Please try again.');

      if (memberSettings?.preferences) {
        setDiscoveryPrefs(normalizePrefs(memberSettings.preferences));
      }
      if (memberSettings?.settings) {
        setSettings(normalizeSettings(memberSettings.settings));
      }
      if (!tierResult.error) {
        setVerifiedTier(
          tierResult.data === 'plus' || tierResult.data === 'gold' || tierResult.data === 'platinum'
            ? tierResult.data
            : 'free'
        );
      }

      const feed = feedResult.data as {
        profile: MyProfile | null;
        weekly_reveal?: WeeklyRevealState | null;
        pending_likes: LikedByMember[];
        notifications: Array<NotificationRow & { actor: Actor | null }>;
      };
      setMyProfile(feed.profile ?? null);
      setWeeklyReveal(feed.weekly_reveal ?? null);
      setPendingLikes(feed.pending_likes ?? []);
      const rows = feed.notifications ?? [];
      setItems(
        rows.map(row => ({
          id: row.id,
          actor_id: row.actor_id,
          match_id: row.match_id,
          notification_type: row.notification_type,
          created_at: row.created_at,
          read_at: row.read_at,
        }))
      );
      setActors(
        Object.fromEntries(
          rows.flatMap(row => (row.actor && row.actor_id ? [[row.actor_id, row.actor] as const] : []))
        )
      );
    } catch (e) {
      if (!silent) {
        setError(e instanceof Error ? e.message : 'Could not load likes and alerts.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [router]);

  const claimWeeklyReveal = useCallback(async () => {
    if (claimingReveal || likesUnlocked) return;
    setClaimingReveal(true);
    setError('');
    try {
      const { error: claimErr } = await createClient().rpc('claim_weekly_like_reveal');
      if (claimErr) throw claimErr;
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not unlock your weekly reveal right now.');
    } finally {
      setClaimingReveal(false);
    }
  }, [claimingReveal, likesUnlocked, load]);

  useEffect(() => {
    void load(false);
    let supabase: ReturnType<typeof createClient> | undefined;
    let channel: ReturnType<ReturnType<typeof createClient>['channel']> | undefined;
    let cancelled = false;
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        void load(true);
      }
    };
    const onOnline = () => {
      void load(true);
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('online', onOnline);
    try {
      supabase = createClient();
      const client = supabase;
      void client.auth.getSession().then(({ data: { session } }) => {
        const user = session?.user;
        if (!user || cancelled) return;
        channel = client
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
              void load(true);
            }
          )
          .subscribe();
      });
    } catch {
      // Missing backend config is surfaced by load()
    }
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('online', onOnline);
      if (supabase && channel) void supabase.removeChannel(channel);
    };
  }, [load]);

  async function matchBack(person: LikedByMember) {
    if (pendingActionIds.current.has(person.id)) return;
    if (myProfile && myProfile.is_complete === false) {
      setNeedsProfileComplete(true);
      setError('Complete your profile before matching back with admirers.');
      return;
    }
    pendingActionIds.current.add(person.id);

    setError('');
    setNeedsProfileComplete(false);
    setMatchedBanner(null);
    setPendingLikes(current => current.filter(item => item.id !== person.id));
    setDetailMember(curr => (curr?.id === person.id ? null : curr));

    try {
      const supabase = createClient();
      if (!memberIdRef.current || !accessTokenRef.current) {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.user) {
          router.replace('/auth');
          return;
        }
        memberIdRef.current = session.user.id;
        accessTokenRef.current = session.access_token ?? null;
      }

      const { data, error: swipeError } = await supabase.rpc('swipe_decision', {
        p_target_id: person.id,
        p_action: 'like',
      });
      if (swipeError) throw swipeError;
      const res = data as { matched?: boolean; match_id?: string | null } | null;
      if (res?.match_id) {
        setMatchedBanner({ matchId: String(res.match_id), name: person.display_name });
        void triggerPushNotification(
          {
            type: 'new_match',
            match_id: String(res.match_id),
          },
          accessTokenRef.current
        );
      }
    } catch (e) {
      setPendingLikes(current =>
        current.some(item => item.id === person.id) ? current : [person, ...current]
      );
      const msg = e instanceof Error ? e.message : 'Could not confirm this match.';
      if (/daily like limit|velo gold/i.test(msg)) {
        setUpgradeTierOpen(true);
      } else if (/complete your profile/i.test(msg)) {
        setNeedsProfileComplete(true);
        setError('Complete your profile before matching back with admirers.');
      } else {
        setError(msg);
      }
    } finally {
      pendingActionIds.current.delete(person.id);
    }
  }

  async function passLike(personId: string) {
    if (pendingActionIds.current.has(personId)) return;
    const removed = pendingLikes.find(item => item.id === personId) ?? null;
    pendingActionIds.current.add(personId);

    setError('');
    setPendingLikes(current => current.filter(item => item.id !== personId));
    setDetailMember(curr => (curr?.id === personId ? null : curr));

    try {
      const supabase = createClient();
      if (!memberIdRef.current) {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.user) {
          router.replace('/auth');
          return;
        }
        memberIdRef.current = session.user.id;
      }
      const { error: passError } = await supabase.rpc('swipe_decision', {
        p_target_id: personId,
        p_action: 'pass',
      });
      if (passError) throw passError;
    } catch (e) {
      if (removed) {
        setPendingLikes(current =>
          current.some(item => item.id === personId) ? current : [removed, ...current]
        );
      }
      setError(e instanceof Error ? e.message : 'Could not update your choice.');
    } finally {
      pendingActionIds.current.delete(personId);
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

  async function toggleVerifiedOnlyInbox() {
    if (!memberIdRef.current || verifiedToggleBusy) return;
    const prevSettings = settings;
    const prevPrefs = discoveryPrefs;
    const nextVal = !settings.photoVerifiedChat;
    const nextSettings = { ...settings, photoVerifiedChat: nextVal };
    const nextPrefs = { ...discoveryPrefs, verifiedOnly: nextVal };
    setVerifiedToggleBusy(true);
    setSettings(nextSettings);
    setDiscoveryPrefs(nextPrefs);
    setError('');
    try {
      const confirmed = await patchMemberSettings(createClient(), memberIdRef.current, {
        settings: { photoVerifiedChat: nextVal },
        preferences: { verifiedOnly: nextVal },
      });
      if (confirmed.settings) setSettings(normalizeSettings(confirmed.settings));
      if (confirmed.preferences) setDiscoveryPrefs(normalizePrefs(confirmed.preferences));
      await load(true);
    } catch (e) {
      setSettings(prevSettings);
      setDiscoveryPrefs(prevPrefs);
      setError(e instanceof Error ? e.message : 'Could not update Verified-Only filter.');
    } finally {
      setVerifiedToggleBusy(false);
    }
  }

  const unreadCount = items.filter(item => !item.read_at).length;

  const visibleLikes = useMemo(() => {
    let base = [...pendingLikes];
    if (likesFilterActive) {
      base = base.filter(person => {
        if (person.age !== null && (person.age < likesPrefs.ageMin || person.age > likesPrefs.ageMax)) return false;
        if (likesPrefs.lookingForAudience === 'Women' && person.gender !== 'woman') return false;
        if (likesPrefs.lookingForAudience === 'Men' && person.gender !== 'man') return false;
        if (likesPrefs.lookingForAudience === 'Non-binary' && person.gender !== 'non-binary') return false;
        if (
          !isUnlimitedDistance(likesPrefs.maxDistance) &&
          typeof person.distance_km === 'number' &&
          !Number.isNaN(person.distance_km)
        ) {
          const distInUnit = settings.distanceUnit === 'mi' ? person.distance_km * 0.621371 : person.distance_km;
          if (distInUnit > likesPrefs.maxDistance) return false;
        }
        const photos = [person.avatar_url, ...(person.extra_photos ?? [])].filter(Boolean);
        if (likesPrefs.minPhotos > 1 && photos.length < likesPrefs.minPhotos) return false;
        if (likesPrefs.hasBioOnly && (person.bio ?? '').trim().length < 35) return false;
        if (
          likesPrefs.lookingForGoal &&
          !(person.profile_extras?.relationshipGoal ?? '')
            .toLowerCase()
            .includes(likesPrefs.lookingForGoal.toLowerCase())
        ) {
          return false;
        }
        if (
          likesPrefs.zodiac &&
          !(person.profile_extras?.zodiac ?? '').toLowerCase().includes(likesPrefs.zodiac.toLowerCase())
        ) {
          return false;
        }
        const norm = (val?: string | null) => (val ?? '').trim().toLowerCase();
        if (likesPrefs.education && norm(person.profile_extras?.education) !== norm(likesPrefs.education)) return false;
        if (likesPrefs.familyPlans && norm(person.profile_extras?.familyPlans) !== norm(likesPrefs.familyPlans)) {
          return false;
        }
        if (
          likesPrefs.communicationStyle &&
          norm(person.profile_extras?.communicationStyle) !== norm(likesPrefs.communicationStyle)
        ) {
          return false;
        }
        if (likesPrefs.loveStyle && norm(person.profile_extras?.loveStyle) !== norm(likesPrefs.loveStyle)) return false;
        if (likesPrefs.pets && norm(person.profile_extras?.pets) !== norm(likesPrefs.pets)) return false;
        if (likesPrefs.drinking && norm(person.profile_extras?.drinking) !== norm(likesPrefs.drinking)) return false;
        if (likesPrefs.smoking && norm(person.profile_extras?.smoking) !== norm(likesPrefs.smoking)) return false;
        if (likesPrefs.workout && norm(person.profile_extras?.workout) !== norm(likesPrefs.workout)) return false;
        if (likesPrefs.socialMedia && norm(person.profile_extras?.socialMedia) !== norm(likesPrefs.socialMedia)) {
          return false;
        }
        if (
          likesPrefs.selectedInterests.length > 0 &&
          !likesPrefs.selectedInterests.some(want =>
            (person.interests ?? []).some(i => norm(i).includes(norm(want)))
          )
        ) {
          return false;
        }
        if (
          likesPrefs.selectedLanguages.length > 0 &&
          !likesPrefs.selectedLanguages.some(lang =>
            (person.profile_extras?.languages ?? []).some(l => norm(l) === norm(lang))
          )
        ) {
          return false;
        }
        return true;
      });
    }

    if (tab === 'type') {
      return base.filter(person => isCompatible(myProfile, person));
    }
    if (tab === 'recent') {
      return base.sort((a, b) => new Date(b.liked_at).getTime() - new Date(a.liked_at).getTime());
    }
    if (tab === 'distance') {
      return base.sort((a, b) => (a.distance_km ?? 9999) - (b.distance_km ?? 9999));
    }
    if (tab === 'online') {
      return base.sort((a, b) => {
        const aOnline = Boolean(a.last_active_at) && onlineUsers.has(a.id) ? 1 : 0;
        const bOnline = Boolean(b.last_active_at) && onlineUsers.has(b.id) ? 1 : 0;
        if (bOnline !== aOnline) return bOnline - aOnline;
        return new Date(b.last_active_at ?? 0).getTime() - new Date(a.last_active_at ?? 0).getTime();
      });
    }
    return base;
  }, [likesFilterActive, likesPrefs, myProfile, onlineUsers, pendingLikes, settings.distanceUnit, tab]);

  const spotlightPerson = useMemo(() => {
    if (!visibleLikes.length) return null;
    if (!likesUnlocked) {
      return visibleLikes.find(p => p.is_weekly_reveal) ?? null;
    }
    return visibleLikes.find(p => Boolean(p.first_impression)) ?? visibleLikes[0] ?? null;
  }, [likesUnlocked, visibleLikes]);

  const gridLikes = useMemo(() => {
    if (!spotlightPerson) return visibleLikes;
    return visibleLikes.filter(person => person.id !== spotlightPerson.id);
  }, [spotlightPerson, visibleLikes]);

  const headerSubtitle = isAlertsMode
    ? unreadCount > 0
      ? `${unreadCount} unread ${unreadCount === 1 ? 'update' : 'updates'} from matches & likes`
      : 'Matches, likes, and replies appear here'
    : pendingLikes.length > 0
      ? `${pendingLikes.length} ${pendingLikes.length === 1 ? 'person' : 'people'} ready to match with you`
      : 'People who already liked your profile appear here';

  return (
    <div className="member-shell">
      <MemberNav />
      <main className="page-main likes-v7-main">
        <header className="likes-v7-header">
          <div className="likes-v7-heading">
            <div className="likes-v7-title-row">
              <h1>{isAlertsMode ? 'Activity' : 'Likes You'}</h1>
              {(isAlertsMode ? unreadCount : pendingLikes.length) > 0 && (
                <span className="likes-v7-count tabular-nums">
                  {isAlertsMode ? unreadCount : pendingLikes.length}
                </span>
              )}
            </div>
            <p className="likes-v7-subtitle">{headerSubtitle}</p>
          </div>

          <div className="likes-v7-mode-switch" role="tablist" aria-label="Choose Likes or Activity Alerts">
            <button
              type="button"
              role="tab"
              aria-selected={!isAlertsMode}
              className={`likes-v7-mode-btn${!isAlertsMode ? ' is-active' : ''}`}
              onClick={() => setTab(lastLikesTab)}
            >
              <span>Likes</span>
              {pendingLikes.length > 0 && (
                <span className="likes-v7-mode-num tabular-nums">{pendingLikes.length}</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isAlertsMode}
              className={`likes-v7-mode-btn${isAlertsMode ? ' is-active' : ''}`}
              onClick={() => setTab('alerts')}
            >
              <span>Alerts</span>
              {unreadCount > 0 && (
                <span className="likes-v7-mode-num is-accent tabular-nums">{unreadCount}</span>
              )}
            </button>
          </div>
        </header>

        {!isAlertsMode ? (
          <div className="likes-v7-toolbar">
            <nav className="likes-v7-sort-tabs" role="tablist" aria-label="Sort your likes">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'type', label: 'Your Type' },
                  { id: 'recent', label: 'Recent' },
                  { id: 'distance', label: 'Nearby' },
                  { id: 'online', label: 'Active' },
                ] as const
              ).map(option => (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === option.id}
                  className={`likes-v7-sort-tab${tab === option.id ? ' is-active' : ''}`}
                  onClick={() => selectLikesSubTab(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </nav>

            <div className="likes-v7-toolbar-actions">
              <button
                type="button"
                disabled={verifiedToggleBusy}
                aria-pressed={settings.photoVerifiedChat}
                className={`likes-v7-control-btn${settings.photoVerifiedChat ? ' is-active' : ''}`}
                onClick={() => void toggleVerifiedOnlyInbox()}
                title="Free safety filter: only receive likes from 3D-verified profiles"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
                <span>Verified Only</span>
              </button>
              <button
                type="button"
                className={`likes-v7-control-btn${likesFilterActive ? ' is-active' : ''}`}
                onClick={() => setLikesFilterOpen(true)}
                aria-label="Open likes filter"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <line x1="4" y1="6" x2="20" y2="6" />
                  <circle cx="9" cy="6" r="2" fill="currentColor" />
                  <line x1="4" y1="12" x2="20" y2="12" />
                  <circle cx="15" cy="12" r="2" fill="currentColor" />
                  <line x1="4" y1="18" x2="20" y2="18" />
                  <circle cx="10" cy="18" r="2" fill="currentColor" />
                </svg>
                <span>{likesFilterActive ? 'Filtered' : 'Filter'}</span>
              </button>
            </div>
          </div>
        ) : (
          unreadCount > 0 && (
            <div className="likes-v7-alerts-toolbar">
              <span className="likes-v7-alerts-hint tabular-nums">
                {unreadCount} unread {unreadCount === 1 ? 'notification' : 'notifications'}
              </span>
              <button type="button" className="likes-v7-control-btn" onClick={() => void markAllRead()}>
                Mark all read
              </button>
            </div>
          )
        )}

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
          <div className="banner-error banner-error-flex" role="alert">
            <span>{error}</span>
            {needsProfileComplete && (
              <Link href="/profile" className="banner-cta-link">
                Complete profile ↗
              </Link>
            )}
          </div>
        )}

        {loading ? (
          isAlertsMode ? <AlertsListSkeleton count={5} /> : <LikesGridSkeleton count={4} />
        ) : isAlertsMode ? (
          items.length ? (
            <section className="likes-v7-alerts-card" aria-label="Activity notifications">
              {items.map(item => {
                const actor = item.actor_id ? actors[item.actor_id] : undefined;
                const isUnread = !item.read_at;
                return (
                  <Link
                    key={item.id}
                    href={
                      item.notification_type === 'new_match'
                        ? '/matches'
                        : item.notification_type === 'new_like'
                          ? '/notifications'
                          : `/messages/${item.match_id}`
                    }
                    className={`likes-v7-alert-row${isUnread ? ' is-unread' : ''}`}
                    onClick={() => {
                      if (item.notification_type === 'new_like') setTab(lastLikesTab);
                      if (!item.read_at) {
                        void createClient()
                          .from('notifications')
                          .update({ read_at: new Date().toISOString() })
                          .eq('id', item.id);
                      }
                    }}
                  >
                    <div className="likes-v7-alert-avatar">
                      {actor?.avatar_url && item.actor_id && !brokenImages[item.actor_id] ? (
                        <Image
                          unoptimized={!isOptimizableImageUrl(actor.avatar_url)}
                          width={120}
                          height={120}
                          src={actor.avatar_url}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            item.actor_id &&
                            setBrokenImages(current => ({ ...current, [item.actor_id!]: true }))
                          }
                        />
                      ) : (
                        <span>{actor?.display_name?.slice(0, 1).toUpperCase() ?? 'V'}</span>
                      )}
                    </div>

                    <div className="likes-v7-alert-copy">
                      <strong>
                        {item.notification_type === 'new_match'
                          ? `You and ${actor?.display_name ?? 'someone'} matched`
                          : item.notification_type === 'new_like'
                            ? actor?.display_name
                              ? `${actor.display_name} liked your profile`
                              : 'Someone liked your profile'
                            : `${actor?.display_name ?? 'Someone'} sent a message`}
                      </strong>
                      <span>
                        {item.notification_type === 'new_match'
                          ? 'Your private chat is open now.'
                          : item.notification_type === 'new_like'
                            ? actor?.display_name
                              ? 'Review their profile in Likes.'
                              : 'Open Likes to view this admirer.'
                            : 'Open your conversation to reply.'}
                      </span>
                    </div>

                    <div className="likes-v7-alert-meta">
                      <time dateTime={item.created_at} className="tabular-nums">
                        {new Date(item.created_at).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </time>
                      {isUnread && <span className="likes-v7-unread-label">New</span>}
                    </div>
                  </Link>
                );
              })}
            </section>
          ) : (
            <div className="likes-v7-empty">
              <h2>All quiet for now</h2>
              <p>When someone likes you, matches back, or messages you, updates land right here.</p>
              <Link className="likes-v7-primary-btn" href="/discover">
                Discover profiles
              </Link>
            </div>
          )
        ) : visibleLikes.length ? (
          <>
            {!likesUnlocked && pendingLikes.length > 0 && (
              <section
                className={`likes-v7-reveal-banner${
                  weeklyReveal?.available !== false ? ' is-ready' : ''
                }`}
                aria-label="Weekly free reveal"
              >
                <div className="likes-v7-reveal-text">
                  <strong>
                    {weeklyReveal?.available !== false
                      ? 'Your free weekly reveal is ready'
                      : 'Weekly free reveal used'}
                  </strong>
                  <span>
                    {weeklyReveal?.available !== false
                      ? 'Unblur 1 person who liked you right now — no upgrade required.'
                      : weeklyReveal?.next_available_at
                        ? `Next free reveal unlocks ${new Date(weeklyReveal.next_available_at).toLocaleDateString([], { month: 'short', day: 'numeric' })}.`
                        : 'Your revealed admirer is highlighted below.'}
                  </span>
                </div>
                {weeklyReveal?.available !== false ? (
                  <button
                    type="button"
                    className="likes-v7-reveal-cta"
                    disabled={claimingReveal}
                    onClick={() => void claimWeeklyReveal()}
                  >
                    {claimingReveal ? 'Revealing…' : 'Reveal 1 free'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="likes-v7-reveal-upgrade"
                    onClick={() => setUpgradeTierOpen(true)}
                  >
                    Unlock all likes
                  </button>
                )}
              </section>
            )}

            {spotlightPerson && (
              <section className="likes-v7-spotlight" aria-label="Featured admirer">
                {(() => {
                  const firstName = spotlightPerson.display_name?.split(' ')[0] || 'Member';
                  const hasAvatar = Boolean(spotlightPerson.avatar_url && !brokenImages[spotlightPerson.id]);
                  const canShowRealtime =
                    Boolean(spotlightPerson.last_active_at) && onlineUsers.has(spotlightPerson.id);
                  const presence = formatPresenceStatus(spotlightPerson.last_active_at, canShowRealtime);
                  const distanceLabel = formatLikedDistance(
                    spotlightPerson.distance_km,
                    settings.distanceUnit
                  );
                  const likedAgo = formatRelativeLikeDate(spotlightPerson.liked_at);
                  const metaParts = [
                    spotlightPerson.city || null,
                    distanceLabel,
                    likedAgo ? `Liked ${likedAgo}` : null,
                  ].filter(Boolean);

                  return (
                    <article className="likes-v7-spotlight-card">
                      <div
                        className="likes-v7-spotlight-media"
                        onClick={() => setDetailMember(spotlightPerson)}
                      >
                        {hasAvatar && spotlightPerson.avatar_url ? (
                          <Image
                            unoptimized={!isOptimizableImageUrl(spotlightPerson.avatar_url)}
                            width={900}
                            height={1125}
                            src={spotlightPerson.avatar_url}
                            alt={`${firstName}${spotlightPerson.age ? `, ${spotlightPerson.age}` : ''}`}
                            className="likes-v7-media-img"
                            priority
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages(current => ({ ...current, [spotlightPerson.id]: true }))
                            }
                          />
                        ) : (
                          <div className="likes-v7-media-monogram" aria-hidden="true">
                            <span>{firstName.slice(0, 1).toUpperCase()}</span>
                          </div>
                        )}
                      </div>

                      <div className="likes-v7-spotlight-body">
                        <div className="likes-v7-spotlight-kicker">
                          <span>
                            {spotlightPerson.is_weekly_reveal && !likesUnlocked
                              ? 'Free Weekly Reveal'
                              : spotlightPerson.first_impression
                                ? 'Sent a First Impression'
                                : 'Top Admirer'}
                          </span>
                          {presence.label && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className={presence.isOnline ? 'likes-v7-online-text' : undefined}>
                                {presence.label}
                              </span>
                            </>
                          )}
                        </div>

                        <button
                          type="button"
                          className="likes-v7-spotlight-name"
                          onClick={() => setDetailMember(spotlightPerson)}
                        >
                          <span className="tabular-nums">
                            {firstName}
                            {spotlightPerson.age ? `, ${spotlightPerson.age}` : ''}
                          </span>
                          {spotlightPerson.is_verified && <VerifiedBadgeIcon />}
                        </button>

                        {metaParts.length > 0 && (
                          <p className="likes-v7-meta-line tabular-nums">{metaParts.join(' · ')}</p>
                        )}

                        {spotlightPerson.first_impression && (
                          <blockquote className="likes-v7-quote">
                            {spotlightPerson.first_impression_context && (
                              <cite>{spotlightPerson.first_impression_context}</cite>
                            )}
                            <p>“{spotlightPerson.first_impression}”</p>
                          </blockquote>
                        )}

                        {!spotlightPerson.first_impression && spotlightPerson.bio && (
                          <p className="likes-v7-bio-snippet">{spotlightPerson.bio}</p>
                        )}

                        {spotlightPerson.profile_extras?.relationshipGoal && (
                          <p className="likes-v7-intent-line">
                            Looking for {spotlightPerson.profile_extras.relationshipGoal.toLowerCase()}
                          </p>
                        )}

                        <div className="likes-v7-spotlight-actions">
                          <button
                            type="button"
                            className="likes-v7-btn-pass"
                            onClick={() => void passLike(spotlightPerson.id)}
                          >
                            <PassIcon />
                            <span>Pass</span>
                          </button>
                          <button
                            type="button"
                            className="likes-v7-btn-match"
                            onClick={() => void matchBack(spotlightPerson)}
                          >
                            <HeartIcon size={16} />
                            <span>Match back</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })()}
              </section>
            )}

            {gridLikes.length > 0 && (
              <section
                className={`likes-v7-grid${gridLikes.length === 1 ? ' is-single' : ''}`}
                aria-label="More people who liked you"
              >
                {gridLikes.map(person => {
                  const cardUnlocked = likesUnlocked || Boolean(person.is_weekly_reveal);
                  const canShowRealtime =
                    Boolean(person.last_active_at) && onlineUsers.has(person.id);
                  const presence = formatPresenceStatus(person.last_active_at, canShowRealtime);
                  const hasAvatar = Boolean(person.avatar_url && !brokenImages[person.id]);
                  const firstName = person.display_name?.split(' ')[0] || 'Member';
                  const distanceLabel = formatLikedDistance(
                    person.distance_km,
                    settings.distanceUnit
                  );
                  const unlockedMeta = [
                    person.city || null,
                    distanceLabel,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Nearby';
                  const lockedMeta =
                    [person.profile_extras?.relationshipGoal || null, distanceLabel || person.city || null]
                      .filter(Boolean)
                      .join(' · ') || 'Nearby admirer';

                  return (
                    <article
                      key={person.id}
                      className={`likes-v7-card${cardUnlocked ? ' is-unlocked' : ' is-locked'}`}
                    >
                      <div
                        className="likes-v7-card-media"
                        onClick={() =>
                          cardUnlocked ? setDetailMember(person) : setUpgradeTierOpen(true)
                        }
                      >
                        {hasAvatar && person.avatar_url ? (
                          <Image
                            unoptimized={!isOptimizableImageUrl(person.avatar_url)}
                            width={800}
                            height={1000}
                            src={person.avatar_url}
                            alt={
                              cardUnlocked
                                ? `${firstName}${person.age ? `, ${person.age}` : ''}`
                                : 'Hidden admirer portrait'
                            }
                            className="likes-v7-media-img"
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages(current => ({ ...current, [person.id]: true }))
                            }
                          />
                        ) : (
                          <div
                            className={`likes-v7-media-monogram${!cardUnlocked ? ' is-locked' : ''}`}
                            aria-hidden="true"
                          >
                            {cardUnlocked && <span>{firstName.slice(0, 1).toUpperCase()}</span>}
                          </div>
                        )}

                        {!cardUnlocked && (
                          <div className="likes-v7-lock-overlay" aria-hidden="true">
                            <span className="likes-v7-lock-circle">
                              <LockIcon />
                            </span>
                            <span className="likes-v7-lock-caption">Tap to unlock</span>
                          </div>
                        )}
                      </div>

                      <div className="likes-v7-card-body">
                        {cardUnlocked ? (
                          <>
                            <div className="likes-v7-card-head">
                              <button
                                type="button"
                                className="likes-v7-card-name"
                                onClick={() => setDetailMember(person)}
                              >
                                <span className="tabular-nums">
                                  {firstName}
                                  {person.age ? `, ${person.age}` : ''}
                                </span>
                                {person.is_verified && <VerifiedBadgeIcon />}
                              </button>
                            </div>

                            <p className="likes-v7-card-meta tabular-nums">
                              {unlockedMeta}
                              {presence.label ? ` · ${presence.label}` : ''}
                            </p>

                            {person.first_impression && (
                              <blockquote className="likes-v7-card-quote">
                                “{person.first_impression}”
                              </blockquote>
                            )}

                            <div className="likes-v7-card-actions">
                              <button
                                type="button"
                                className="likes-v7-btn-pass is-compact"
                                aria-label={`Pass on ${person.display_name}`}
                                onClick={() => void passLike(person.id)}
                              >
                                <PassIcon />
                              </button>
                              <button
                                type="button"
                                className="likes-v7-btn-match is-compact"
                                aria-label={`Match with ${person.display_name}`}
                                onClick={() => void matchBack(person)}
                              >
                                <HeartIcon size={15} />
                                <span>Match</span>
                              </button>
                            </div>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="likes-v7-locked-info"
                            onClick={() => setUpgradeTierOpen(true)}
                          >
                            <strong className="tabular-nums">
                              {person.age ? `Someone, ${person.age}` : 'New admirer'}
                            </strong>
                            <span>{lockedMeta}</span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </section>
            )}

            <footer className="likes-v7-footer">
              {!likesUnlocked && (
                <button
                  type="button"
                  className="likes-v7-primary-btn"
                  onClick={() => setUpgradeTierOpen(true)}
                >
                  See everyone who likes you · 24h Pass
                </button>
              )}
              <Link className="likes-v7-footer-link" href="/discover">
                Keep exploring in Discover →
              </Link>
            </footer>
          </>
        ) : (
          <div className="likes-v7-empty">
            <h2>
              {(tab === 'type' || likesFilterActive) && pendingLikes.length > 0
                ? 'No likes match these filters'
                : 'No likes waiting yet'}
            </h2>
            <p>
              {(tab === 'type' || likesFilterActive) && pendingLikes.length > 0
                ? 'Reset your Likes filters to view everyone who already liked your profile.'
                : 'When someone likes you, they appear here — and you unlock 1 free reveal every week.'}
            </p>
            <div className="likes-v7-empty-actions">
              {likesFilterActive && (
                <button
                  type="button"
                  className="likes-v7-control-btn"
                  onClick={() => {
                    setLikesPrefs(DEFAULT_PREFS);
                    setLikesFilterActive(false);
                  }}
                >
                  Clear filters
                </button>
              )}
              <Link className="likes-v7-primary-btn" href="/discover">
                Discover profiles
              </Link>
            </div>
          </div>
        )}

        {detailMember && (
          <MemberProfileModal
            member={detailMember}
            distanceUnit={settings.distanceUnit}
            likeLabel="Match ♥"
            onClose={() => setDetailMember(null)}
            onLike={() => void matchBack(detailMember)}
            onPass={() => void passLike(detailMember.id)}
          />
        )}

        {likesFilterOpen && (
          <LikesFilterModal
            prefs={likesPrefs}
            discoveryPrefs={discoveryPrefs}
            distanceUnit={settings.distanceUnit}
            onApply={next => {
              setLikesPrefs(next);
              setLikesFilterActive(true);
            }}
            onReset={() => {
              setLikesPrefs(DEFAULT_PREFS);
              setLikesFilterActive(false);
            }}
            onClose={() => setLikesFilterOpen(false)}
          />
        )}

        {upgradeTierOpen && (
          <TierPerksSheet
            initialTier="gold"
            onClose={() => setUpgradeTierOpen(false)}
          />
        )}
      </main>
    </div>
  );
}
