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
import { MEMBERSHIP_PLANS, type MembershipTierKey } from '@/lib/pricing';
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
const BoostSheet = dynamic(
  () => import('@/components/SwipeExtrasModals').then(mod => mod.BoostSheet),
  { ssr: false }
);
const SuperLikesSheet = dynamic(
  () => import('@/components/SwipeExtrasModals').then(mod => mod.SuperLikesSheet),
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

type GroupedAlert = {
  key: string;
  notification_type: string;
  actor_id: string | null;
  match_id: string | null;
  actor?: Actor;
  latestCreatedAt: string;
  ids: string[];
  unreadIds: string[];
  count: number;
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

type PricingDurationOption = {
  durationDays: number;
  formatted: string;
};

type PricingPlanOption = {
  tier: string;
  durations: PricingDurationOption[];
};

type LikesTab = 'all' | 'type' | 'recent' | 'distance' | 'online' | 'alerts';
type UnlockDuration = 1 | 3 | 7 | 30 | 180;

const FEATURED_PASS_OPTIONS: ReadonlyArray<{
  days: 1 | 3 | 30;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  { days: 1, label: '24h Pass', shortLabel: '24h', hint: 'Tonight' },
  { days: 3, label: 'Weekend Pass', shortLabel: 'Weekend', hint: 'Popular' },
  { days: 30, label: '1 Month', shortLabel: '1 Month', hint: '+ Boost' },
];

function trimWholeDecimals(formatted: string): string {
  return formatted.replace(/\.00(?=\s|$)/g, '');
}

function formatBaseKesPrice(tier: MembershipTierKey, days: 1 | 3 | 7 | 30 | 180): string {
  const minor = MEMBERSHIP_PLANS[tier][String(days) as '1' | '3' | '7' | '30' | '180'];
  const amount = minor / 100;
  const hasFraction = minor % 100 !== 0;
  try {
    return new Intl.NumberFormat('en', {
      style: 'currency',
      currency: 'KES',
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: hasFraction ? 2 : 0,
    }).format(amount);
  } catch {
    return hasFraction ? `KES ${amount.toFixed(2)}` : `KES ${Math.round(amount)}`;
  }
}

function formatAlertTimestamp(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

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
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="4" y="11" width="16" height="10" rx="2.5" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

function BoltIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
    </svg>
  );
}

function StarIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2.4 14.8 8l6.2.9-4.5 4.4 1.1 6.2L12 16.5l-5.6 3 1.1-6.2L3 8.9 9.2 8 12 2.4Z" />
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
  if (diffHours < 1) return 'just now';
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export default function NotificationsPage() {
  const router = useRouter();
  const [tab, setTab] = useState<LikesTab>('all');
  const [lastLikesTab, setLastLikesTab] = useState<Exclude<LikesTab, 'alerts'>>('all');
  const [myProfile, setMyProfile] = useState<MyProfile | null>(null);
  const [myAvatarUrl, setMyAvatarUrl] = useState<string | null>(null);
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
  const [membershipStatus, setMembershipStatus] = useState<{
    tier: 'free' | 'plus' | 'gold' | 'platinum';
    hours_remaining?: number | null;
    is_expiring_soon?: boolean;
    recently_expired?: boolean;
    last_tier?: 'plus' | 'gold' | 'platinum' | null;
  } | null>(null);

  const [pricingPlans, setPricingPlans] = useState<PricingPlanOption[]>([]);
  const [selectedPassTier, setSelectedPassTier] = useState<'gold' | 'platinum'>('gold');
  const [selectedPassDuration, setSelectedPassDuration] = useState<1 | 3 | 30>(1);
  const [upgradeTierOpen, setUpgradeTierOpen] = useState(false);
  const [upgradeModalTier, setUpgradeModalTier] = useState<MembershipTierKey>('gold');
  const [upgradeModalDuration, setUpgradeModalDuration] = useState<UnlockDuration>(1);
  const [upgradePromptReason, setUpgradePromptReason] = useState<string | undefined>(undefined);

  const [boostOpen, setBoostOpen] = useState(false);
  const [superLikesOpen, setSuperLikesOpen] = useState(false);
  const [boostCredits, setBoostCredits] = useState(0);
  const [boostExpiresAt, setBoostExpiresAt] = useState<string | null>(null);
  const [boostActivating, setBoostActivating] = useState(false);
  const [boostNotice, setBoostNotice] = useState('');
  const [nowTs, setNowTs] = useState(0);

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

  const boostActive = Boolean(
    nowTs > 0 &&
      boostExpiresAt &&
      Number.isFinite(new Date(boostExpiresAt).getTime()) &&
      new Date(boostExpiresAt).getTime() > nowTs
  );
  const boostMinutesLeft = boostActive && boostExpiresAt
    ? Math.max(1, Math.ceil((new Date(boostExpiresAt).getTime() - nowTs) / 60000))
    : 0;

  useEffect(() => {
    setNowTs(Date.now());
  }, []);

  useEffect(() => {
    if (!boostExpiresAt) return;
    const expiryMs = new Date(boostExpiresAt).getTime();
    if (!Number.isFinite(expiryMs) || expiryMs <= Date.now()) return;
    setNowTs(Date.now());
    const id = setInterval(() => setNowTs(Date.now()), 15000);
    return () => clearInterval(id);
  }, [boostExpiresAt]);

  const selectLikesSubTab = useCallback((next: Exclude<LikesTab, 'alerts'>) => {
    setLastLikesTab(next);
    setTab(next);
  }, []);

  const openUpgradeModal = useCallback(
    (
      tier: MembershipTierKey = 'gold',
      duration: UnlockDuration = 1,
      reason?: string
    ) => {
      setUpgradeModalTier(tier);
      setUpgradeModalDuration(duration);
      setUpgradePromptReason(reason);
      setUpgradeTierOpen(true);
      if (duration === 1 || duration === 3) {
        void Promise.resolve(
          createClient().rpc('log_funnel_event', {
            p_event_type: 'micro_pass_selected',
            p_meta: { source: 'likes_page', tier, days: duration },
          })
        ).catch(() => undefined);
      }
    },
    []
  );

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

      if (session.access_token) {
        void fetch('/api/membership/pricing', {
          headers: { Authorization: 'Bearer ' + session.access_token },
          cache: 'no-store',
        })
          .then(res => (res.ok ? res.json() : null))
          .then(data => {
            if (Array.isArray(data?.plans)) {
              setPricingPlans(data.plans as PricingPlanOption[]);
            }
          })
          .catch(() => undefined);
      }

      const [feedResult, memberSettings, tierResult, boostWalletResult, myExtraProfile, membershipStatusResult] = await Promise.all([
        supabase.rpc('get_likes_alerts_feed'),
        loadMemberSettings(supabase, user.id).catch(() => null),
        supabase.rpc('get_my_membership_tier'),
        Promise.resolve(supabase.rpc('get_velo_boost_wallet')).catch(() => ({ data: 0, error: true })),
        Promise.resolve(
          supabase.from('profiles').select('avatar_url,boost_expires_at').eq('id', user.id).maybeSingle()
        ).catch(() => ({ data: null, error: true })),
        Promise.resolve(supabase.rpc('get_my_membership_status')).catch(() => ({ data: null, error: true })),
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
      if (!membershipStatusResult?.error && membershipStatusResult?.data && typeof membershipStatusResult.data === 'object') {
        setMembershipStatus(membershipStatusResult.data as {
          tier: 'free' | 'plus' | 'gold' | 'platinum';
          hours_remaining?: number | null;
          is_expiring_soon?: boolean;
          recently_expired?: boolean;
          last_tier?: 'plus' | 'gold' | 'platinum' | null;
        });
      }
      if (!boostWalletResult.error) {
        setBoostCredits(Math.max(0, Number(boostWalletResult.data ?? 0)));
      }
      if (!myExtraProfile.error && myExtraProfile.data) {
        setMyAvatarUrl(myExtraProfile.data.avatar_url ?? null);
        setBoostExpiresAt(myExtraProfile.data.boost_expires_at ?? null);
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

  const activateBoost = useCallback(async () => {
    if (boostActivating) return;
    setBoostActivating(true);
    setError('');
    setBoostNotice('');
    try {
      const { data, error: boostError } = await createClient().rpc('activate_profile_boost');
      if (boostError) throw boostError;
      const res = data as {
        boost_expires_at?: string;
        credits_remaining?: number;
        already_active?: boolean;
      } | null;
      if (res?.boost_expires_at) {
        setBoostExpiresAt(res.boost_expires_at);
      }
      if (typeof res?.credits_remaining === 'number') {
        setBoostCredits(Math.max(0, res.credits_remaining));
      } else if (!res?.already_active) {
        setBoostCredits(curr => Math.max(0, curr - 1));
      }
      setNowTs(Date.now());
      setBoostOpen(false);
      setBoostNotice(
        res?.already_active
          ? 'Your Boost is already active at the top of Discovery.'
          : 'Boost is live for 30 minutes. Expect fresh likes soon.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not activate Boost.');
    } finally {
      setBoostActivating(false);
    }
  }, [boostActivating]);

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
        openUpgradeModal('gold', 7, 'Upgrade to VELO Gold for unlimited likes and instant matching.');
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

  const getPassPriceLabel = useCallback(
    (tier: 'gold' | 'platinum', days: 1 | 3 | 30): string => {
      const plan = pricingPlans.find(item => item.tier === tier);
      const match = plan?.durations.find(d => d.durationDays === days);
      if (match?.formatted) return trimWholeDecimals(match.formatted);
      return formatBaseKesPrice(tier, days);
    },
    [pricingPlans]
  );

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

  const selectedPassOption =
    FEATURED_PASS_OPTIONS.find(option => option.days === selectedPassDuration) ?? FEATURED_PASS_OPTIONS[0];
  const selectedPassFormatted = getPassPriceLabel(selectedPassTier, selectedPassDuration);

  const groupedAlerts = useMemo<GroupedAlert[]>(() => {
    const groups = new Map<string, GroupedAlert>();
    const sorted = [...items].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    for (const item of sorted) {
      const groupKey = item.actor_id
        ? `${item.notification_type}::${item.actor_id}`
        : `${item.notification_type}::single::${item.id}`;
      const existing = groups.get(groupKey);
      if (!existing) {
        groups.set(groupKey, {
          key: groupKey,
          notification_type: item.notification_type,
          actor_id: item.actor_id,
          match_id: item.match_id ?? null,
          actor: item.actor_id ? actors[item.actor_id] : undefined,
          latestCreatedAt: item.created_at,
          ids: [item.id],
          unreadIds: item.read_at ? [] : [item.id],
          count: 1,
        });
      } else {
        existing.ids.push(item.id);
        existing.count += 1;
        if (!item.read_at) {
          existing.unreadIds.push(item.id);
        }
        if (!existing.match_id && item.match_id) {
          existing.match_id = item.match_id;
        }
      }
    }
    return Array.from(groups.values());
  }, [actors, items]);

  const headerSubtitle = isAlertsMode
    ? unreadCount > 0
      ? 'Recent matches, likes, and replies'
      : 'Matches, likes, and replies appear here'
    : pendingLikes.length > 0
      ? `${pendingLikes.length} ${pendingLikes.length === 1 ? 'person' : 'people'} ready to match`
      : 'People who like your profile appear here';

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

        {!loading && (membershipStatus?.is_expiring_soon || membershipStatus?.recently_expired) && (
          <div className="velo-winback-strip" role="region" aria-label="Membership status">
            <span>
              {membershipStatus.is_expiring_soon
                ? `Your VELO ${membershipStatus.tier === 'platinum' ? 'Platinum' : membershipStatus.tier === 'plus' ? 'Plus' : 'Gold'} expires in ${Math.max(1, membershipStatus.hours_remaining ?? 1)}h — renew before you lose access.`
                : `Welcome back — reactivate VELO ${membershipStatus.last_tier === 'platinum' ? 'Platinum' : membershipStatus.last_tier === 'plus' ? 'Plus' : 'Gold'} in 1 tap.`}
            </span>
            <button
              type="button"
              className="velo-winback-cta"
              onClick={() => {
                const targetTier =
                  membershipStatus.is_expiring_soon
                    ? (membershipStatus.tier === 'free' ? 'gold' : membershipStatus.tier)
                    : (membershipStatus.last_tier ?? 'gold');
                openUpgradeModal(
                  targetTier,
                  membershipStatus.is_expiring_soon ? 30 : 3,
                  membershipStatus.is_expiring_soon
                    ? 'Renew early so your full Likes You grid stays unlocked.'
                    : 'Restart your VELO perks with a Weekend Pass or 1 Month.'
                );
                void Promise.resolve(
                  createClient().rpc('log_funnel_event', {
                    p_event_type: 'expiry_winback_clicked',
                    p_meta: {
                      source: 'likes_page',
                      mode: membershipStatus.is_expiring_soon ? 'expiring' : 'winback',
                    },
                  })
                ).catch(() => undefined);
              }}
            >
              Renew now →
            </button>
          </div>
        )}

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
                aria-label={settings.photoVerifiedChat ? 'Verified Only enabled' : 'Verified Only filter'}
                className={`likes-v7-control-btn is-compact-mobile${settings.photoVerifiedChat ? ' is-active' : ''}`}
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
                <span className="likes-v9-ctrl-label">Verified Only</span>
              </button>
              <button
                type="button"
                className={`likes-v7-control-btn is-compact-mobile${likesFilterActive ? ' is-active' : ''}`}
                onClick={() => setLikesFilterOpen(true)}
                aria-label={likesFilterActive ? 'Likes filters active' : 'Open likes filter'}
                title="Filter likes"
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
                <span className="likes-v9-ctrl-label">{likesFilterActive ? 'Filtered' : 'Filter'}</span>
              </button>
            </div>
          </div>
        ) : (
          unreadCount > 0 && (
            <div className="likes-v7-alerts-toolbar">
              <span className="likes-v7-alerts-hint tabular-nums">{unreadCount} unread</span>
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

        {boostNotice && (
          <div className="banner-notice" role="status">
            {boostNotice}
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
          groupedAlerts.length ? (
            <section className="likes-v7-alerts-card" aria-label="Activity notifications">
              {groupedAlerts.map(group => {
                const actor = group.actor;
                const isUnread = group.unreadIds.length > 0;
                const actorName = actor?.display_name ?? 'Someone';
                const href =
                  group.notification_type === 'new_match'
                    ? '/matches'
                    : group.notification_type === 'new_like'
                      ? '/notifications'
                      : `/messages/${group.match_id}`;

                const titleText =
                  group.notification_type === 'new_match'
                    ? `You and ${actorName} matched`
                    : group.notification_type === 'new_like'
                      ? actor?.display_name
                        ? `${actor.display_name} liked your profile`
                        : 'Someone liked your profile'
                      : group.count > 1
                        ? `${actorName} sent ${group.count} messages`
                        : `${actorName} sent a message`;

                const subtitleText =
                  group.notification_type === 'new_match'
                    ? 'Private chat is open'
                    : group.notification_type === 'new_like'
                      ? actor?.display_name
                        ? 'View profile in Likes'
                        : 'Open Likes to reveal'
                      : isUnread && group.unreadIds.length > 0 && group.unreadIds.length < group.count
                        ? `${group.unreadIds.length} new · Tap to reply`
                        : 'Tap to reply';

                return (
                  <Link
                    key={group.key}
                    href={href}
                    className={`likes-v7-alert-row${isUnread ? ' is-unread' : ''}`}
                    onClick={() => {
                      if (group.notification_type === 'new_like') setTab(lastLikesTab);
                      if (group.unreadIds.length > 0) {
                        const nowIso = new Date().toISOString();
                        const unreadSet = new Set(group.unreadIds);
                        setItems(curr =>
                          curr.map(row =>
                            unreadSet.has(row.id) ? { ...row, read_at: row.read_at ?? nowIso } : row
                          )
                        );
                        void createClient()
                          .from('notifications')
                          .update({ read_at: nowIso })
                          .in('id', group.unreadIds);
                      }
                    }}
                  >
                    <div className="likes-v7-alert-avatar-wrap">
                      <div className="likes-v7-alert-avatar">
                        {actor?.avatar_url && group.actor_id && !brokenImages[group.actor_id] ? (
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
                              group.actor_id &&
                              setBrokenImages(current => ({ ...current, [group.actor_id!]: true }))
                            }
                          />
                        ) : (
                          <span>{actor?.display_name?.slice(0, 1).toUpperCase() ?? 'V'}</span>
                        )}
                      </div>
                      {group.count > 1 && (
                        <span
                          className="likes-v7-alert-cart-badge tabular-nums"
                          aria-label={`${group.count} notifications from ${actorName}`}
                        >
                          {group.count > 99 ? '99+' : group.count}
                        </span>
                      )}
                    </div>

                    <div className="likes-v7-alert-copy">
                      <strong>{titleText}</strong>
                      <span>{subtitleText}</span>
                    </div>

                    <div className="likes-v7-alert-meta">
                      <time dateTime={group.latestCreatedAt} className="tabular-nums">
                        {formatAlertTimestamp(group.latestCreatedAt)}
                      </time>
                      {isUnread && <span className="likes-v9-unread-dot" aria-label="Unread" />}
                    </div>
                  </Link>
                );
              })}
            </section>
          ) : (
            <div className="likes-v7-empty">
              <h2>All quiet for now</h2>
              <p>When someone likes you, matches back, or messages you, updates land right here.</p>
              <div className="likes-v7-empty-actions">
                <Link className="likes-v7-primary-btn" href="/discover">
                  Discover profiles
                </Link>
                <button
                  type="button"
                  className="likes-v7-control-btn"
                  onClick={() => (boostCredits > 0 && !boostActive ? void activateBoost() : setBoostOpen(true))}
                >
                  <BoltIcon size={14} />
                  <span>{boostCredits > 0 && !boostActive ? 'Activate Boost' : 'Boost profile'}</span>
                </button>
              </div>
            </div>
          )
        ) : visibleLikes.length ? (
          <div className={`likes-v9-workspace${!likesUnlocked && pendingLikes.length > 0 ? ' has-aside' : ''}`}>
            <div className="likes-v9-feed">
              {!likesUnlocked && pendingLikes.length > 0 && weeklyReveal?.available !== false && (
                <div className="likes-v8-reveal-panel is-ready">
                  <div className="likes-v8-reveal-copy">
                    <span className="likes-v8-kicker">Weekly reveal</span>
                    <h2>Unblur 1 admirer free</h2>
                  </div>
                  <button
                    type="button"
                    className="likes-v7-reveal-cta"
                    disabled={claimingReveal}
                    onClick={() => void claimWeeklyReveal()}
                  >
                    {claimingReveal ? 'Revealing…' : 'Reveal free'}
                  </button>
                </div>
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
                                ? 'Free weekly reveal'
                                : spotlightPerson.first_impression
                                  ? 'First Impression note'
                                  : 'Featured admirer'}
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
                  aria-label="People who liked you"
                >
                  {gridLikes.map((person, index) => {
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
                    const likedAgo = formatRelativeLikeDate(person.liked_at);
                    const unlockedMeta =
                      [person.city || null, distanceLabel].filter(Boolean).join(' · ') || 'Nearby';
                    const lockedTone = `is-tone-${index % 4}`;
                    const lockedMeta = likedAgo ? `Liked ${likedAgo}` : 'Tap to reveal';

                    return (
                      <article
                        key={person.id}
                        className={`likes-v7-card${cardUnlocked ? ' is-unlocked' : ' is-locked'}`}
                      >
                        <div
                          className="likes-v7-card-media"
                          onClick={() =>
                            cardUnlocked
                              ? setDetailMember(person)
                              : openUpgradeModal(
                                  selectedPassTier,
                                  selectedPassDuration,
                                  `Reveal this admirer and all ${pendingLikes.length} pending likes right away.`
                                )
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
                              className={`likes-v7-media-monogram${!cardUnlocked ? ` is-locked ${lockedTone}` : ''}`}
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
                              <span className="likes-v7-lock-caption">Tap to reveal</span>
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
                              onClick={() =>
                                openUpgradeModal(
                                  selectedPassTier,
                                  selectedPassDuration,
                                  `See who liked ${likedAgo || 'you recently'} and unlock every admirer.`
                                )
                              }
                            >
                              <strong>Someone likes you</strong>
                              <span className="tabular-nums">{lockedMeta}</span>
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </section>
              )}
            </div>

            {!likesUnlocked && pendingLikes.length > 0 && (
              <aside className="likes-v9-aside" aria-label="Unlock Likes You">
                <div className="likes-v8-unlock-panel">
                  <div className="likes-v8-unlock-head">
                    <div>
                      <span className="likes-v8-gold-kicker">
                        {selectedPassTier === 'platinum' ? 'VELO Platinum' : 'VELO Gold'}
                      </span>
                      <h2 className="tabular-nums">
                        Unlock all {pendingLikes.length}{' '}
                        {pendingLikes.length === 1 ? 'admirer' : 'admirers'}
                      </h2>
                    </div>
                    <div className="likes-v9-tier-switch" role="group" aria-label="Membership tier">
                      <button
                        type="button"
                        className={`likes-v9-tier-btn${selectedPassTier === 'gold' ? ' is-active' : ''}`}
                        onClick={() => setSelectedPassTier('gold')}
                      >
                        Gold
                      </button>
                      <button
                        type="button"
                        className={`likes-v9-tier-btn${selectedPassTier === 'platinum' ? ' is-active' : ''}`}
                        onClick={() => setSelectedPassTier('platinum')}
                      >
                        Platinum
                      </button>
                    </div>
                  </div>

                  <div className="likes-v8-pass-grid" role="radiogroup" aria-label="Choose unlock pass duration">
                    {FEATURED_PASS_OPTIONS.map(option => {
                      const active = selectedPassDuration === option.days;
                      const formattedPrice = getPassPriceLabel(selectedPassTier, option.days);
                      return (
                        <button
                          key={option.days}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`likes-v8-pass-option${active ? ' is-selected' : ''}`}
                          onClick={() => setSelectedPassDuration(option.days)}
                        >
                          <span className="likes-v8-pass-hint">{option.hint}</span>
                          <strong className="likes-v8-pass-name">{option.shortLabel}</strong>
                          <span className="likes-v8-pass-price tabular-nums">{formattedPrice}</span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    className="likes-v8-unlock-cta tabular-nums"
                    onClick={() =>
                      openUpgradeModal(
                        selectedPassTier,
                        selectedPassDuration,
                        `Unlock all ${pendingLikes.length} people who liked you with ${selectedPassOption.label}.`
                      )
                    }
                  >
                    Unlock now · {selectedPassFormatted}
                  </button>

                  <p className="likes-v8-pay-note">
                    Instant match access · M-Pesa, card, or Airtel
                    {weeklyReveal?.available === false && weeklyReveal?.next_available_at
                      ? ` · Next free reveal ${new Date(weeklyReveal.next_available_at).toLocaleDateString([], { month: 'short', day: 'numeric' })}`
                      : ''}
                  </p>
                </div>

                <div className="likes-v9-quick-links">
                  <button
                    type="button"
                    className="likes-v9-text-action"
                    disabled={boostActivating}
                    onClick={() =>
                      boostCredits > 0 && !boostActive ? void activateBoost() : setBoostOpen(true)
                    }
                  >
                    <BoltIcon size={14} />
                    <span>
                      {boostActive
                        ? `Boost live (${boostMinutesLeft}m)`
                        : boostCredits > 0
                          ? `Activate Boost (${boostCredits})`
                          : 'Get Boosts'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="likes-v9-text-action"
                    onClick={() => setSuperLikesOpen(true)}
                  >
                    <StarIcon size={14} />
                    <span>Super Likes</span>
                  </button>
                  <Link className="likes-v9-text-action" href="/discover">
                    <span>Discover →</span>
                  </Link>
                </div>
              </aside>
            )}

            {likesUnlocked && (
              <footer className="likes-v7-footer">
                <div className="likes-v9-quick-links">
                  <button
                    type="button"
                    className="likes-v9-text-action"
                    disabled={boostActivating}
                    onClick={() =>
                      boostCredits > 0 && !boostActive ? void activateBoost() : setBoostOpen(true)
                    }
                  >
                    <BoltIcon size={14} />
                    <span>{boostActive ? `Boost live (${boostMinutesLeft}m)` : 'Boost profile'}</span>
                  </button>
                  <button
                    type="button"
                    className="likes-v9-text-action"
                    onClick={() => setSuperLikesOpen(true)}
                  >
                    <StarIcon size={14} />
                    <span>Super Likes</span>
                  </button>
                  <Link className="likes-v9-text-action" href="/discover">
                    <span>Keep exploring →</span>
                  </Link>
                </div>
              </footer>
            )}
          </div>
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
                : 'Boost your profile to appear near the front of nearby Discovery decks and attract likes faster.'}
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
              <button
                type="button"
                className="likes-v7-primary-btn"
                disabled={boostActivating}
                onClick={() =>
                  boostCredits > 0 && !boostActive ? void activateBoost() : setBoostOpen(true)
                }
              >
                {boostActive
                  ? `Boost active (${boostMinutesLeft}m left)`
                  : boostCredits > 0
                    ? `Activate 30-min Boost (${boostCredits} left)`
                    : 'Boost profile now'}
              </button>
              <Link className="likes-v7-control-btn" href="/discover">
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
            initialTier={upgradeModalTier}
            initialDuration={upgradeModalDuration}
            promptReason={upgradePromptReason}
            onPurchaseSuccess={() => {
              void load(false);
            }}
            onClose={() => setUpgradeTierOpen(false)}
          />
        )}

        {boostOpen && (
          <BoostSheet
            boostActive={boostActive}
            boostCredits={boostCredits}
            boostExpiresAt={boostExpiresAt}
            activating={boostActivating}
            onActivateBoost={activateBoost}
            onBoostCreditsChange={setBoostCredits}
            avatarUrl={myAvatarUrl ?? undefined}
            onOpenGold={() => {
              setBoostOpen(false);
              openUpgradeModal('gold', 30, '1 Month VELO Gold includes 1 free Boost every month.');
            }}
            onPurchaseSuccess={() => {
              void load(true);
            }}
            onClose={() => setBoostOpen(false)}
          />
        )}

        {superLikesOpen && (
          <SuperLikesSheet
            onOpenGold={() => {
              setSuperLikesOpen(false);
              openUpgradeModal('gold', 7, 'VELO Gold includes 2 free Super Likes every week.');
            }}
            onPurchaseSuccess={() => {
              void load(true);
            }}
            onClose={() => setSuperLikesOpen(false)}
          />
        )}
      </main>
    </div>
  );
}
