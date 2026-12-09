'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import type { MemberProfileModalData } from '@/components/MemberProfileModal';
import { formatRelativeActive, isActiveNow } from '@/lib/member-activity';
const ReportDialog = dynamic(() => import('@/components/ReportDialog'), { ssr: false });
const PreferencesSheet = dynamic(() => import('@/components/PreferencesSheet'), { ssr: false });
const MemberProfileModal = dynamic(() => import('@/components/MemberProfileModal'), { ssr: false });
import {
  cleanProfileExtras,
  ensureMemberSettingsRow,
  loadMemberSettings,
  patchMemberSettings,
  resolveInitialPrefs,
  saveMemberSettings,
  syncAudienceToProfile,
  syncMemberLocation,
} from '@/lib/member-settings';
import { isOptimizableImageUrl } from '@/lib/image-optimize';
import { triggerPushNotification } from '@/lib/push-client';
import { getPostSignOutPath } from '@/lib/pwa-install';
import { applyAppearanceTheme } from '@/lib/theme';
import { formatAudioCaptureError, requestMicrophoneStream } from '@/lib/audio-capture';
const OnboardingWizard = dynamic(() => import('@/components/OnboardingWizard'), { ssr: false });
import type { DoubleDateCrewData } from '@/components/SwipeExtrasModals';
const BoostSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.BoostSheet), { ssr: false });
const FriendsSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.FriendsSheet), { ssr: false });
const GroupHangoutsSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.GroupHangoutsSheet), { ssr: false });
const PhotoPromptSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.PhotoPromptSheet), { ssr: false });
const SuperLikesSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.SuperLikesSheet), { ssr: false });
const TierPerksSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.TierPerksSheet), { ssr: false });
const FirstImpressionPackSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.FirstImpressionPackSheet), { ssr: false });
import { SwipeDeckSkeleton, VeloInlineSpinner, VeloSyncPill } from '@/components/VeloLoader';
import {
  EXPLORE_CATEGORIES_LIST,
  ExploreCategorySvg,
  formatExploreCount,
  matchesExploreCategoryClient,
  type ExploreArtId,
} from '@/components/ExploreArtwork';
import type { ExplorePersonCardItem } from '@/components/ExplorePeopleGrid';
const ExplorePeopleGrid = dynamic(() => import('@/components/ExplorePeopleGrid').then(m => m.default), { ssr: false });
const ExploreCategoryHeader = dynamic(() => import('@/components/ExplorePeopleGrid').then(m => m.ExploreCategoryHeader), { ssr: false });
const ExploreRadarLoader = dynamic(() => import('@/components/ExplorePeopleGrid').then(m => m.ExploreRadarLoader), { ssr: false });
import {
  DEFAULT_PREFS,
  DEFAULT_PROFILE_EXTRAS,
  DEFAULT_SETTINGS,
  audienceToInterestedIn,
  interestedInToAudience,
  isSafeImageUrl,
  isUnlimitedDistance,
  maxDistanceToKm,
  normalizePrefs,
  normalizeProfileExtras,
  normalizeSettings,
  type VeloFriend,
  type VeloPrefsState,
  type VeloProfileExtras,
  type VeloSettingsState,
} from '@/lib/velo-local';
import { isSafeAudioUrl } from '@/lib/chat-media';
import {
  IRL_WINDOW_PRESETS,
  SPEED_DATE_TOPICS,
  isSpeedDatePeakHour,
} from '@/lib/social-helpers';
import {
  buildContextualOpeners,
  getNextSpeedDateDrop,
  isSaveDataOrSlowNetwork,
  triggerHaptic,
} from '@/lib/safety-filter';
import { getCuratedSpotsForCity } from '@/lib/curated-date-spots';

type Member = MemberProfileModalData & {
  age: number;
  gender: string | null;
  interested_in: string[];
  city: string;
  bio: string;
  boosted?: boolean;
  out_of_distance?: boolean;
  out_of_age?: boolean;
  reply_badge?: string | null;
  reply_rate_pct?: number | null;
  reliability_badge?: string | null;
  vouch_count?: number;
  free_tonight_until?: string | null;
  free_tonight_vibe?: string | null;
  free_tonight_window?: string | null;
  approved_vouches?: Array<{
    id?: string;
    friend_name: string;
    relationship?: string | null;
    quote: string;
  }>;
};

type SpeedDatePartner = {
  id: string;
  display_name: string;
  age: number;
  city: string;
  avatar_url: string | null;
  is_verified?: boolean;
};

type SpeedDateStage = 'idle' | 'waiting' | 'connecting' | 'live' | 'ended';

const SPEED_DATE_RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
};

function formatIrlWindowLabel(windowType?: string | null): string {
  if (windowType === 'week') return 'Free this week';
  if (windowType === 'weekend') return 'Free this weekend';
  return 'Free tonight';
}

function formatTimerSecs(total: number): string {
  const safe = Math.max(0, Math.floor(total));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

type HangoutEvent = {
  id: string;
  title: string;
  topic: string;
  city: string;
  starts_at: string;
  details: string;
  host_user_id?: string;
  joined?: boolean;
  attendee_count?: number;
  attendees?: Array<{ id: string; first_name: string; avatar_url: string | null }>;
};

type MyProfile = {
  gender: string | null;
  interested_in: string[];
  is_complete: boolean;
  city?: string | null;
  avatar_url?: string | null;
  has_location?: boolean;
  is_verified?: boolean;
  boost_expires_at?: string | null;
  boost_credits?: number;
  free_tonight_until?: string | null;
  free_tonight_vibe?: string | null;
  free_tonight_window?: string | null;
  active_chats_count?: number;
};

type ExploreCounts = {
  all?: number;
  coffee?: number;
  datenight?: number;
  longterm?: number;
  commitment?: number;
  thrill?: number;
  nature?: number;
  freetonight?: number;
  shortterm?: number;
  spontaneous?: number;
  newfriends?: number;
  verified?: number;
  wantskids?: number;
  travel?: number;
  binge?: number;
  sporty?: number;
  creatives?: number;
  foodies?: number;
  selfcare?: number;
  gamers?: number;
  animalparents?: number;
  top_city?: string | null;
  top_city_count?: number;
  [key: string]: number | string | null | undefined;
};

type ExploreCategory = {
  id: string;
  dbId: string;
  title: string;
  count: number;
  art: ExploreArtId;
  cityValue?: string;
};

const PAGE_SIZE = 60;
const ZODIAC_OPTIONS = ['All Signs', 'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];

function preferenceForGender(gender: string | null) {
  if (gender === 'man') return 'men';
  if (gender === 'woman') return 'women';
  if (gender === 'non-binary') return 'non-binary';
  return '';
}

function isCompatible(me: MyProfile, person: Member) {
  const myPreferences = me.interested_in ?? [];
  const theirPreferences = person.interested_in ?? [];
  const iLikeThem =
    !myPreferences.length ||
    myPreferences.includes('everyone') ||
    myPreferences.includes(preferenceForGender(person.gender));
  const theyLikeMe =
    !me.gender ||
    !theirPreferences.length ||
    theirPreferences.includes('everyone') ||
    theirPreferences.includes(preferenceForGender(me.gender));
  return Boolean(iLikeThem && theyLikeMe);
}

function getMemberPhotos(person: Member): string[] {
  const all = [person.avatar_url, ...(Array.isArray(person.extra_photos) ? person.extra_photos : [])].filter(isSafeImageUrl);
  return Array.from(new Set(all));
}

function formatDistanceLabel(distanceKm: number | null | undefined, unit: 'km' | 'mi') {
  if (typeof distanceKm !== 'number' || Number.isNaN(distanceKm)) return 'Nearby';
  if (unit === 'km') return `${Math.max(1, Math.round(distanceKm))} km away`;
  return `${Math.max(1, Math.round(distanceKm * 0.621371))} miles away`;
}

function VerifiedBadge() {
  return (
    <span className="swipe-verified" title="Video verified member">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2l2.4 2.1 3.1-.4.9 3 2.7 1.6-.6 3.1 1.6 2.7-2.1 2.4.4 3.1-3 .9-1.6 2.7-3.1-.6-2.7 1.6-2.4-2.1-3.1.4-.9-3-2.7-1.6.6-3.1L2 12l2.1-2.4-.4-3.1 3-.9 1.6-2.7 3.1.6L12 2zm-1.1 13.4l5.2-5.2-1.4-1.4-3.8 3.8-1.8-1.8-1.4 1.4 3.2 3.2z" />
      </svg>
    </span>
  );
}

function ExploreIllustration({ art }: { art: ExploreArtId }) {
  return <ExploreCategorySvg art={art} />;
}

type FeedTagValue = 'foryou' | 'top5' | 'doubledate' | 'hangouts' | 'music' | 'astrology' | 'recent';

function parseFeedMode(raw: string | null): FeedTagValue {
  if (
    raw === 'top5' ||
    raw === 'doubledate' ||
    raw === 'hangouts' ||
    raw === 'music' ||
    raw === 'astrology' ||
    raw === 'recent'
  ) {
    return raw;
  }
  return 'foryou';
}

const GEO_SYNC_STORAGE_KEY = 'velo_geo_synced_v1';
const GEO_SYNC_TTL_MS = 10 * 60 * 1000;

function DiscoverContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlTab = searchParams.get('tab');
  const urlMode = searchParams.get('mode');
  const initialMode = parseFeedMode(urlMode);

  const [members, setMembers] = useState<Member[]>([]);
  const [topPicks, setTopPicks] = useState<Member[]>([]);
  const [totalAvailable, setTotalAvailable] = useState(0);
  const [exploreCounts, setExploreCounts] = useState<ExploreCounts | null>(null);
  const [myProfile, setMyProfile] = useState<MyProfile | null>(null);
  const [likedIds, setLikedIds] = useState<string[]>([]);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [passedIds, setPassedIds] = useState<string[]>([]);
  const [sessionPassHistory, setSessionPassHistory] = useState<string[]>([]);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const [feedTag, setFeedTag] = useState<FeedTagValue>(initialMode);
  const prevUrlModeRef = useRef<FeedTagValue>(initialMode);
  const [zodiacFilter, setZodiacFilter] = useState('All Signs');
  const [prefs, setPrefs] = useState<VeloPrefsState>(DEFAULT_PREFS);
  const [settings, setSettings] = useState<VeloSettingsState>(DEFAULT_SETTINGS);
  const [goldUnlocked, setGoldUnlocked] = useState(false);
  const [passportUnlocked, setPassportUnlocked] = useState(false);
  const [profileExtras, setProfileExtras] = useState<VeloProfileExtras>(DEFAULT_PROFILE_EXTRAS);
  const [friends, setFriends] = useState<VeloFriend[]>([]);
  const [doubleDateCrew, setDoubleDateCrew] = useState<DoubleDateCrewData | null>(null);
  const [friendsOpen, setFriendsOpen] = useState(false);

  const memberIdRef = useRef<string | null>(null);
  const accessTokenRef = useRef<string | null>(null);
  const prefsSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPrefsRef = useRef<VeloPrefsState | null>(null);
  // Keep the latest user selection synchronously, even before React commits a render
  // or after the debounce has cleared pendingPrefsRef.
  const latestPrefsRef = useRef<VeloPrefsState>(DEFAULT_PREFS);
  const latestSettingsRef = useRef<VeloSettingsState>(DEFAULT_SETTINGS);
  const prefsSaveInFlightRef = useRef<Promise<boolean> | null>(null);
  // Prevent a slow initial settings read from overwriting changes made in this session,
  // and prevent unhydrated defaults from ever overwriting saved database preferences.
  const prefsHydratedRef = useRef(false);
  const tierHydratedRef = useRef(false);
  const settingsLoadSeqRef = useRef(0);
  const prefsEditRevisionRef = useRef(0);
  const lastSavedPrefsRevisionRef = useRef(0);
  const prefsSaveActiveCountRef = useRef(0);
  const settingsRefreshInFlightRef = useRef(false);
  const lastSavedAudienceRef = useRef<string>(DEFAULT_PREFS.lookingForAudience);
  const lastSavedProfileInterestedInRef = useRef<string>('');
  const flushPendingPrefsRef = useRef<
    (opts?: { refreshFeed?: boolean; finalPrefs?: VeloPrefsState }) => Promise<void>
  >(async () => undefined);
  const geoSyncedRef = useRef(false);
  const feedRequestSeq = useRef(0);
  const pendingSwipeIds = useRef<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<'deck' | 'explore' | 'grid'>(
    urlTab === 'explore' ? 'explore' : 'deck'
  );
  const [exploreTag, setExploreTag] = useState<ExploreCategory | null>(null);
  const [radarActive, setRadarActive] = useState(false);
  const radarTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [prefsHydrated, setPrefsHydrated] = useState(false);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [prefsSaveError, setPrefsSaveError] = useState('');
  const [hangoutsOpen, setHangoutsOpen] = useState(false);
  const [hangoutTopic, setHangoutTopic] = useState('Trivia Night');
  const [hangoutEvents, setHangoutEvents] = useState<HangoutEvent[]>([]);
  const [joinedHangoutIds, setJoinedHangoutIds] = useState<string[]>([]);
  const [loadingHangoutEvents, setLoadingHangoutEvents] = useState(false);
  const [photoPromptOpen, setPhotoPromptOpen] = useState(false);
  const [boostOpen, setBoostOpen] = useState(false);
  const [boostCredits, setBoostCredits] = useState(0);
  const [boostExpiresAt, setBoostExpiresAt] = useState<string | null>(null);
  const [boostActivating, setBoostActivating] = useState(false);
  const [freeTonightUntil, setFreeTonightUntil] = useState<string | null>(null);
  const [freeTonightVibe, setFreeTonightVibe] = useState('');
  const [freeTonightWindow, setFreeTonightWindow] = useState<'tonight' | 'weekend' | 'week'>('tonight');
  const [freeTonightCustom, setFreeTonightCustom] = useState('');
  const [freeTonightOpen, setFreeTonightOpen] = useState(false);
  const [freeTonightSaving, setFreeTonightSaving] = useState(false);
  const [activeChatsCount, setActiveChatsCount] = useState(0);
  const [speedDateOpen, setSpeedDateOpen] = useState(false);
  const [speedDateTopic, setSpeedDateTopic] = useState<string>(SPEED_DATE_TOPICS[0]);
  const [speedDateStage, setSpeedDateStage] = useState<SpeedDateStage>('idle');
  const [speedDateWaitingCount, setSpeedDateWaitingCount] = useState(0);
  const [speedDateMatchId, setSpeedDateMatchId] = useState<string | null>(null);
  const [speedDatePartner, setSpeedDatePartner] = useState<SpeedDatePartner | null>(null);
  const [speedDateSecondsLeft, setSpeedDateSecondsLeft] = useState(180);
  const [speedDateMuted, setSpeedDateMuted] = useState(false);
  const [speedDateError, setSpeedDateError] = useState('');
  const [speedDateBusy, setSpeedDateBusy] = useState(false);
  const speedDateAudioRef = useRef<HTMLAudioElement | null>(null);
  const speedDatePcRef = useRef<RTCPeerConnection | null>(null);
  const speedDateLocalStreamRef = useRef<MediaStream | null>(null);
  const speedDateRemoteStreamRef = useRef<MediaStream | null>(null);
  const speedDateChannelRef = useRef<ReturnType<ReturnType<typeof createClient>['channel']> | null>(null);
  const speedDatePollRef = useRef<number | null>(null);
  const speedDateTimerRef = useRef<number | null>(null);
  const speedDateReadyTimerRef = useRef<number | null>(null);
  const speedDatePendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const speedDateActiveMatchRef = useRef<string | null>(null);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [superLikesOpen, setSuperLikesOpen] = useState(false);
  const [tierOpen, setTierOpen] = useState(false);
  const [tierPrompt, setTierPrompt] = useState<string | undefined>(undefined);
  const [tierDuration, setTierDuration] = useState<1 | 3 | 7 | 30 | 180>(7);
  const [impressionsLeft, setImpressionsLeft] = useState(5);
  const [impressionPackOpen, setImpressionPackOpen] = useState(false);
  const [impressionQuotaHit, setImpressionQuotaHit] = useState(false);
  const [membershipStatus, setMembershipStatus] = useState<{
    tier: 'free' | 'plus' | 'gold' | 'platinum';
    hours_remaining?: number | null;
    is_expiring_soon?: boolean;
    recently_expired?: boolean;
    last_tier?: 'plus' | 'gold' | 'platinum' | null;
  } | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailMember, setDetailMember] = useState<Member | null>(null);
  const [cardSlide, setCardSlide] = useState(0);
  const [impressionPerson, setImpressionPerson] = useState<Member | null>(null);
  const [impressionDraft, setImpressionDraft] = useState('');
  const [impressionContext, setImpressionContext] = useState('');
  const [voicePlayingId, setVoicePlayingId] = useState<string | null>(null);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedRefreshing, setFeedRefreshing] = useState(false);
  const [categoryLoading, setCategoryLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [matchedChat, setMatchedChat] = useState<{
    matchId: string;
    name: string;
    city?: string | null;
    sharedInterest?: string | null;
    avatarUrl: string | null;
    myAvatarUrl: string | null;
  } | null>(null);
  const [matchMessageDraft, setMatchMessageDraft] = useState('');
  const [sendingMatchMessage, setSendingMatchMessage] = useState(false);
  const hapticThresholdHitRef = useRef<'none' | 'like' | 'pass' | 'super'>('none');
  const preloadedUrlsRef = useRef<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [likeToast, setLikeToast] = useState('');
  const likeToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [reportingPerson, setReportingPerson] = useState<Member | null>(null);
  const [blockingPerson, setBlockingPerson] = useState<Member | null>(null);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);

  const boostActive = Boolean(
    boostExpiresAt && Number.isFinite(new Date(boostExpiresAt).getTime()) && new Date(boostExpiresAt).getTime() > nowTs
  );
  const freeTonightActive = Boolean(
    freeTonightUntil && Number.isFinite(new Date(freeTonightUntil).getTime()) && new Date(freeTonightUntil).getTime() > nowTs
  );

  useEffect(() => {
    if (!boostActive && !freeTonightActive) return;
    const id = setInterval(() => setNowTs(Date.now()), 15000);
    return () => clearInterval(id);
  }, [boostActive, freeTonightActive]);

  const openGoldPrompt = useCallback(
    (reason: string, duration: 1 | 3 | 7 | 30 | 180 = 1) => {
      setTierDuration(duration);
      setTierPrompt(reason);
      setTierOpen(true);
    },
    []
  );

  const [dragOffset, setDragOffset] = useState(0);
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [swipeExit, setSwipeExit] = useState<{ id: string; dir: 'left' | 'right' } | null>(null);
  const swipeExitTimerRef = useRef<number | null>(null);
  const swipeGestureRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    startTime: number;
    axis: 'pending' | 'horizontal' | 'vertical' | 'vertical_up';
    lastX: number;
    lastY: number;
    tapZone: 'prev' | 'next' | null;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    startTime: 0,
    axis: 'pending',
    lastX: 0,
    lastY: 0,
    tapZone: null,
  });

  useEffect(() => {
    return () => {
      if (swipeExitTimerRef.current) window.clearTimeout(swipeExitTimerRef.current);
      if (likeToastTimer.current) clearTimeout(likeToastTimer.current);
      if (voiceAudioRef.current) {
        voiceAudioRef.current.pause();
        voiceAudioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (urlTab === 'explore' && !exploreTag) {
      setViewMode('explore');
    } else if (urlTab !== 'explore' && viewMode === 'explore' && !exploreTag) {
      setViewMode('deck');
    }
  }, [urlTab, viewMode, exploreTag]);

  const fetchFeedPage = useCallback(
    async (opts: {
      offset?: number;
      append?: boolean;
      tag?: string;
      exploreDbId?: string;
      initial?: boolean;
      silent?: boolean;
    } = {}) => {
      const {
        offset = 0,
        append = false,
        tag = feedTag,
        exploreDbId = exploreTag?.dbId ?? '',
        initial = false,
        silent = false,
      } = opts;
      const reqId = ++feedRequestSeq.current;
      const prefsRevisionAtRequest = prefsEditRevisionRef.current;
      if (append) setLoadingMore(true);
      else if (initial) setLoading(true);
      else if (exploreDbId) setCategoryLoading(true);
      else if (!silent) setFeedRefreshing(true);
      setError('');
      try {
        const supabase = createClient();
        const {
          data: { session },
          error: authError,
        } = await supabase.auth.getSession();
        if (authError || !session?.user) {
          router.replace(getPostSignOutPath());
          return;
        }
        const previousUserId = memberIdRef.current;
        const activeUserId = session.user.id;
        memberIdRef.current = activeUserId;
        accessTokenRef.current = session.access_token ?? null;
        if (previousUserId && previousUserId !== activeUserId) {
          if (prefsSaveTimer.current) {
            clearTimeout(prefsSaveTimer.current);
            prefsSaveTimer.current = null;
          }
          pendingPrefsRef.current = null;
          prefsEditRevisionRef.current = 0;
          lastSavedPrefsRevisionRef.current = 0;
          prefsHydratedRef.current = false;
          tierHydratedRef.current = false;
          setPrefsHydrated(false);
          setPrefsSaveError('');
        }

        const rpcPromise = supabase.rpc('get_discovery_feed', {
          p_limit: PAGE_SIZE,
          p_offset: offset,
          p_feed_tag: tag,
          p_explore_id: exploreDbId || null,
        });

        const settingsSeq = initial ? ++settingsLoadSeqRef.current : 0;
        const initialHydrationPromise = initial
          ? Promise.all([
              loadMemberSettings(supabase, activeUserId).then(
                data => ({ ok: true as const, data }),
                err => ({ ok: false as const, error: err })
              ),
              Promise.resolve(
                supabase
                  .from('profiles')
                  .select('interested_in')
                  .eq('id', activeUserId)
                  .maybeSingle()
              ).catch(() => ({ data: null, error: true })),
              Promise.resolve(supabase.rpc('get_first_impressions_remaining')).catch(() => ({ data: 5, error: null })),
              Promise.resolve(supabase.rpc('get_my_membership_tier')).catch(() => ({ data: 'free', error: true })),
              Promise.resolve(supabase.rpc('get_my_double_date_crew')).catch(() => ({ data: null, error: true })),
              Promise.resolve(supabase.rpc('get_my_membership_status')).catch(() => ({ data: null, error: true })),
            ])
          : null;

        const [feedRes, hydrationBundle] = await Promise.all([
          rpcPromise,
          initialHydrationPromise ?? Promise.resolve(null),
        ]);

        if (feedRes.error) throw feedRes.error;
        if (!feedRes.data) throw new Error('Your discovery feed is unavailable. Please try again.');

        const feed = feedRes.data as {
          profile: MyProfile | null;
          has_gold?: boolean;
          daily_likes_used?: number;
          daily_likes_limit?: number | null;
          daily_likes_remaining?: number | null;
          total_available?: number;
          explore_counts?: ExploreCounts;
          top_picks?: Member[];
          people: Member[];
          liked_ids: string[];
          blocked_ids: string[];
          passed_ids: string[];
        };
        const me = feed.profile ?? {
          gender: null,
          interested_in: [],
          is_complete: false,
          city: null,
        };

        if (
          initial &&
          hydrationBundle &&
          settingsSeq === settingsLoadSeqRef.current &&
          memberIdRef.current === activeUserId
        ) {
          const [
            memberSettingsOutcome,
            profileAudResult,
            impressionsResult,
            tierResult,
            crewResult,
            membershipStatusResult,
          ] = hydrationBundle;

          if (!crewResult.error) {
            setDoubleDateCrew((crewResult.data ?? null) as DoubleDateCrewData | null);
          }
          if (!tierResult.error) {
            tierHydratedRef.current = true;
          }
          const resolvedTier =
            !tierResult.error &&
            (tierResult.data === 'plus' || tierResult.data === 'gold' || tierResult.data === 'platinum')
              ? tierResult.data
              : 'free';
          const hasGold =
            Boolean(feed.has_gold) ||
            resolvedTier === 'gold' ||
            resolvedTier === 'platinum';
          setGoldUnlocked(hasGold);
          setPassportUnlocked(hasGold || resolvedTier === 'plus');
          if (!impressionsResult?.error) {
            setImpressionsLeft(Number(impressionsResult?.data ?? 5));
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

          const rawProfileInterestedIn =
            !profileAudResult.error && Array.isArray(profileAudResult.data?.interested_in)
              ? (profileAudResult.data.interested_in as string[])
              : me.interested_in;
          lastSavedProfileInterestedInRef.current =
            Array.isArray(rawProfileInterestedIn) && rawProfileInterestedIn.length > 0
              ? audienceToInterestedIn(interestedInToAudience(rawProfileInterestedIn))
              : '';

          if (memberSettingsOutcome.ok) {
            const memberSettings = memberSettingsOutcome.data;
            const initialPrefs = resolveInitialPrefs(memberSettings?.preferences, rawProfileInterestedIn);
            const initialSettings = memberSettings?.settings
              ? normalizeSettings(memberSettings.settings)
              : DEFAULT_SETTINGS;
            const initialExtras = memberSettings?.profile_extras
              ? normalizeProfileExtras(memberSettings.profile_extras)
              : DEFAULT_PROFILE_EXTRAS;
            const initialFriends = Array.isArray(memberSettings?.double_date_friends)
              ? memberSettings.double_date_friends
              : [];

            const hasLocalPreferenceEdits = prefsEditRevisionRef.current !== prefsRevisionAtRequest;
            if (!hasLocalPreferenceEdits) {
              lastSavedAudienceRef.current = initialPrefs.lookingForAudience;
              latestPrefsRef.current = initialPrefs;
              setPrefs(initialPrefs);
            }
            latestSettingsRef.current = initialSettings;
            setSettings(initialSettings);
            applyAppearanceTheme(initialSettings.appearance);
            setProfileExtras(initialExtras);
            setFriends(initialFriends);
            prefsHydratedRef.current = true;
            setPrefsHydrated(true);
            setPrefsSaveError('');

            // Only seed when the database explicitly returned no row, using ignoreDuplicates
            // (ON CONFLICT DO NOTHING) so an existing user record can never be overwritten.
            if (memberSettings === null && !hasLocalPreferenceEdits) {
              void ensureMemberSettingsRow(supabase, activeUserId, {
                preferences: initialPrefs,
                settings: initialSettings,
                profile_extras: cleanProfileExtras(initialExtras),
                double_date_friends: initialFriends,
              }).catch(() => undefined);
            }
          } else {
            // Transient load failure: keep hydration false so edits never overwrite saved DB prefs.
            prefsHydratedRef.current = false;
            setPrefsHydrated(false);
            setPrefsSaveError('Could not load your saved preferences from your account. Tap Retry to sync.');
          }
        }

        if (reqId !== feedRequestSeq.current && !initial) return;
        setMyProfile(me);
        setBoostCredits(Math.max(0, Number(me.boost_credits ?? 0)));
        setBoostExpiresAt(me.boost_expires_at ?? null);
        setFreeTonightUntil(me.free_tonight_until ?? null);
        setFreeTonightVibe(me.free_tonight_vibe ?? '');
        if (
          me.free_tonight_window === 'tonight' ||
          me.free_tonight_window === 'weekend' ||
          me.free_tonight_window === 'week'
        ) {
          setFreeTonightWindow(me.free_tonight_window);
        }
        setActiveChatsCount(Math.max(0, Number(me.active_chats_count ?? 0)));
        setNowTs(Date.now());
        setTotalAvailable(Number(feed.total_available ?? feed.people?.length ?? 0));
        if (feed.explore_counts) setExploreCounts(feed.explore_counts);
        setLikedIds(feed.liked_ids ?? []);
        setBlockedIds(feed.blocked_ids ?? []);
        setPassedIds(feed.passed_ids ?? []);
        const incoming = (feed.people ?? []).filter(person => isCompatible(me, person));
        const incomingTopPicks = (feed.top_picks ?? []).filter(person => isCompatible(me, person));
        if (append) {
          setMembers(curr => {
            const seen = new Set(curr.map(m => m.id));
            return [...curr, ...incoming.filter(m => !seen.has(m.id))];
          });
        } else {
          setMembers(incoming);
          if (incomingTopPicks.length > 0 || tag === 'top5' || tag === 'foryou') {
            setTopPicks(incomingTopPicks);
          }
        }

        // Silently sync GPS when browser permission is already granted, avoiding duplicate feed RPCs when recently synced
        if (initial && !geoSyncedRef.current && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
          geoSyncedRef.current = true;
          let recentlySynced = false;
          let prevGeo: { lat: number; lng: number; ts: number; uid?: string } | null = null;
          try {
            const rawGeo = window.sessionStorage.getItem(GEO_SYNC_STORAGE_KEY);
            if (rawGeo) {
              const parsed = JSON.parse(rawGeo) as { lat?: number; lng?: number; ts?: number; uid?: string };
              if (
                parsed.uid === activeUserId &&
                typeof parsed.lat === 'number' &&
                typeof parsed.lng === 'number' &&
                typeof parsed.ts === 'number'
              ) {
                prevGeo = { lat: parsed.lat, lng: parsed.lng, ts: parsed.ts, uid: parsed.uid };
                recentlySynced = Boolean(me.has_location) && Date.now() - parsed.ts < GEO_SYNC_TTL_MS;
              }
            }
          } catch {
            prevGeo = null;
          }

          const permApi = navigator.permissions;
          if (!recentlySynced && permApi?.query) {
            void permApi
              .query({ name: 'geolocation' as PermissionName })
              .then(status => {
                if (status.state !== 'granted') return;
                navigator.geolocation.getCurrentPosition(
                  pos => {
                    const lat = pos.coords.latitude;
                    const lng = pos.coords.longitude;
                    const movedMeaningfully =
                      !prevGeo ||
                      Math.abs(lat - prevGeo.lat) > 0.015 ||
                      Math.abs(lng - prevGeo.lng) > 0.015;
                    const hadLocationBefore = Boolean(me.has_location);
                    void syncMemberLocation(createClient(), lat, lng)
                      .then(() => {
                        try {
                          window.sessionStorage.setItem(
                            GEO_SYNC_STORAGE_KEY,
                            JSON.stringify({ uid: activeUserId, lat, lng, ts: Date.now() })
                          );
                        } catch {
                          // Ignore storage failures
                        }
                        setMyProfile(curr => (curr ? { ...curr, has_location: true } : curr));
                        if (!hadLocationBefore || movedMeaningfully) {
                          void fetchFeedPage({ offset: 0, append: false, tag, exploreDbId, silent: true });
                        }
                      })
                      .catch(() => undefined);
                  },
                  () => undefined,
                  { maximumAge: 10 * 60 * 1000, timeout: 6000 }
                );
              })
              .catch(() => undefined);
          }
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load people right now.');
      } finally {
        if (initial) setLoading(false);
        if (append) setLoadingMore(false);
        if (reqId === feedRequestSeq.current) {
          setCategoryLoading(false);
          setFeedRefreshing(false);
        }
      }
    },
    [exploreTag?.dbId, feedTag, router]
  );

  useEffect(() => {
    void fetchFeedPage({ initial: true, offset: 0, tag: initialMode, exploreDbId: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const nextMode = parseFeedMode(urlMode);
    if (nextMode === prevUrlModeRef.current) return;
    prevUrlModeRef.current = nextMode;
    setFeedTag(nextMode);
    setViewMode('deck');
    setExploreTag(null);
    if (nextMode !== 'astrology') setZodiacFilter('All Signs');
    void fetchFeedPage({ offset: 0, append: false, tag: nextMode, exploreDbId: '' });
  }, [fetchFeedPage, urlMode]);

  const retryLoadPrefs = useCallback(async () => {
    const client = createClient();
    const { data: { session } } = await client.auth.getSession();
    if (!session?.user) return;
    const activeUserId = session.user.id;
    memberIdRef.current = activeUserId;
    const settingsSeq = ++settingsLoadSeqRef.current;
    const revisionAtStart = prefsEditRevisionRef.current;
    try {
      const [memberSettings, profileAudRes, tierRes] = await Promise.all([
        loadMemberSettings(client, activeUserId),
        client.from('profiles').select('interested_in').eq('id', activeUserId).maybeSingle(),
        client.rpc('get_my_membership_tier'),
      ]);
      if (settingsSeq !== settingsLoadSeqRef.current || memberIdRef.current !== activeUserId) return;
      if (!tierRes.error) {
        tierHydratedRef.current = true;
        const t = tierRes.data;
        const resolved = t === 'plus' || t === 'gold' || t === 'platinum' ? t : 'free';
        setGoldUnlocked(resolved === 'gold' || resolved === 'platinum');
        setPassportUnlocked(resolved !== 'free');
      }
      const rawInterestedIn =
        !profileAudRes.error && Array.isArray(profileAudRes.data?.interested_in)
          ? (profileAudRes.data.interested_in as string[])
          : myProfile?.interested_in;
      lastSavedProfileInterestedInRef.current =
        Array.isArray(rawInterestedIn) && rawInterestedIn.length > 0
          ? audienceToInterestedIn(interestedInToAudience(rawInterestedIn))
          : '';
      const loadedPrefs = resolveInitialPrefs(memberSettings?.preferences, rawInterestedIn);
      const loadedSettings = memberSettings?.settings
        ? normalizeSettings(memberSettings.settings)
        : DEFAULT_SETTINGS;
      if (prefsEditRevisionRef.current === revisionAtStart) {
        lastSavedAudienceRef.current = loadedPrefs.lookingForAudience;
        latestPrefsRef.current = loadedPrefs;
        setPrefs(loadedPrefs);
      }
      latestSettingsRef.current = loadedSettings;
      setSettings(loadedSettings);
      applyAppearanceTheme(loadedSettings.appearance);
      prefsHydratedRef.current = true;
      setPrefsHydrated(true);
      setPrefsSaveError('');
    } catch (err) {
      setPrefsSaveError(
        err instanceof Error ? err.message : 'Could not load your saved preferences. Please try again.'
      );
    }
  }, [myProfile?.interested_in]);

  useEffect(() => {
    let disposed = false;

    const refreshAccountSettings = async () => {
      if (document.visibilityState === 'hidden' || settingsRefreshInFlightRef.current) return;
      settingsRefreshInFlightRef.current = true;
      const revisionAtStart = prefsEditRevisionRef.current;
      try {
        const client = createClient();
        const { data: { session } } = await client.auth.getSession();
        if (!session?.user) return;

        const previousUserId = memberIdRef.current;
        const switchedUser = Boolean(previousUserId && previousUserId !== session.user.id);
        memberIdRef.current = session.user.id;
        accessTokenRef.current = session.access_token ?? null;
        if (switchedUser) {
          if (prefsSaveTimer.current) {
            clearTimeout(prefsSaveTimer.current);
            prefsSaveTimer.current = null;
          }
          pendingPrefsRef.current = null;
          prefsEditRevisionRef.current = 0;
          lastSavedPrefsRevisionRef.current = 0;
          prefsHydratedRef.current = false;
          tierHydratedRef.current = false;
          setPrefsHydrated(false);
          setPrefsSaveError('');
          void fetchFeedPage({ initial: true, offset: 0, append: false, tag: 'foryou', exploreDbId: '' });
          return;
        }

        if (
          prefsEditRevisionRef.current > lastSavedPrefsRevisionRef.current ||
          pendingPrefsRef.current ||
          prefsSaveTimer.current ||
          prefsSaveInFlightRef.current
        ) {
          return;
        }

        const [memberSettings, profileAudRes] = await Promise.all([
          loadMemberSettings(client, session.user.id),
          client.from('profiles').select('interested_in').eq('id', session.user.id).maybeSingle(),
        ]);
        const { data: { session: currentSession } } = await client.auth.getSession();
        if (disposed || currentSession?.user.id !== session.user.id) return;
        if (
          prefsEditRevisionRef.current !== revisionAtStart ||
          prefsEditRevisionRef.current > lastSavedPrefsRevisionRef.current ||
          pendingPrefsRef.current ||
          prefsSaveTimer.current ||
          prefsSaveInFlightRef.current
        ) return;

        const rawInterestedIn =
          !profileAudRes.error && Array.isArray(profileAudRes.data?.interested_in)
            ? (profileAudRes.data.interested_in as string[])
            : undefined;
        if (rawInterestedIn && rawInterestedIn.length > 0) {
          lastSavedProfileInterestedInRef.current = audienceToInterestedIn(
            interestedInToAudience(rawInterestedIn)
          );
        }

        let shouldRefreshFeed = false;
        const refreshedPrefs = resolveInitialPrefs(memberSettings?.preferences, rawInterestedIn);
        if (JSON.stringify(refreshedPrefs) !== JSON.stringify(latestPrefsRef.current)) {
          shouldRefreshFeed = true;
        }
        lastSavedAudienceRef.current = refreshedPrefs.lookingForAudience;
        latestPrefsRef.current = refreshedPrefs;
        setPrefs(refreshedPrefs);

        if (memberSettings?.settings) {
          const refreshedSettings = normalizeSettings(memberSettings.settings);
          if (refreshedSettings.distanceUnit !== latestSettingsRef.current.distanceUnit) {
            shouldRefreshFeed = true;
          }
          latestSettingsRef.current = refreshedSettings;
          setSettings(refreshedSettings);
          applyAppearanceTheme(refreshedSettings.appearance);
        }

        prefsHydratedRef.current = true;
        setPrefsHydrated(true);
        setPrefsSaveError('');

        if (shouldRefreshFeed) {
          void fetchFeedPage({ offset: 0, append: false, silent: true });
        }
      } catch {
        // Keep the current UI state if the app resumes while the network is unavailable.
      } finally {
        settingsRefreshInFlightRef.current = false;
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshAccountSettings();
      } else {
        // Persist an in-progress preference edit immediately when the app is backgrounded.
        void flushPendingPrefsRef.current({ refreshFeed: false }).catch(() => undefined);
      }
    };
    const onPageHide = () => {
      void flushPendingPrefsRef.current({ refreshFeed: false }).catch(() => undefined);
    };
    window.addEventListener('focus', refreshAccountSettings);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      disposed = true;
      window.removeEventListener('focus', refreshAccountSettings);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [fetchFeedPage]);

  const loadHangouts = useCallback(async () => {
    if (!memberIdRef.current) return;
    setLoadingHangoutEvents(true);
    try {
      const { data, error: rpcError } = await createClient().rpc('get_hangout_events_bundle');
      if (rpcError) throw rpcError;
      const list = Array.isArray(data) ? (data as HangoutEvent[]) : [];
      setHangoutEvents(list);
      setJoinedHangoutIds(list.filter(ev => ev.joined).map(ev => ev.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load hangouts.');
    } finally {
      setLoadingHangoutEvents(false);
    }
  }, []);

  useEffect(() => {
    if (hangoutsOpen || feedTag === 'hangouts') {
      void loadHangouts();
    }
  }, [hangoutsOpen, feedTag, loadHangouts]);

  function switchFeedTag(nextTag: typeof feedTag) {
    setFeedTag(nextTag);
    setViewMode('deck');
    setExploreTag(null);
    if (nextTag !== 'astrology') setZodiacFilter('All Signs');
    void fetchFeedPage({ offset: 0, append: false, tag: nextTag, exploreDbId: '' });
  }

  const activePool = useMemo(
    () =>
      members.filter(
        person =>
          !likedIds.includes(person.id) &&
          !blockedIds.includes(person.id) &&
          !passedIds.includes(person.id)
      ),
    [members, likedIds, blockedIds, passedIds]
  );

  const activeTopPicks = useMemo(
    () =>
      topPicks.filter(
        person =>
          !likedIds.includes(person.id) &&
          !blockedIds.includes(person.id) &&
          !passedIds.includes(person.id)
      ),
    [topPicks, likedIds, blockedIds, passedIds]
  );

  const exploreCategories = useMemo<ExploreCategory[]>(() => {
    const counts = exploreCounts;
    const topCity = counts?.top_city || 'Nairobi';
    const topCityCount = Number(counts?.top_city_count ?? activePool.filter(p => matchesExploreCategoryClient(p, `city:${topCity.toLowerCase()}`)).length);
    const items: ExploreCategory[] = EXPLORE_CATEGORIES_LIST.map(cat => {
      const serverCount = cat.countKey ? counts?.[cat.countKey] : undefined;
      const numericCount =
        typeof serverCount === 'number'
          ? serverCount
          : activePool.filter(p => matchesExploreCategoryClient(p, cat.dbId)).length;
      return {
        id: cat.id,
        dbId: cat.dbId,
        title: cat.title,
        count: numericCount,
        art: cat.art,
      };
    });
    items.push({
      id: `city-${topCity.toLowerCase()}`,
      dbId: `city:${topCity.toLowerCase()}`,
      title: topCity,
      count: topCityCount,
      art: 'city',
      cityValue: topCity,
    });
    return items;
  }, [activePool, exploreCounts]);

  const visibleMembers = useMemo(() => {
    const limitKm = maxDistanceToKm(prefs.maxDistance, settings.distanceUnit);
    const wantAudience = audienceToInterestedIn(prefs.lookingForAudience);
    const basePool = feedTag === 'top5' ? activeTopPicks : activePool;

    const filtered = basePool.filter(person => {
      if (exploreTag && !matchesExploreCategoryClient(person, exploreTag.dbId)) {
        return false;
      }
      if (wantAudience !== 'everyone') {
        const g = preferenceForGender(person.gender);
        if (g !== wantAudience) return false;
      }
      if (
        Number.isFinite(limitKm) &&
        prefs.distanceOnlyInRange &&
        typeof person.distance_km === 'number' &&
        !Number.isNaN(person.distance_km) &&
        person.distance_km > limitKm
      ) {
        return false;
      }
      if (
        passportUnlocked &&
        prefs.cityFilter.trim() &&
        !person.city.toLowerCase().includes(prefs.cityFilter.trim().toLowerCase())
      ) {
        return false;
      }
      if (prefs.ageOnlyInRange && (person.age < prefs.ageMin || person.age > prefs.ageMax)) {
        return false;
      }
      if (prefs.minPhotos > 1 && getMemberPhotos(person).length < prefs.minPhotos) {
        return false;
      }
      if (prefs.hasBioOnly && (person.bio ?? '').trim().length < 35) return false;
      if (prefs.verifiedOnly && !person.is_verified) return false;
      const ex = person.profile_extras;
      const norm = (val?: string | null) => (val ?? '').trim().toLowerCase();
      if (
        prefs.lookingForGoal &&
        !norm(ex?.relationshipGoal).includes(norm(prefs.lookingForGoal))
      ) {
        return false;
      }
      if (prefs.zodiac && !norm(ex?.zodiac).includes(norm(prefs.zodiac))) {
        return false;
      }
      if (prefs.education && norm(ex?.education) !== norm(prefs.education)) {
        return false;
      }
      if (prefs.familyPlans && norm(ex?.familyPlans) !== norm(prefs.familyPlans)) {
        return false;
      }
      if (prefs.communicationStyle && norm(ex?.communicationStyle) !== norm(prefs.communicationStyle)) {
        return false;
      }
      if (prefs.loveStyle && norm(ex?.loveStyle) !== norm(prefs.loveStyle)) {
        return false;
      }
      if (prefs.pets && norm(ex?.pets) !== norm(prefs.pets)) {
        return false;
      }
      if (prefs.drinking && norm(ex?.drinking) !== norm(prefs.drinking)) {
        return false;
      }
      if (prefs.smoking && norm(ex?.smoking) !== norm(prefs.smoking)) {
        return false;
      }
      if (prefs.workout && norm(ex?.workout) !== norm(prefs.workout)) {
        return false;
      }
      if (prefs.socialMedia && norm(ex?.socialMedia) !== norm(prefs.socialMedia)) {
        return false;
      }
      if (
        prefs.selectedLanguages.length > 0 &&
        !prefs.selectedLanguages.some(lang =>
          (ex?.languages ?? []).some(l => norm(l) === norm(lang))
        )
      ) {
        return false;
      }
      if (
        prefs.selectedInterests.length > 0 &&
        !prefs.selectedInterests.some(want =>
          (person.interests ?? []).some(i => norm(i).includes(norm(want)))
        )
      ) {
        return false;
      }
      if (feedTag === 'music') {
        const hasMusic =
          Boolean(ex?.listening || ex?.topArtists) ||
          Boolean(person.interests?.some(v => /music|jazz|soul|afro|concert|vinyl/i.test(v)));
        if (!hasMusic) return false;
      }
      if (feedTag === 'astrology') {
        const z = ex?.zodiac ?? '';
        if (!z) return false;
        if (zodiacFilter !== 'All Signs' && !z.toLowerCase().includes(zodiacFilter.toLowerCase())) {
          return false;
        }
      }
      if (feedTag === 'recent' && !isActiveNow(person.last_active_at)) {
        return false;
      }
      return true;
    });

    const outOfDistRank = (p: Member) =>
      Number.isFinite(limitKm) &&
      typeof p.distance_km === 'number' &&
      !Number.isNaN(p.distance_km) &&
      p.distance_km > limitKm
        ? 1
        : 0;
    const outOfAgeRank = (p: Member) =>
      p.age < prefs.ageMin || p.age > prefs.ageMax ? 1 : 0;

    filtered.sort((a, b) => {
      if (Number.isFinite(limitKm) && !prefs.distanceOnlyInRange) {
        const dDiff = outOfDistRank(a) - outOfDistRank(b);
        if (dDiff !== 0) return dDiff;
      }
      if (!prefs.ageOnlyInRange) {
        const aDiff = outOfAgeRank(a) - outOfAgeRank(b);
        if (aDiff !== 0) return aDiff;
      }
      if (prefs.sortOrder === 'age-youngest') return a.age - b.age;
      if (prefs.sortOrder === 'age-oldest') return b.age - a.age;
      if (prefs.sortOrder === 'name') return a.display_name.localeCompare(b.display_name);
      if (feedTag === 'recent') {
        return new Date(b.last_active_at ?? 0).getTime() - new Date(a.last_active_at ?? 0).getTime();
      }
      return 0;
    });

    if (pinnedId) {
      const idx = filtered.findIndex(person => person.id === pinnedId);
      if (idx > 0) {
        const [chosen] = filtered.splice(idx, 1);
        filtered.unshift(chosen);
      }
    }
    return filtered;
  }, [
    activePool,
    activeTopPicks,
    exploreTag,
    feedTag,
    passportUnlocked,
    pinnedId,
    prefs,
    settings.distanceUnit,
    zodiacFilter,
  ]);

  const topCard = visibleMembers[0] ?? null;
  const nextCard = visibleMembers[1] ?? null;

  const topPhotos = useMemo(() => (topCard ? getMemberPhotos(topCard) : []), [topCard]);
  const slideTotal = Math.max(3, topPhotos.length);
  const currentCardPhoto = topPhotos.length ? topPhotos[cardSlide % topPhotos.length] : topCard?.avatar_url ?? null;

  useEffect(() => {
    setCardSlide(0);
    setDetailsOpen(false);
    if (voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      voiceAudioRef.current = null;
    }
    setVoicePlayingId(null);
  }, [topCard?.id]);

  const activateBoost = useCallback(async () => {
    if (boostActivating) return;
    setBoostActivating(true);
    setError('');
    try {
      const { data, error: boostError } = await createClient().rpc('activate_profile_boost');
      if (boostError) throw boostError;
      const res = data as { boost_expires_at?: string; credits_remaining?: number; already_active?: boolean } | null;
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
      setLikeToast(res?.already_active ? 'Your Boost is already active in discovery.' : 'Boost live for 30 minutes!');
      if (likeToastTimer.current) clearTimeout(likeToastTimer.current);
      likeToastTimer.current = setTimeout(() => setLikeToast(''), 3800);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not activate Boost.');
    } finally {
      setBoostActivating(false);
    }
  }, [boostActivating]);

  const toggleFreeTonight = useCallback(
    async (active: boolean, vibe?: string, windowOverride?: 'tonight' | 'weekend' | 'week') => {
      if (freeTonightSaving) return;
      const targetWindow = windowOverride ?? freeTonightWindow;
      setFreeTonightSaving(true);
      setError('');
      try {
        const { data, error: ftError } = await createClient().rpc('set_free_tonight_status', {
          p_active: active,
          p_vibe: vibe || null,
          p_window_type: targetWindow,
        });
        if (ftError) throw ftError;
        const res = data as {
          free_tonight_until?: string | null;
          free_tonight_vibe?: string;
          free_tonight_window?: 'tonight' | 'weekend' | 'week' | null;
        } | null;
        setFreeTonightUntil(res?.free_tonight_until ?? null);
        setFreeTonightVibe(res?.free_tonight_vibe ?? '');
        if (res?.free_tonight_window) {
          setFreeTonightWindow(res.free_tonight_window);
        }
        setNowTs(Date.now());
        setFreeTonightOpen(false);
        const windowText =
          targetWindow === 'week'
            ? 'Free This Week active (7 days)!'
            : targetWindow === 'weekend'
              ? 'Free This Weekend active!'
              : 'Free Tonight active for 4 hours!';
        setLikeToast(active ? windowText : 'IRL availability window turned off.');
        if (likeToastTimer.current) clearTimeout(likeToastTimer.current);
        likeToastTimer.current = setTimeout(() => setLikeToast(''), 3400);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not update your availability window.');
      } finally {
        setFreeTonightSaving(false);
      }
    },
    [freeTonightSaving, freeTonightWindow]
  );

  const cleanupSpeedDateMedia = useCallback(() => {
    if (speedDatePollRef.current !== null) {
      window.clearInterval(speedDatePollRef.current);
      speedDatePollRef.current = null;
    }
    if (speedDateTimerRef.current !== null) {
      window.clearInterval(speedDateTimerRef.current);
      speedDateTimerRef.current = null;
    }
    if (speedDateReadyTimerRef.current !== null) {
      window.clearInterval(speedDateReadyTimerRef.current);
      speedDateReadyTimerRef.current = null;
    }
    if (speedDatePcRef.current) {
      speedDatePcRef.current.ontrack = null;
      speedDatePcRef.current.onicecandidate = null;
      speedDatePcRef.current.onconnectionstatechange = null;
      speedDatePcRef.current.close();
      speedDatePcRef.current = null;
    }
    if (speedDateLocalStreamRef.current) {
      speedDateLocalStreamRef.current.getTracks().forEach(track => track.stop());
      speedDateLocalStreamRef.current = null;
    }
    if (speedDateRemoteStreamRef.current) {
      speedDateRemoteStreamRef.current.getTracks().forEach(track => track.stop());
      speedDateRemoteStreamRef.current = null;
    }
    if (speedDateChannelRef.current) {
      void createClient().removeChannel(speedDateChannelRef.current);
      speedDateChannelRef.current = null;
    }
    if (speedDateAudioRef.current) {
      speedDateAudioRef.current.srcObject = null;
    }
    speedDatePendingIceRef.current = [];
    speedDateActiveMatchRef.current = null;
    setSpeedDateMuted(false);
  }, []);

  useEffect(() => {
    return () => {
      cleanupSpeedDateMedia();
    };
  }, [cleanupSpeedDateMedia]);

  const endSpeedDateCall = useCallback(
    (broadcastHangup = true) => {
      const mId = speedDateActiveMatchRef.current;
      if (broadcastHangup && mId && speedDateChannelRef.current && memberIdRef.current) {
        void speedDateChannelRef.current.send({
          type: 'broadcast',
          event: 'sd:hangup',
          payload: { matchId: mId, senderId: memberIdRef.current },
        });
      }
      cleanupSpeedDateMedia();
      setSpeedDateStage('ended');
    },
    [cleanupSpeedDateMedia]
  );

  const startSpeedDateRtc = useCallback(
    async (matchId: string, partner: SpeedDatePartner, isCaller: boolean) => {
      if (speedDateActiveMatchRef.current === matchId) return;
      cleanupSpeedDateMedia();
      speedDateActiveMatchRef.current = matchId;
      setSpeedDateMatchId(matchId);
      setSpeedDatePartner(partner);
      setSpeedDateSecondsLeft(180);
      setSpeedDateError('');
      setSpeedDateStage('connecting');

      const userId = memberIdRef.current;
      if (!userId) {
        setSpeedDateError('Please sign in again to connect audio.');
        setSpeedDateStage('ended');
        return;
      }

      if (voiceAudioRef.current) {
        voiceAudioRef.current.pause();
        voiceAudioRef.current = null;
        setVoicePlayingId(null);
      }
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setSpeedDateError('Audio Speed Dates require microphone access in your browser.');
        setSpeedDateStage('ended');
        return;
      }

      try {
        const stream = await requestMicrophoneStream({ video: false });
        if (speedDateActiveMatchRef.current !== matchId) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        speedDateLocalStreamRef.current = stream;

        let rtcConfig = SPEED_DATE_RTC_CONFIG;
        if (accessTokenRef.current) {
          try {
            const iceRes = await fetch('/api/calls/ice', {
              headers: { Authorization: `Bearer ${accessTokenRef.current}` },
              cache: 'no-store',
              signal: AbortSignal.timeout(4000),
            });
            if (iceRes.ok) {
              const iceBody = (await iceRes.json().catch(() => null)) as { iceServers?: RTCIceServer[] } | null;
              if (iceBody?.iceServers?.length) rtcConfig = { iceServers: iceBody.iceServers };
            }
          } catch {
            // STUN fallback
          }
        }

        const pc = new RTCPeerConnection(rtcConfig);
        const remoteStream = new MediaStream();
        speedDatePcRef.current = pc;
        speedDateRemoteStreamRef.current = remoteStream;
        stream.getTracks().forEach(track => pc.addTrack(track, stream));

        pc.ontrack = event => {
          const incoming = event.streams?.[0] ? event.streams[0].getTracks() : [event.track];
          incoming.forEach(track => {
            if (!remoteStream.getTracks().some(t => t.id === track.id)) {
              remoteStream.addTrack(track);
            }
          });
          if (speedDateAudioRef.current) {
            speedDateAudioRef.current.srcObject = remoteStream;
            void speedDateAudioRef.current.play().catch(() => undefined);
          }
        };

        const supabase = createClient();
        const channel = supabase.channel(`speed-date-${matchId}`, {
          config: { broadcast: { self: false } },
        });
        speedDateChannelRef.current = channel;

        pc.onicecandidate = event => {
          if (!event.candidate || !speedDateChannelRef.current) return;
          void speedDateChannelRef.current.send({
            type: 'broadcast',
            event: 'sd:ice',
            payload: { matchId, senderId: userId, candidate: event.candidate.toJSON() },
          });
        };

        pc.onconnectionstatechange = () => {
          if (speedDateActiveMatchRef.current !== matchId) return;
          if (pc.connectionState === 'connected') {
            if (speedDateReadyTimerRef.current !== null) {
              window.clearInterval(speedDateReadyTimerRef.current);
              speedDateReadyTimerRef.current = null;
            }
            setSpeedDateStage('live');
            if (speedDateTimerRef.current === null) {
              speedDateTimerRef.current = window.setInterval(() => {
                setSpeedDateSecondsLeft(prev => {
                  if (prev <= 1) {
                    endSpeedDateCall(true);
                    return 0;
                  }
                  return prev - 1;
                });
              }, 1000);
            }
          } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
            endSpeedDateCall(false);
          }
        };

        const sendOfferIfNeeded = async () => {
          if (pc.signalingState !== 'stable' || pc.remoteDescription) return;
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await channel.send({
              type: 'broadcast',
              event: 'sd:offer',
              payload: { matchId, senderId: userId, sdp: offer },
            });
          } catch {
            // Retry on ready signal
          }
        };

        channel
          .on('broadcast', { event: 'sd:ready' }, ({ payload }) => {
            const p = payload as { matchId?: string; senderId?: string } | null;
            if (!p || p.matchId !== matchId || p.senderId === userId) return;
            if (isCaller) void sendOfferIfNeeded();
          })
          .on('broadcast', { event: 'sd:offer' }, async ({ payload }) => {
            const p = payload as { matchId?: string; senderId?: string; sdp?: RTCSessionDescriptionInit } | null;
            if (!p || p.matchId !== matchId || p.senderId === userId || !p.sdp) return;
            try {
              if (speedDateReadyTimerRef.current !== null) {
                window.clearInterval(speedDateReadyTimerRef.current);
                speedDateReadyTimerRef.current = null;
              }
              await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
              for (const cand of speedDatePendingIceRef.current) {
                try {
                  await pc.addIceCandidate(new RTCIceCandidate(cand));
                } catch {
                  // Ignore stale ICE
                }
              }
              speedDatePendingIceRef.current = [];
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await channel.send({
                type: 'broadcast',
                event: 'sd:answer',
                payload: { matchId, senderId: userId, sdp: answer },
              });
            } catch {
              setSpeedDateError('Audio handshake failed — you can still decide below.');
              endSpeedDateCall(false);
            }
          })
          .on('broadcast', { event: 'sd:answer' }, async ({ payload }) => {
            const p = payload as { matchId?: string; senderId?: string; sdp?: RTCSessionDescriptionInit } | null;
            if (!p || p.matchId !== matchId || p.senderId === userId || !p.sdp) return;
            try {
              if (!pc.remoteDescription) {
                await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
                for (const cand of speedDatePendingIceRef.current) {
                  try {
                    await pc.addIceCandidate(new RTCIceCandidate(cand));
                  } catch {
                    // Ignore stale ICE
                  }
                }
                speedDatePendingIceRef.current = [];
              }
            } catch {
              // Ignore duplicate answer
            }
          })
          .on('broadcast', { event: 'sd:ice' }, async ({ payload }) => {
            const p = payload as { matchId?: string; senderId?: string; candidate?: RTCIceCandidateInit } | null;
            if (!p || p.matchId !== matchId || p.senderId === userId || !p.candidate) return;
            if (pc.remoteDescription) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(p.candidate));
              } catch {
                // Ignore stale ICE
              }
            } else {
              speedDatePendingIceRef.current.push(p.candidate);
            }
          })
          .on('broadcast', { event: 'sd:hangup' }, ({ payload }) => {
            const p = payload as { matchId?: string; senderId?: string } | null;
            if (!p || p.matchId !== matchId || p.senderId === userId) return;
            endSpeedDateCall(false);
          })
          .subscribe(status => {
            if (status !== 'SUBSCRIBED') return;
            if (isCaller) {
              void sendOfferIfNeeded();
              speedDateReadyTimerRef.current = window.setInterval(() => {
                if (!pc.remoteDescription) {
                  void channel.send({
                    type: 'broadcast',
                    event: 'sd:offer',
                    payload: pc.localDescription ? { matchId, senderId: userId, sdp: pc.localDescription } : {},
                  });
                }
              }, 2000);
            } else {
              const sendReady = () => {
                void channel.send({
                  type: 'broadcast',
                  event: 'sd:ready',
                  payload: { matchId, senderId: userId },
                });
              };
              sendReady();
              speedDateReadyTimerRef.current = window.setInterval(sendReady, 1200);
            }
          });
      } catch (e) {
        setSpeedDateError(
          formatAudioCaptureError(e, 'Microphone unavailable for Audio Speed Date.')
        );
        endSpeedDateCall(false);
      }
    },
    [cleanupSpeedDateMedia, endSpeedDateCall]
  );

  const enterSpeedDateQueue = useCallback(async () => {
    if (speedDateBusy) return;
    setSpeedDateBusy(true);
    setSpeedDateError('');
    try {
      const supabase = createClient();
      const { data, error: joinErr } = await supabase.rpc('join_speed_date_lounge', {
        p_topic: speedDateTopic,
      });
      if (joinErr) throw joinErr;
      const res = data as {
        status?: string;
        match_id?: string;
        is_caller?: boolean;
        waiting_count?: number;
        partner?: SpeedDatePartner | null;
      } | null;
      if (res?.status === 'matched' && res.match_id && res.partner) {
        await startSpeedDateRtc(res.match_id, res.partner, Boolean(res.is_caller));
      } else {
        setSpeedDateWaitingCount(Math.max(1, Number(res?.waiting_count ?? 1)));
        setSpeedDateStage('waiting');
        if (speedDatePollRef.current !== null) window.clearInterval(speedDatePollRef.current);
        speedDatePollRef.current = window.setInterval(() => {
          void supabase.rpc('poll_speed_date_lounge').then(({ data: pollData, error: pollErr }) => {
            if (pollErr || !pollData) return;
            const pollRes = pollData as {
              status?: string;
              match_id?: string;
              is_caller?: boolean;
              waiting_count?: number;
              partner?: SpeedDatePartner | null;
            };
            if (typeof pollRes.waiting_count === 'number') {
              setSpeedDateWaitingCount(pollRes.waiting_count);
            }
            if (pollRes.status === 'matched' && pollRes.match_id && pollRes.partner) {
              if (speedDatePollRef.current !== null) {
                window.clearInterval(speedDatePollRef.current);
                speedDatePollRef.current = null;
              }
              void startSpeedDateRtc(pollRes.match_id, pollRes.partner, Boolean(pollRes.is_caller));
            }
          });
        }, 2500);
      }
    } catch (e) {
      setSpeedDateError(e instanceof Error ? e.message : 'Could not join Speed Date lounge right now.');
    } finally {
      setSpeedDateBusy(false);
    }
  }, [speedDateBusy, speedDateTopic, startSpeedDateRtc]);

  const closeSpeedDateModal = useCallback(async () => {
    cleanupSpeedDateMedia();
    try {
      await createClient().rpc('leave_speed_date_lounge');
    } catch {
      // Ignore cleanup error
    }
    setSpeedDateStage('idle');
    setSpeedDateMatchId(null);
    setSpeedDatePartner(null);
    setSpeedDateError('');
    setSpeedDateOpen(false);
  }, [cleanupSpeedDateMedia]);

  const handleSpeedDateDecision = useCallback(
    async (keep: boolean) => {
      const mId = speedDateMatchId;
      cleanupSpeedDateMedia();
      try {
        await createClient().rpc('leave_speed_date_lounge');
      } catch {
        // Ignore cleanup error
      }
      if (keep && mId) {
        setSpeedDateOpen(false);
        setSpeedDateStage('idle');
        router.push(`/messages/${mId}`);
        return;
      }
      if (!keep && mId) {
        try {
          await createClient().rpc('unmatch_member', { p_match_id: mId });
        } catch {
          // Non-blocking
        }
      }
      setSpeedDateMatchId(null);
      setSpeedDatePartner(null);
      setSpeedDateStage('idle');
    },
    [cleanupSpeedDateMedia, router, speedDateMatchId]
  );

  function toggleCardVoiceIntro(personId: string, url: string) {
    if (!isSafeAudioUrl(url)) return;
    if (voicePlayingId === personId && voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      setVoicePlayingId(null);
      return;
    }
    if (voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      voiceAudioRef.current = null;
    }
    const audio = new window.Audio(url);
    voiceAudioRef.current = audio;
    audio.onended = () => setVoicePlayingId(null);
    audio.onerror = () => setVoicePlayingId(null);
    setVoicePlayingId(personId);
    void audio.play().catch(() => setVoicePlayingId(null));
  }

  // Adaptive photo preloading: current card's next slide + next 3 profiles' lead photos
  // (throttled automatically on Data Saver / slow-2g connections)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const lowBandwidth = isSaveDataOrSlowNetwork();
    const depth = lowBandwidth ? 2 : 4;
    const perCard = lowBandwidth ? 1 : 2;
    const activePhotos = topCard ? getMemberPhotos(topCard) : [];
    const nextSlideUrl = activePhotos.length > 1 ? activePhotos[(cardSlide + 1) % activePhotos.length] : null;
    const upcomingUrls = visibleMembers.slice(1, depth).flatMap(m => getMemberPhotos(m).slice(0, perCard));
    const queue = [nextSlideUrl, ...upcomingUrls].filter((u): u is string => Boolean(u));
    for (const url of queue) {
      if (preloadedUrlsRef.current.has(url)) continue;
      preloadedUrlsRef.current.add(url);
      if (preloadedUrlsRef.current.size > 80) {
        const first = preloadedUrlsRef.current.values().next().value;
        if (first) preloadedUrlsRef.current.delete(first);
      }
      const img = new window.Image();
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.src = url;
    }
  }, [cardSlide, topCard, visibleMembers]);

  // Auto-load next batch from Postgres when fewer than 8 profiles remain in the current stack
  useEffect(() => {
    if (!loading && !loadingMore && visibleMembers.length <= 8 && members.length < totalAvailable) {
      void fetchFeedPage({
        offset: members.length,
        append: true,
        tag: feedTag,
        exploreDbId: exploreTag?.dbId ?? '',
      });
    }
  }, [exploreTag?.dbId, feedTag, fetchFeedPage, loading, loadingMore, members.length, totalAvailable, visibleMembers.length]);

  const like = useCallback(
    async (person: Member, openerMessage?: string, priorityLabel?: string, targetContext?: string) => {
      if (!myProfile || pendingSwipeIds.current.has(person.id)) return;
      if (!myProfile.is_complete) {
        setOnboardingDismissed(false);
        return;
      }
      const isSuperLike = Boolean(priorityLabel && /super|priority/i.test(priorityLabel));
      if (isSuperLike && !goldUnlocked) {
        const { data: availableCredits, error: walletError } = await createClient().rpc('get_velo_super_like_wallet');
        if (walletError || Number(availableCredits ?? 0) < 1) {
          setSuperLikesOpen(true);
          return;
        }
      }
      pendingSwipeIds.current.add(person.id);

      // Instant 0ms optimistic UI transition
      setError('');
      setLikeToast('');
      setMatchedChat(null);
      setDetailsOpen(false);
      setDragOffset(0);
      setLikedIds(current => (current.includes(person.id) ? current : [...current, person.id]));
      if (pinnedId === person.id) setPinnedId(null);
      setDetailMember(curr => (curr?.id === person.id ? null : curr));

      try {
        const supabase = createClient();
        if (!memberIdRef.current || !accessTokenRef.current) {
          const { data: { session } } = await supabase.auth.getSession();
          if (!session?.user) {
            router.replace(getPostSignOutPath());
            return;
          }
          memberIdRef.current = session.user.id;
          accessTokenRef.current = session.access_token ?? null;
        }

        const openerVal = openerMessage?.trim() ? openerMessage.trim().slice(0, 2000) : null;
        const contextVal = targetContext?.trim() ? targetContext.trim().slice(0, 140) : null;
        const rpcResult = await supabase.rpc('swipe_decision', {
          p_target_id: person.id,
          p_action: 'like',
          p_opener: openerVal,
          p_is_priority: isSuperLike,
          p_target_context: contextVal,
        });
        if (rpcResult.error) throw rpcResult.error;

        const res = rpcResult.data as {
          matched?: boolean;
          match_id?: string | null;
          daily_likes_remaining?: number | null;
          daily_likes_limit?: number | null;
        } | null;


        if (res?.matched && res.match_id) {
          triggerHaptic('match', settings.swipeHaptics);
          setMatchedChat({
            matchId: String(res.match_id),
            name: person.display_name,
            city: person.city || myProfile?.city || null,
            sharedInterest: person.interests?.[0] ?? null,
            avatarUrl: person.avatar_url || null,
            myAvatarUrl: myProfile?.avatar_url || null,
          });
          setMatchMessageDraft('');
          setActiveChatsCount(c => c + 1);
        }

        const pushBody =
          res?.matched && res.match_id
            ? ({ type: 'new_match', match_id: String(res.match_id) } as const)
            : ({ type: 'new_like', target_user_id: person.id } as const);
        void triggerPushNotification(pushBody, accessTokenRef.current);
      } catch (e) {
        // Roll back on persistence error
        setLikedIds(current => current.filter(itemId => itemId !== person.id));
        const errorInfo = e && typeof e === 'object' ? (e as { message?: unknown; details?: unknown; hint?: unknown; code?: unknown }) : null;
        const msg = [errorInfo?.message, errorInfo?.details, errorInfo?.hint]
          .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
          .join(' — ') || (e instanceof Error ? e.message : 'Could not send your like. Please try again.');
        if (/super like credit/i.test(msg)) {
          setSuperLikesOpen(true);
        } else if (/active 5|active focus/i.test(msg)) {
          setError(`${msg} Open Messages to wrap up or archive an older thread.`);
        } else if (/daily like limit|velo gold/i.test(msg)) {
          openGoldPrompt(msg, 1);
        } else if (/complete your profile/i.test(msg)) {
          // The database remains authoritative; route the member directly to the editor.
          router.push('/profile?edit=1');
        } else {
          setError(msg);
        }
      } finally {
        pendingSwipeIds.current.delete(person.id);
      }
    },
    [goldUnlocked, myProfile, openGoldPrompt, pinnedId, router, settings.swipeHaptics]
  );

  const pass = useCallback(
    async (id: string) => {
      if (pendingSwipeIds.current.has(id)) return;
      pendingSwipeIds.current.add(id);

      // Instant 0ms optimistic UI transition
      setError('');
      setDetailsOpen(false);
      setDragOffset(0);
      setPassedIds(current => (current.includes(id) ? current : [...current, id]));
      setSessionPassHistory(current => (current.includes(id) ? current : [...current, id]));
      if (pinnedId === id) setPinnedId(null);
      setDetailMember(curr => (curr?.id === id ? null : curr));

      try {
        const supabase = createClient();
        if (!memberIdRef.current) {
          const { data: { session } } = await supabase.auth.getSession();
          if (!session?.user) {
            router.replace(getPostSignOutPath());
            return;
          }
          memberIdRef.current = session.user.id;
        }
        const { error: passError } = await supabase.rpc('swipe_decision', {
          p_target_id: id,
          p_action: 'pass',
        });
        if (passError) throw passError;
      } catch (e) {
        setPassedIds(current => current.filter(itemId => itemId !== id));
        setSessionPassHistory(current => current.filter(itemId => itemId !== id));
        setError(e instanceof Error ? e.message : 'Could not save this decision. Please try again.');
      } finally {
        pendingSwipeIds.current.delete(id);
      }
    },
    [pinnedId, router]
  );

  const rewindLastPass = useCallback(async () => {
    if (!goldUnlocked) {
      openGoldPrompt(
        'Rewind is included with VELO Gold — start with a 24h Pass or full Gold plan.',
        1
      );
      return;
    }
    if (!sessionPassHistory.length) return;
    const lastId = sessionPassHistory[sessionPassHistory.length - 1];
    if (pendingSwipeIds.current.has(lastId)) return;
    pendingSwipeIds.current.add(lastId);

    // Instant 0ms optimistic rewind
    setError('');
    setDetailsOpen(false);
    setPassedIds(current => current.filter(id => id !== lastId));
    setSessionPassHistory(current => current.slice(0, -1));
    setPinnedId(lastId);

    try {
      const supabase = createClient();
      if (!memberIdRef.current) {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user) {
          router.replace(getPostSignOutPath());
          return;
        }
        memberIdRef.current = session.user.id;
      }
      const { error: rewindError } = await supabase.rpc('swipe_decision', {
        p_target_id: lastId,
        p_action: 'rewind',
      });
      if (rewindError) throw rewindError;
    } catch (e) {
      setPassedIds(current => (current.includes(lastId) ? current : [...current, lastId]));
      setSessionPassHistory(current => (current.includes(lastId) ? current : [...current, lastId]));
      const msg = e instanceof Error ? e.message : 'Could not rewind right now.';
      if (/velo gold/i.test(msg)) {
        openGoldPrompt(msg, 1);
      } else {
        setError(msg);
      }
    } finally {
      pendingSwipeIds.current.delete(lastId);
    }
  }, [goldUnlocked, openGoldPrompt, router, sessionPassHistory]);

  const triggerAnimatedSwipe = useCallback(
    (person: Member, action: 'pass' | 'like') => {
      if (swipeExit || pendingSwipeIds.current.has(person.id)) return;
      triggerHaptic('swipe', settings.swipeHaptics);
      const dir = action === 'like' ? 'right' : 'left';
      setIsDragging(false);
      setSwipeExit({ id: person.id, dir });
      swipeExitTimerRef.current = window.setTimeout(() => {
        setSwipeExit(null);
        setDragOffset(0);
        setDragY(0);
        if (action === 'like') {
          void like(person);
        } else {
          void pass(person.id);
        }
      }, 210);
    },
    [like, pass, settings.swipeHaptics, swipeExit]
  );

  useEffect(() => {
    if (viewMode !== 'deck' || loading || !topCard || reportingPerson || blockingPerson || impressionPerson || prefsOpen || detailMember || speedDateOpen) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        triggerAnimatedSwipe(topCard, 'pass');
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        triggerAnimatedSwipe(topCard, 'like');
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        void like(topCard, undefined, 'Super Like');
      } else if (event.key === ' ') {
        event.preventDefault();
        setCardSlide(prev => (prev + 1) % slideTotal);
      } else if (event.key.toLowerCase() === 'z' && sessionPassHistory.length) {
        event.preventDefault();
        void rewindLastPass();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [blockingPerson, detailMember, impressionPerson, like, loading, prefsOpen, reportingPerson, rewindLastPass, sessionPassHistory.length, slideTotal, speedDateOpen, topCard, triggerAnimatedSwipe, viewMode]);

  async function confirmBlock(person: Member) {
    setBusyId(person.id);
    setError('');
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        router.replace(getPostSignOutPath());
        return;
      }
      const { error: blockError } = await supabase
        .from('user_blocks')
        .insert({ blocker_id: user.id, blocked_id: person.id });
      if (blockError && blockError.code !== '23505') throw blockError;
      setBlockedIds(current => [...current, person.id]);
      if (pinnedId === person.id) setPinnedId(null);
      setDetailMember(curr => (curr?.id === person.id ? null : curr));
      setBlockingPerson(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not block this member.');
    } finally {
      setBusyId('');
    }
  }

  async function submitReport(reason: string, details: string) {
    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) {
      router.replace(getPostSignOutPath());
      throw new Error('Please sign in again.');
    }
    const { error: reportError } = await supabase.from('user_reports').insert({
      reporter_id: user.id,
      reported_id: reportingPerson?.id,
      reason,
      details: details.slice(0, 2000) || null,
    });
    if (reportError) throw reportError;
  }

  function onPointerDown(event: React.PointerEvent<HTMLElement>) {
    if (swipeExit) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = event.target as HTMLElement;
    const tapZoneEl = target.closest('[data-tap-zone]') as HTMLElement | null;
    if (!tapZoneEl && target.closest('button, a, input, select, textarea')) return;

    swipeGestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTime: performance.now(),
      axis: 'pending',
      lastX: 0,
      lastY: 0,
      tapZone: (tapZoneEl?.dataset.tapZone as 'prev' | 'next' | undefined) ?? null,
    };
  }

  function onPointerMove(event: React.PointerEvent<HTMLElement>) {
    const g = swipeGestureRef.current;
    if (g.pointerId !== event.pointerId) return;
    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (g.axis === 'pending') {
      if (absX < 7 && absY < 7) return;
      if (absY > absX * 1.15) {
        if (dy < 0) {
          g.axis = 'vertical_up';
          setIsDragging(true);
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            // Ignore capture errors
          }
        } else {
          g.axis = 'vertical';
          g.pointerId = null;
          return;
        }
      } else {
        g.axis = 'horizontal';
        setIsDragging(true);
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Ignore if capture is unsupported
        }
      }
    }

    if (g.axis === 'horizontal') {
      g.lastX = dx;
      g.lastY = dy * 0.22;
      setDragOffset(dx);
      setDragY(dy * 0.22);
      if (dx > 78 && hapticThresholdHitRef.current !== 'like') {
        hapticThresholdHitRef.current = 'like';
        triggerHaptic('threshold', settings.swipeHaptics);
      } else if (dx < -78 && hapticThresholdHitRef.current !== 'pass') {
        hapticThresholdHitRef.current = 'pass';
        triggerHaptic('threshold', settings.swipeHaptics);
      } else if (Math.abs(dx) <= 64 && hapticThresholdHitRef.current !== 'none') {
        hapticThresholdHitRef.current = 'none';
      }
    } else if (g.axis === 'vertical_up') {
      const clampedY = Math.min(0, dy);
      g.lastX = dx * 0.25;
      g.lastY = clampedY;
      setDragOffset(dx * 0.25);
      setDragY(clampedY);
      if (clampedY < -85 && hapticThresholdHitRef.current !== 'super') {
        hapticThresholdHitRef.current = 'super';
        triggerHaptic('threshold', settings.swipeHaptics);
      } else if (clampedY >= -70 && hapticThresholdHitRef.current === 'super') {
        hapticThresholdHitRef.current = 'none';
      }
    }
  }

  function onPointerUp(event: React.PointerEvent<HTMLElement>, person: Member) {
    const g = swipeGestureRef.current;
    if (g.pointerId !== event.pointerId) return;
    const axis = g.axis;
    const tapZone = g.tapZone;
    const dx = g.lastX;
    const dy = g.lastY;
    const elapsed = Math.max(16, performance.now() - g.startTime);
    const velocity = dx / elapsed;

    g.pointerId = null;
    g.axis = 'pending';
    hapticThresholdHitRef.current = 'none';
    setIsDragging(false);

    if (axis === 'vertical_up') {
      setDragOffset(0);
      setDragY(0);
      if (dy < -85) {
        triggerHaptic('swipe', settings.swipeHaptics);
        void like(person, undefined, 'Super Like');
      }
      return;
    }

    if (axis === 'horizontal') {
      if (dx > 78 || (velocity > 0.42 && dx > 36)) {
        triggerAnimatedSwipe(person, 'like');
      } else if (dx < -78 || (velocity < -0.42 && dx < -36)) {
        triggerAnimatedSwipe(person, 'pass');
      } else {
        setDragOffset(0);
        setDragY(0);
      }
      return;
    }

    if (tapZone) {
      triggerHaptic('tap', settings.swipeHaptics);
      if (tapZone === 'prev') {
        setCardSlide(prev => (prev === 0 ? 0 : prev - 1));
      } else {
        setCardSlide(prev => (prev + 1) % slideTotal);
      }
    }
  }

  const activeExitDir = topCard && swipeExit?.id === topCard.id ? swipeExit.dir : null;
  const swipeProgress = activeExitDir ? 1 : Math.min(1, Math.max(Math.abs(dragOffset), Math.abs(dragY)) / 100);
  const likeStampOpacity = activeExitDir === 'right' ? 1 : dragOffset > 16 ? Math.min(1, (dragOffset - 16) / 68) : 0;
  const passStampOpacity = activeExitDir === 'left' ? 1 : dragOffset < -16 ? Math.min(1, (-dragOffset - 16) / 68) : 0;
  const superStampOpacity = dragY < -22 && Math.abs(dragOffset) < 42 ? Math.min(1, (-dragY - 22) / 68) : 0;
  const isDarkStage = viewMode === 'deck' && !exploreTag;
  const hasFilters = Boolean(
    (passportUnlocked && prefs.cityFilter.trim()) ||
      prefs.sortOrder !== 'recommended' ||
      prefs.hasBioOnly ||
      prefs.verifiedOnly ||
      prefs.minPhotos > 1 ||
      prefs.maxDistance !== DEFAULT_PREFS.maxDistance ||
      prefs.ageMin !== DEFAULT_PREFS.ageMin ||
      prefs.ageMax !== DEFAULT_PREFS.ageMax ||
      prefs.lookingForAudience !== DEFAULT_PREFS.lookingForAudience ||
      prefs.lookingForGoal ||
      prefs.zodiac ||
      prefs.education ||
      prefs.familyPlans ||
      prefs.communicationStyle ||
      prefs.loveStyle ||
      prefs.pets ||
      prefs.drinking ||
      prefs.smoking ||
      prefs.workout ||
      prefs.socialMedia ||
      prefs.selectedLanguages.length ||
      prefs.selectedInterests.length ||
      exploreTag ||
      (feedTag === 'astrology' && zodiacFilter !== 'All Signs')
  );
  const zodiacBadge = topCard?.profile_extras?.zodiac || '';
  const musicBadge = topCard?.profile_extras?.listening || topCard?.profile_extras?.topArtists || 'Music Lover';
  const filteredHangoutEvents = useMemo(
    () => hangoutEvents.filter(ev => ev.topic === hangoutTopic || !hangoutTopic),
    [hangoutEvents, hangoutTopic]
  );

  const persistPrefsAndRefresh = useCallback(
    async (next: VeloPrefsState, revision: number, opts: { refreshFeed?: boolean } = {}) => {
      const userId = memberIdRef.current;
      if (!userId || !prefsHydratedRef.current) return false;
      const { refreshFeed = true } = opts;
      prefsSaveActiveCountRef.current += 1;
      setPrefsSaving(true);
      setPrefsSaveError('');
      try {
        const client = createClient();
        const normalizedNext = normalizePrefs(next);
        const targetInterestedIn = audienceToInterestedIn(normalizedNext.lookingForAudience);
        const needsAudienceSync =
          normalizedNext.lookingForAudience !== lastSavedAudienceRef.current ||
          targetInterestedIn !== lastSavedProfileInterestedInRef.current;

        const [confirmedRow] = await Promise.all([
          saveMemberSettings(client, userId, { preferences: normalizedNext }),
          needsAudienceSync
            ? syncAudienceToProfile(client, userId, normalizedNext.lookingForAudience)
            : Promise.resolve(),
        ]);

        const confirmedPrefs = normalizePrefs(confirmedRow.preferences);
        if (revision > lastSavedPrefsRevisionRef.current) {
          lastSavedPrefsRevisionRef.current = revision;
        }
        if (needsAudienceSync) {
          const confirmedInterestedIn = audienceToInterestedIn(confirmedPrefs.lookingForAudience);
          lastSavedAudienceRef.current = confirmedPrefs.lookingForAudience;
          lastSavedProfileInterestedInRef.current = confirmedInterestedIn;
          setMyProfile(curr => (curr ? { ...curr, interested_in: [confirmedInterestedIn] } : curr));
        }
        if (prefsEditRevisionRef.current === revision) {
          latestPrefsRef.current = confirmedPrefs;
          setPrefs(confirmedPrefs);
        }
        // A preference save is complete once Supabase confirms the write.
        // Feed refresh is separate work and must not keep the Save indicator spinning.
        if (refreshFeed) {
          void fetchFeedPage({
            offset: 0,
            append: false,
            tag: feedTag,
            exploreDbId: exploreTag?.dbId ?? '',
          });
        }
        return true;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Could not save discovery preferences to database.';
        setPrefsSaveError(msg);
        setError(msg);
        return false;
      } finally {
        prefsSaveActiveCountRef.current = Math.max(0, prefsSaveActiveCountRef.current - 1);
        setPrefsSaving(prefsSaveActiveCountRef.current > 0);
      }
    },
    [exploreTag?.dbId, feedTag, fetchFeedPage]
  );

  const runPrefsSave = useCallback(
    (next: VeloPrefsState, revision: number, opts: { refreshFeed?: boolean } = {}) => {
      const task = persistPrefsAndRefresh(next, revision, opts);
      prefsSaveInFlightRef.current = task;
      void task.finally(() => {
        if (prefsSaveInFlightRef.current === task) prefsSaveInFlightRef.current = null;
      });
      return task;
    },
    [persistPrefsAndRefresh]
  );

  function updatePrefs(next: VeloPrefsState, immediate = false): Promise<boolean> {
    if (!prefsHydratedRef.current) {
      setPrefsSaveError('Your saved preferences are still loading. Tap Retry if this takes a moment.');
      return Promise.resolve(false);
    }
    const normalized = normalizePrefs(next);
    const revision = ++prefsEditRevisionRef.current;
    latestPrefsRef.current = normalized;
    setPrefs(normalized);
    setPrefsSaveError('');
    pendingPrefsRef.current = normalized;
    if (prefsSaveTimer.current) {
      clearTimeout(prefsSaveTimer.current);
      prefsSaveTimer.current = null;
    }
    if (immediate) {
      pendingPrefsRef.current = null;
      return runPrefsSave(normalized, revision, { refreshFeed: true });
    }
    prefsSaveTimer.current = setTimeout(() => {
      prefsSaveTimer.current = null;
      const toSave = pendingPrefsRef.current;
      const scheduledRevision = prefsEditRevisionRef.current;
      pendingPrefsRef.current = null;
      if (toSave && scheduledRevision > lastSavedPrefsRevisionRef.current) {
        void runPrefsSave(toSave, scheduledRevision, { refreshFeed: true });
      }
    }, 400);
    return Promise.resolve(true);
  }

  const flushPendingPrefs = useCallback(
    async (opts: { refreshFeed?: boolean; finalPrefs?: VeloPrefsState } = {}) => {
      // Never write defaults before real database preferences hydrate, and never
      // re-write when the latest user revision is already confirmed in Supabase.
      if (!prefsHydratedRef.current) return;

      if (prefsSaveTimer.current) {
        clearTimeout(prefsSaveTimer.current);
        prefsSaveTimer.current = null;
      }
      pendingPrefsRef.current = null;

      if (opts.finalPrefs) {
        const normalizedFinal = normalizePrefs(opts.finalPrefs);
        if (JSON.stringify(normalizedFinal) !== JSON.stringify(latestPrefsRef.current)) {
          prefsEditRevisionRef.current += 1;
          latestPrefsRef.current = normalizedFinal;
        }
      }

      const inFlight = prefsSaveInFlightRef.current;
      if (inFlight) {
        await inFlight.catch(() => false);
      }

      if (prefsEditRevisionRef.current <= lastSavedPrefsRevisionRef.current) {
        return;
      }

      const targetRevision = prefsEditRevisionRef.current;
      const snapshot = latestPrefsRef.current;
      const saved = await runPrefsSave(snapshot, targetRevision, {
        refreshFeed: opts.refreshFeed ?? false,
      });
      if (!saved) {
        throw new Error(
          'VELO could not confirm this preference save. Check your connection and try again.'
        );
      }
    },
    [runPrefsSave]
  );

  useEffect(() => {
    flushPendingPrefsRef.current = flushPendingPrefs;
  }, [flushPendingPrefs]);

  async function refreshMyLocation() {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setError('Location services are not supported on this device.');
      return;
    }
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 10000,
          maximumAge: 60 * 1000,
        });
      });
      await syncMemberLocation(createClient(), pos.coords.latitude, pos.coords.longitude);
      setMyProfile(curr => (curr ? { ...curr, has_location: true } : curr));
      await fetchFeedPage({
        offset: 0,
        append: false,
        tag: feedTag,
        exploreDbId: exploreTag?.dbId ?? '',
      });
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not access your GPS location. Check browser location permissions.'
      );
    }
  }

  const isExploreSheet = Boolean(exploreTag && viewMode !== 'explore');

  useEffect(() => {
    return () => {
      if (radarTimerRef.current) clearTimeout(radarTimerRef.current);
      // Do not silently discard a debounced preference edit on route changes.
      void flushPendingPrefsRef.current({ refreshFeed: false }).catch(() => undefined);
    };
  }, []);

  function openExploreCategory(category: ExploreCategory) {
    if (radarTimerRef.current) clearTimeout(radarTimerRef.current);
    setExploreTag(category);
    setViewMode('deck');
    setCardSlide(0);
    setDetailsOpen(false);
    setRadarActive(true);
    radarTimerRef.current = setTimeout(() => setRadarActive(false), 520);
    void fetchFeedPage({
      offset: 0,
      append: false,
      tag: 'foryou',
      exploreDbId: category.dbId,
    });
  }

  return (
    <div className={`member-shell${isDarkStage ? ' is-dark' : ''}${isExploreSheet ? ' is-explore-sheet' : ''}`}>
      <MemberNav variant={isDarkStage ? 'dark' : 'light'} />
      <main className={viewMode === 'deck' ? `swipe-main${isExploreSheet ? ' exp-sheet-main' : ''}` : `page-main${isExploreSheet ? ' exp-sheet-grid-main' : ''}`}>
        {isExploreSheet && exploreTag ? (
          <ExploreCategoryHeader
            title={exploreTag.title}
            art={exploreTag.art}
            totalCount={visibleMembers.length}
            activeNowCount={visibleMembers.filter(m => isActiveNow(m.last_active_at)).length}
            viewMode={viewMode === 'grid' ? 'grid' : 'stack'}
            hasFilters={hasFilters}
            canRewind={!goldUnlocked || sessionPassHistory.length > 0}
            onRewind={() => void rewindLastPass()}
            onBack={() => {
              if (radarTimerRef.current) clearTimeout(radarTimerRef.current);
              setRadarActive(false);
              setExploreTag(null);
              setViewMode('explore');
              void fetchFeedPage({ offset: 0, append: false, tag: feedTag, exploreDbId: '' });
            }}
            onToggleView={mode => setViewMode(mode === 'grid' ? 'grid' : 'deck')}
            onOpenBoost={() => setBoostOpen(true)}
            onOpenPrefs={() => setPrefsOpen(true)}
          />
        ) : (
          <div className={`swipe-topbar${viewMode !== 'explore' ? ' v6-swipe-topbar' : ''}`}>
            {viewMode !== 'explore' ? (
              <>
                <div className="v6-topbar-utility">
                  <div className="v6-topbar-left">
                    <button
                      type="button"
                      className="swipe-filter-btn v6-top-icon-btn"
                      aria-label="Open My Preferences"
                      onClick={() => setPrefsOpen(true)}
                    >
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <line x1="4" y1="6" x2="20" y2="6" />
                        <circle cx="9" cy="6" r="2" fill="currentColor" />
                        <line x1="4" y1="12" x2="20" y2="12" />
                        <circle cx="15" cy="12" r="2" fill="currentColor" />
                        <line x1="4" y1="18" x2="20" y2="18" />
                        <circle cx="10" cy="18" r="2" fill="currentColor" />
                      </svg>
                      {hasFilters && <span className="swipe-filter-dot" aria-hidden="true" />}
                    </button>
                    <span className="v6-topbar-wordmark" aria-hidden="true">
                      VELO<span className="v6-wordmark-dot">.</span>
                    </span>
                  </div>

                  {isDarkStage && (
                    <div className="v5-topbar-actions v6-topbar-actions">
                      {settings.activeCapEnabled && (
                        <Link href="/matches" className="v4-active-cap-pill" title="Active 5 Focus limit">
                          {activeChatsCount}/5
                        </Link>
                      )}
                      <button
                        type="button"
                        className={`ft-bar-btn v5-compact-action v6-speed-btn${isSpeedDatePeakHour().active ? ' is-peak' : ''}`}
                        aria-label="Peak-hour 3-minute audio speed date"
                        title={isSpeedDatePeakHour().label}
                        onClick={() => setSpeedDateOpen(true)}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="9" y="2" width="6" height="12" rx="3" />
                          <path d="M5 10a7 7 0 0 0 14 0" />
                          <line x1="12" y1="17" x2="12" y2="22" />
                        </svg>
                        <span className="v5-action-label-desktop">
                          {isSpeedDatePeakHour().active ? 'Evening Drop · Live' : 'Speed Date'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`ft-bar-btn v5-compact-action v6-irl-btn${freeTonightActive ? ' active' : ''}`}
                        aria-label="Free This Week or Tonight IRL status"
                        aria-expanded={freeTonightOpen}
                        onClick={() => setFreeTonightOpen(curr => !curr)}
                      >
                        {freeTonightActive && (
                          <span className="v5-status-dot is-on" aria-hidden="true" />
                        )}
                        <span>
                          {freeTonightActive
                            ? freeTonightWindow === 'week'
                              ? 'This week'
                              : freeTonightWindow === 'weekend'
                                ? 'Weekend'
                                : 'Tonight'
                            : 'Free IRL'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`swipe-boost-btn v6-boost-btn${boostActive ? ' active' : ''}`}
                        aria-label="Boost profile spotlight"
                        title={boostActive ? 'Boost active now' : boostCredits > 0 ? `Activate Boost (${boostCredits} left)` : 'Get more views with Boost'}
                        onClick={() => setBoostOpen(true)}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
                        </svg>
                      </button>
                    </div>
                  )}
                </div>

                <div className="swipe-mode-pills v6-feed-tabs" role="tablist" aria-label="Discovery feeds">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'foryou'}
                    className={`swipe-mode-pill v6-feed-tab${viewMode === 'deck' && feedTag === 'foryou' ? ' active' : ''}`}
                    onClick={() => switchFeedTag('foryou')}
                  >
                    For You
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'top5'}
                    className={`swipe-mode-pill v6-feed-tab${viewMode === 'deck' && feedTag === 'top5' ? ' active' : ''}`}
                    onClick={() => switchFeedTag('top5')}
                  >
                    Top 5
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'recent'}
                    className={`swipe-mode-pill v6-feed-tab${viewMode === 'deck' && feedTag === 'recent' ? ' active' : ''}`}
                    onClick={() => switchFeedTag('recent')}
                  >
                    Active
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'doubledate'}
                    className={`swipe-mode-pill v6-feed-tab${viewMode === 'deck' && feedTag === 'doubledate' ? ' active' : ''}`}
                    onClick={() => switchFeedTag('doubledate')}
                  >
                    Double Date
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'hangouts'}
                    className={`swipe-mode-pill v6-feed-tab${viewMode === 'deck' && feedTag === 'hangouts' ? ' active' : ''}`}
                    onClick={() => {
                      switchFeedTag('hangouts');
                    }}
                  >
                    Hangouts
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'music'}
                    className={`swipe-mode-pill v6-feed-tab${viewMode === 'deck' && feedTag === 'music' ? ' active' : ''}`}
                    onClick={() => switchFeedTag('music')}
                  >
                    Music
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'astrology'}
                    className={`swipe-mode-pill v6-feed-tab${viewMode === 'deck' && feedTag === 'astrology' ? ' active' : ''}`}
                    onClick={() => switchFeedTag('astrology')}
                  >
                    Astrology
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'grid'}
                    className={`swipe-mode-pill v6-feed-tab tabular-nums${viewMode === 'grid' ? ' active' : ''}`}
                    onClick={() => setViewMode('grid')}
                  >
                    Grid · {hasFilters || zodiacFilter !== 'All Signs' || feedRefreshing || prefsSaving ? visibleMembers.length : (totalAvailable || visibleMembers.length)}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="explore-header" style={{ marginBottom: 0 }}>
                  <h1>Explore</h1>
                </div>
                <button
                  type="button"
                  className="swipe-filter-btn"
                  aria-label="Open My Preferences"
                  onClick={() => setPrefsOpen(true)}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <line x1="4" y1="6" x2="20" y2="6" />
                    <circle cx="9" cy="6" r="2" fill="currentColor" />
                    <line x1="4" y1="12" x2="20" y2="12" />
                    <circle cx="15" cy="12" r="2" fill="currentColor" />
                    <line x1="4" y1="18" x2="20" y2="18" />
                    <circle cx="10" cy="18" r="2" fill="currentColor" />
                  </svg>
                  {hasFilters && <span className="swipe-filter-dot" aria-hidden="true" />}
                </button>
              </>
            )}
          </div>
        )}

        {viewMode === 'deck' && !exploreTag && feedTag === 'astrology' && (
          <div className="mode-context-bar" role="group" aria-label="Filter by zodiac sign">
            {ZODIAC_OPTIONS.map(sign => (
              <button
                key={sign}
                type="button"
                className={`mode-context-pill${zodiacFilter === sign ? ' active' : ''}`}
                onClick={() => setZodiacFilter(sign)}
              >
                {sign}
              </button>
            ))}
          </div>
        )}

        {viewMode === 'deck' && !exploreTag && feedTag === 'doubledate' && (
          <div className="mode-context-bar" role="group" aria-label="Double Date crew">
            <button
              type="button"
              className="mode-context-pill active"
              onClick={() => setFriendsOpen(true)}
            >
              🥂 Crew ({doubleDateCrew?.members?.length ?? 0}/4) · Manage &amp; Chat
            </button>
            {(doubleDateCrew?.members ?? []).map(member => (
              <span key={member.user_id} className="mode-context-pill">
                {member.first_name}
                {member.is_owner ? ' (Host)' : ''}
              </span>
            ))}
            {doubleDateCrew?.vibe && (
              <span className="mode-context-pill">{doubleDateCrew.vibe}</span>
            )}
          </div>
        )}

        {viewMode === 'deck' && !exploreTag && freeTonightOpen && (
          <div className="v4-irl-panel" role="region" aria-label="Verified IRL Availability Window">
            {!myProfile?.is_verified ? (
              <div className="v4-irl-verify-gate">
                <span>Complete 10s Video Verification so verified members know you&apos;re ready to meet IRL.</span>
                <Link href="/profile?verify=1" className="btn-primary">
                  Verify free →
                </Link>
              </div>
            ) : (
              <>
                <div className="v4-irl-window-tabs" role="group" aria-label="Availability window duration">
                  {(
                    [
                      { id: 'tonight', label: 'Tonight · 4h' },
                      { id: 'weekend', label: 'This Weekend' },
                      { id: 'week', label: 'This Week' },
                    ] as const
                  ).map(tab => (
                    <button
                      key={tab.id}
                      type="button"
                      className={`mode-context-pill${freeTonightWindow === tab.id ? ' active' : ''}`}
                      onClick={() => setFreeTonightWindow(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                  {freeTonightActive && (
                    <button
                      type="button"
                      disabled={freeTonightSaving}
                      className="mode-context-pill"
                      onClick={() => void toggleFreeTonight(false)}
                    >
                      Turn off
                    </button>
                  )}
                </div>

                <div className="v4-irl-presets">
                  {IRL_WINDOW_PRESETS.map(preset => (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={freeTonightSaving}
                      className={`mode-context-pill${freeTonightActive && freeTonightVibe === preset.vibe ? ' active' : ''}`}
                      onClick={() => {
                        setFreeTonightWindow(preset.window);
                        void toggleFreeTonight(true, preset.vibe, preset.window);
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <form
                  className="v4-irl-custom-form"
                  onSubmit={event => {
                    event.preventDefault();
                    const note = freeTonightCustom.trim();
                    if (!note) return;
                    void toggleFreeTonight(true, note, freeTonightWindow);
                  }}
                >
                  <input
                    type="text"
                    value={freeTonightCustom}
                    onChange={e => setFreeTonightCustom(e.target.value)}
                    placeholder={`e.g. Coffee in ${myProfile?.city || 'Westlands'} · Sat afternoon`}
                    maxLength={60}
                  />
                  <button type="submit" disabled={freeTonightSaving || !freeTonightCustom.trim()}>
                    {freeTonightSaving ? 'Saving…' : 'Set IRL Plan'}
                  </button>
                </form>
              </>
            )}
          </div>
        )}

        {viewMode === 'deck' && !exploreTag && feedTag === 'hangouts' && (
          <div className="mode-context-bar" role="group" aria-label="Group Hangouts">
            <button
              type="button"
              className="mode-context-pill active"
              onClick={() => setHangoutsOpen(true)}
            >
              + Host / View All ({hangoutEvents.length})
            </button>
            {['Trivia Night', 'Rooftop Drinks', 'Coffee & Gallery', 'Live Music'].map(topic => (
              <button
                key={topic}
                type="button"
                className={`mode-context-pill${hangoutTopic === topic ? ' active' : ''}`}
                onClick={() => setHangoutTopic(topic)}
              >
                {topic}
              </button>
            ))}
            {filteredHangoutEvents.slice(0, 3).map(ev => {
              const joined = joinedHangoutIds.includes(ev.id);
              return (
                <button
                  key={ev.id}
                  type="button"
                  className="mode-context-pill"
                  onClick={() => setHangoutsOpen(true)}
                >
                  {ev.title} · {ev.city} {joined ? '✓' : ''}
                </button>
              );
            })}
          </div>
        )}

        {matchedChat && (
          <div className="velo-match-overlay" role="dialog" aria-modal="true" aria-labelledby="velo-match-title">
            <div className="velo-match-card">
              <div className="velo-match-confetti" aria-hidden="true">✦　✧　✦</div>
              <p className="velo-match-eyebrow">THE FEELING IS MUTUAL</p>
              <h2 id="velo-match-title">It’s a match!</h2>
              <p className="velo-match-subtitle">You and {matchedChat.name} like each other.</p>
              <div className="velo-match-photos">
                <span className="velo-match-photo">
                  {matchedChat.myAvatarUrl ? <Image src={matchedChat.myAvatarUrl} alt="Your profile" fill sizes="112px" /> : <span>Y</span>}
                </span>
                <span className="velo-match-heart" aria-hidden="true">♥</span>
                <span className="velo-match-photo">
                  {matchedChat.avatarUrl ? <Image src={matchedChat.avatarUrl} alt={matchedChat.name} fill sizes="112px" /> : <span>{matchedChat.name.slice(0,1).toUpperCase()}</span>}
                </span>
              </div>
              <label className="velo-match-message-label" htmlFor="velo-match-message">Skip “Hey” — pick an opener or quick date idea</label>
              <div className="v5-opener-chips" role="group" aria-label="Quick openers">
                {buildContextualOpeners({
                  firstName: matchedChat.name.split(' ')[0],
                  sharedInterest: matchedChat.sharedInterest,
                  city: matchedChat.city,
                })
                  .slice(0, 2)
                  .map(line => (
                    <button
                      key={line}
                      type="button"
                      className="v5-opener-chip"
                      onClick={() => setMatchMessageDraft(line)}
                    >
                      {line}
                    </button>
                  ))}
                {(() => {
                  const spot = getCuratedSpotsForCity(matchedChat.city || myProfile?.city).spots[0];
                  if (!spot) return null;
                  const text = `${spot.activity} at ${spot.name} (${spot.neighborhood}) this week?`;
                  return (
                    <button
                      key={spot.id}
                      type="button"
                      className="v5-opener-chip is-date"
                      onClick={() => {
                        setMatchMessageDraft(text);
                        void Promise.resolve(
                          createClient().rpc('log_funnel_event', {
                            p_event_type: 'micro_date_chip_used',
                            p_target_id: matchedChat.matchId,
                            p_meta: { source: 'match_modal', spot: spot.name },
                          })
                        ).catch(() => undefined);
                      }}
                    >
                      ☕ {spot.name} · {spot.neighborhood}
                    </button>
                  );
                })()}
              </div>
              <textarea
                id="velo-match-message"
                className="velo-match-message-input"
                value={matchMessageDraft}
                onChange={event => setMatchMessageDraft(event.target.value)}
                placeholder={`Say hello to ${matchedChat.name.split(' ')[0]}…`}
                maxLength={2000}
                rows={2}
              />
              <button
                type="button"
                className="velo-match-send"
                disabled={sendingMatchMessage || !matchMessageDraft.trim()}
                onClick={async () => {
                  const body = matchMessageDraft.trim();
                  const senderId = memberIdRef.current;
                  if (!body || !senderId || sendingMatchMessage) return;
                  setSendingMatchMessage(true);
                  try {
                    const { data: insertedMsg, error: sendError } = await createClient()
                      .from('messages')
                      .insert({
                        match_id: matchedChat.matchId,
                        sender_id: senderId,
                        body,
                      })
                      .select('id')
                      .single();
                    if (sendError) throw sendError;
                    if (insertedMsg?.id) {
                      void triggerPushNotification(
                        {
                          type: 'new_message',
                          match_id: matchedChat.matchId,
                          message_id: insertedMsg.id,
                          preview: body,
                        },
                        accessTokenRef.current
                      );
                    }
                    setMatchedChat(null);
                    setMatchMessageDraft('');
                    setViewMode('deck');
                  } catch (sendError) {
                    setError(sendError instanceof Error ? sendError.message : 'Could not send your message. Please try again.');
                  } finally {
                    setSendingMatchMessage(false);
                  }
                }}
              >
                {sendingMatchMessage ? 'Sending…' : 'Send message'}
              </button>
              <button type="button" className="velo-match-later" onClick={() => { setMatchedChat(null); setViewMode('deck'); }}>
                Back to Swipe
              </button>
            </div>
          </div>
        )}

        {!loading && myProfile && !myProfile.is_complete && onboardingDismissed && (
          <div className="velo-onboard-banner" role="status">
            <span>Finish your 1-minute profile to start matching with people you like.</span>
            <button
              type="button"
              className="btn-primary"
              onClick={() => setOnboardingDismissed(false)}
            >
              Finish setup
            </button>
          </div>
        )}

        {!loading && myProfile?.is_complete && myProfile.is_verified === false && viewMode !== 'explore' && (
          <div className="discover-verify-strip" role="region" aria-label="Profile verification">
            <span>Verify free in 10s for the blue tick and stronger match priority</span>
            <Link href="/profile?verify=1" className="discover-verify-cta">
              Verify →
            </Link>
          </div>
        )}

        {!loading && viewMode !== 'explore' && (membershipStatus?.is_expiring_soon || membershipStatus?.recently_expired) && (
          <div className="velo-winback-strip" role="region" aria-label="Membership renewal status">
            <span>
              {membershipStatus.is_expiring_soon
                ? `VELO ${membershipStatus.tier === 'platinum' ? 'Platinum' : membershipStatus.tier === 'plus' ? 'Plus' : 'Gold'} expires in ${Math.max(1, membershipStatus.hours_remaining ?? 1)}h — keep uninterrupted likes & reveals.`
                : `Welcome back — reactivate VELO ${membershipStatus.last_tier === 'platinum' ? 'Platinum' : membershipStatus.last_tier === 'plus' ? 'Plus' : 'Gold'} in 1 tap.`}
            </span>
            <button
              type="button"
              className="velo-winback-cta"
              onClick={() => {
                setTierDuration(membershipStatus.is_expiring_soon ? 30 : 3);
                setTierPrompt(
                  membershipStatus.is_expiring_soon
                    ? 'Renew before expiry so your Likes You access stays open.'
                    : 'Restart your VELO perks with a Weekend Pass or 1 Month.'
                );
                setTierOpen(true);
                void Promise.resolve(
                  createClient().rpc('log_funnel_event', {
                    p_event_type: 'expiry_winback_clicked',
                    p_meta: {
                      source: 'discover',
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

        {error && (
          <p className="banner-error" role="alert">
            {error}
          </p>
        )}

        {likeToast && (
          <div className="swipe-like-toast" role="status" aria-live="polite">
            <span>{likeToast}</span>
          </div>
        )}

        {(feedRefreshing || prefsSaving) && !loading && !categoryLoading && (
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <VeloSyncPill
              label={prefsSaving ? 'Saving preferences…' : 'Updating matches…'}
              dark={isDarkStage}
            />
          </div>
        )}

        {loading ? (
          viewMode === 'explore' ? (
            <section aria-label="Loading Explore categories" aria-busy="true">
              <div className="explore-skeleton-sub" />
              <div className="explore-grid">
                {[0, 1, 2, 3, 4, 5].map(idx => (
                  <div key={idx} className="explore-tile-skeleton" />
                ))}
              </div>
            </section>
          ) : (
            <SwipeDeckSkeleton dark={isDarkStage} />
          )
        ) : isExploreSheet && (categoryLoading || radarActive) && viewMode === 'deck' ? (
          <ExploreRadarLoader avatarUrl={myProfile?.avatar_url} />
        ) : feedRefreshing && viewMode === 'deck' && visibleMembers.length === 0 ? (
          <SwipeDeckSkeleton dark={isDarkStage} />
        ) : viewMode === 'explore' ? (
          <section aria-label="Explore categories">
            <p className="explore-subtitle">
              Find people with similar relationship goals
            </p>
            <div className="explore-grid">
              {exploreCategories.map(category => (
                <button
                  key={category.id}
                  type="button"
                  className="explore-tile"
                  onClick={() => openExploreCategory(category)}
                >
                  <div className="explore-tile-art">
                    <ExploreIllustration art={category.art} />
                  </div>
                  <div className="explore-tile-foot">
                    <strong>{category.title}</strong>
                    <span className="explore-tile-count tabular-nums">
                      {formatExploreCount(category.count)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        ) : visibleMembers.length === 0 && !categoryLoading && !feedRefreshing ? (
          <div className="empty-state">
            <h2>
              {feedTag === 'top5'
                ? 'You’ve seen today’s Top 5 Picks.'
                : hasFilters
                  ? 'No matches in this range.'
                  : 'You have seen everyone for now.'}
            </h2>
            <p>
              {feedTag === 'top5'
                ? 'Fresh curated compatibility picks arrive daily — keep browsing your For You feed in the meantime.'
                : hasFilters
                  ? `No profiles matched your current filters (${isUnlimitedDistance(prefs.maxDistance) ? 'no distance limit' : `within ${prefs.maxDistance} ${settings.distanceUnit}`}, ages ${prefs.ageMin}–${prefs.ageMax}). Widen your preferences or reset to see more people.`
                  : 'Check your active matches, or unlock VELO Gold to rewind your last pass.'}
            </p>
            <div className="card-action-row" style={{ justifyContent: 'center' }}>
              {feedTag === 'top5' && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => switchFeedTag('foryou')}
                >
                  Browse For You
                </button>
              )}
              {sessionPassHistory.length > 0 && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void rewindLastPass()}
                >
                  {goldUnlocked ? '↩ Rewind last pass' : '↩ Rewind · VELO Gold'}
                </button>
              )}
              {hasFilters && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    updatePrefs(DEFAULT_PREFS, true);
                    setExploreTag(null);
                    setZodiacFilter('All Signs');
                    setFeedTag('foryou');
                    setViewMode('deck');
                  }}
                >
                  Reset filters
                </button>
              )}
              {!hasFilters && members.length === 0 && feedTag !== 'top5' && (
                <Link className="btn-primary" href="/profile">
                  Review my profile ↗
                </Link>
              )}
            </div>
          </div>
        ) : viewMode === 'deck' && topCard ? (
          <>
            {!exploreTag && feedTag === 'top5' && activeTopPicks.length > 0 && (
              <div className="discover-top-picks-strip" aria-label="Today's Top 5 Picks">
                <span className="discover-top-picks-label">Top 5</span>
                {activeTopPicks.slice(0, 5).map(pick => (
                  <button
                    key={pick.id}
                    type="button"
                    className={`discover-top-pick-btn${topCard.id === pick.id ? ' active' : ''}`}
                    onClick={() => setPinnedId(pick.id)}
                    title={pick.match_reasons?.[0] || `Jump to ${pick.display_name}`}
                  >
                    <span className="discover-top-pick-avatar">
                      {pick.avatar_url && !brokenImages[pick.id] ? (
                        <Image
                          unoptimized={!isOptimizableImageUrl(pick.avatar_url)}
                          fill
                          sizes="26px"
                          src={pick.avatar_url}
                          alt=""
                          style={{ objectFit: 'cover' }}
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span>{pick.display_name.slice(0, 1).toUpperCase()}</span>
                      )}
                    </span>
                    <span>{pick.display_name.split(' ')[0]}</span>
                  </button>
                ))}
              </div>
            )}

          <div className={`swipe-stage-layout single-column${isExploreSheet ? ' exp-deck-layout' : ''}`}>
            <div className="swipe-deck-column">
              <div className={`swipe-card-stack${isExploreSheet ? ' exp-deck-stack' : ''}`}>
                {nextCard && isSafeImageUrl(nextCard.avatar_url) && !brokenImages[nextCard.id] && (
                  <div
                    className="swipe-card-behind"
                    aria-hidden="true"
                    style={{
                      transform: `scale(${0.955 + swipeProgress * 0.045})`,
                      opacity: 0.55 + swipeProgress * 0.45,
                      transition: isDragging
                        ? 'none'
                        : 'transform 320ms cubic-bezier(0.22, 1.12, 0.36, 1), opacity 220ms ease',
                    }}
                  >
                    <Image unoptimized={!isOptimizableImageUrl(nextCard.avatar_url)} width={1200} height={1200} src={nextCard.avatar_url} alt="" referrerPolicy="no-referrer" />
                  </div>
                )}

                <article
                  className={`swipe-card${isExploreSheet ? ' exp-video-card' : ''}${isDragging ? ' is-dragging' : ''}`}
                  key={topCard.id}
                  style={{
                    transform:
                      activeExitDir === 'right'
                        ? 'translate3d(134%, 22px, 0) rotate(19deg)'
                        : activeExitDir === 'left'
                          ? 'translate3d(-134%, 22px, 0) rotate(-19deg)'
                          : `translate3d(${dragOffset}px, ${dragY + Math.abs(dragOffset) * 0.036}px, 0) rotate(${dragOffset * 0.044}deg)`,
                    opacity: activeExitDir ? 0 : 1,
                    transition: isDragging
                      ? 'none'
                      : activeExitDir
                        ? 'transform 220ms cubic-bezier(0.32, 0, 0.67, 0), opacity 190ms ease'
                        : 'transform 340ms cubic-bezier(0.22, 1.14, 0.36, 1), opacity 200ms ease',
                    touchAction: 'pan-y',
                  }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={e => onPointerUp(e, topCard)}
                  onPointerCancel={e => onPointerUp(e, topCard)}
                >
                  {feedTag === 'doubledate' && nextCard ? (
                    <div className="double-date-split">
                      <div className="double-date-pane">
                        {topCard.avatar_url && !brokenImages[topCard.id] ? (
                          <Image unoptimized={!isOptimizableImageUrl(topCard.avatar_url)} width={1200} height={1200}
                            src={topCard.avatar_url}
                            alt={`${topCard.display_name} portrait`}
                            draggable={false}
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <span className="swipe-card-monogram">
                            {topCard.display_name.slice(0, 1).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="double-date-pane">
                        {nextCard.avatar_url && !brokenImages[nextCard.id] ? (
                          <Image unoptimized={!isOptimizableImageUrl(nextCard.avatar_url)} width={1200} height={1200}
                            src={nextCard.avatar_url}
                            alt={`${nextCard.display_name} portrait`}
                            draggable={false}
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <span className="swipe-card-monogram">
                            {nextCard.display_name.slice(0, 1).toUpperCase()}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : currentCardPhoto && !brokenImages[`${topCard.id}-${cardSlide}`] ? (
                    <Image
                      key={`${topCard.id}-slide-${cardSlide % Math.max(1, topPhotos.length)}`}
                      className="v5-card-photo-fade"
                      unoptimized={!isOptimizableImageUrl(currentCardPhoto)}
                      width={1200}
                      height={1200}
                      priority
                      src={currentCardPhoto}
                      alt={`${topCard.display_name} photo ${cardSlide + 1}`}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages(current => ({ ...current, [`${topCard.id}-${cardSlide}`]: true }))
                      }
                    />
                  ) : (
                    <span className="swipe-card-monogram">
                      {topCard.display_name.slice(0, 1).toUpperCase()}
                    </span>
                  )}

                  <div className="swipe-card-bars" aria-hidden="true">
                    {Array.from({ length: slideTotal }).map((_, idx) => (
                      <span key={idx} className={cardSlide === idx ? 'active' : ''} />
                    ))}
                  </div>

                  {!isExploreSheet &&
                    !isUnlimitedDistance(prefs.maxDistance) &&
                    ((topCard.out_of_distance ??
                      (typeof topCard.distance_km === 'number' &&
                        Number.isFinite(topCard.distance_km) &&
                        topCard.distance_km > maxDistanceToKm(prefs.maxDistance, settings.distanceUnit))) ||
                      topCard.out_of_age ||
                      topCard.age < prefs.ageMin ||
                      topCard.age > prefs.ageMax) && (
                      <button
                        type="button"
                        className="v5-expanded-range-pill"
                        onClick={e => {
                          e.stopPropagation();
                          setPrefsOpen(true);
                          void Promise.resolve(
                            createClient().rpc('log_funnel_event', {
                              p_event_type: 'range_banner_adjusted',
                            })
                          ).catch(() => undefined);
                        }}
                      >
                        <span>
                          Expanded beyond your{' '}
                          {topCard.out_of_distance ||
                          (typeof topCard.distance_km === 'number' &&
                            topCard.distance_km > maxDistanceToKm(prefs.maxDistance, settings.distanceUnit))
                            ? `${prefs.maxDistance} ${settings.distanceUnit} radius`
                            : 'age range'}
                        </span>
                        <strong>Adjust</strong>
                      </button>
                    )}

                  <div className="swipe-card-tap-zones" aria-label="Cycle profile photos and highlights">
                    <button
                      type="button"
                      data-tap-zone="prev"
                      aria-label="Previous photo"
                      onClick={e => {
                        if (e.detail === 0) setCardSlide(prev => (prev === 0 ? 0 : prev - 1));
                      }}
                    />
                    <button
                      type="button"
                      data-tap-zone="next"
                      aria-label="Next photo"
                      onClick={e => {
                        if (e.detail === 0) setCardSlide(prev => (prev + 1) % slideTotal);
                      }}
                    />
                  </div>

                  {likeStampOpacity > 0 && (
                    <div
                      className="swipe-drag-tint is-like"
                      aria-hidden="true"
                      style={{ opacity: likeStampOpacity * 0.4 }}
                    />
                  )}
                  {passStampOpacity > 0 && (
                    <div
                      className="swipe-drag-tint is-pass"
                      aria-hidden="true"
                      style={{ opacity: passStampOpacity * 0.4 }}
                    />
                  )}

                  {likeStampOpacity > 0 &&
                    (isExploreSheet ? (
                      <span
                        className="exp-drag-stamp is-like"
                        aria-hidden="true"
                        style={{
                          opacity: likeStampOpacity,
                          transform: `scale(${0.82 + likeStampOpacity * 0.18})`,
                        }}
                      >
                        <svg width="56" height="56" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                        </svg>
                      </span>
                    ) : (
                      <span
                        className="swipe-stamp swipe-stamp-like"
                        style={{
                          opacity: likeStampOpacity,
                          transform: `rotate(-12deg) scale(${0.86 + likeStampOpacity * 0.14})`,
                        }}
                      >
                        LIKE
                      </span>
                    ))}
                  {passStampOpacity > 0 &&
                    (isExploreSheet ? (
                      <span
                        className="exp-drag-stamp is-pass"
                        aria-hidden="true"
                        style={{
                          opacity: passStampOpacity,
                          transform: `scale(${0.82 + passStampOpacity * 0.18})`,
                        }}
                      >
                        <svg width="58" height="58" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round">
                          <path d="M18 6 6 18M6 6l12 12" />
                        </svg>
                      </span>
                    ) : (
                      <span
                        className="swipe-stamp swipe-stamp-pass"
                        style={{
                          opacity: passStampOpacity,
                          transform: `rotate(12deg) scale(${0.86 + passStampOpacity * 0.14})`,
                        }}
                      >
                        NOPE
                      </span>
                    ))}

                  {superStampOpacity > 0 && (
                    <span
                      className="swipe-stamp swipe-super-drag-stamp"
                      style={{
                        opacity: superStampOpacity,
                        transform: `scale(${0.86 + superStampOpacity * 0.14})`,
                      }}
                    >
                      SUPER LIKE
                    </span>
                  )}

                  <div className="swipe-card-scrim" />

                  <div className={`swipe-card-bottom${isExploreSheet ? ' is-explore-bottom' : ''}`}>
                    <div className="swipe-card-overlay">
                      {isExploreSheet ? (
                        isActiveNow(topCard.last_active_at) ? (
                          <div className="swipe-unboxed-status">
                            <span>Active{topCard.reply_badge ? ` · ${topCard.reply_badge}` : ''}</span>
                          </div>
                        ) : null
                      ) : feedTag === 'doubledate' && nextCard ? (
                        <span className="double-date-banner-pill">🥂 Double Date · Match with pairs</span>
                      ) : feedTag === 'hangouts' ? (
                        <span className="double-date-banner-pill" style={{ borderColor: '#1ee598', color: '#6ee7b7', background: 'rgba(6,46,33,0.75)' }}>
                          🌿 Group Hangouts · {hangoutTopic}
                        </span>
                      ) : feedTag === 'astrology' ? (
                        <span className="double-date-banner-pill" style={{ borderColor: '#c084fc', color: '#e9d5ff', background: 'rgba(88,28,135,0.55)' }}>
                          ✨ Astrology · {zodiacBadge || 'Check star chart'}
                        </span>
                      ) : feedTag === 'music' ? (
                        <span className="double-date-banner-pill" style={{ borderColor: '#4ade80', color: '#bbf7d0', background: 'rgba(20,83,45,0.55)' }}>
                          🎵 {musicBadge}
                        </span>
                      ) : (
                        <div className="swipe-unboxed-status">
                          <span>
                            {formatRelativeActive(topCard.last_active_at)}
                            {topCard.reply_badge ? ` · ${topCard.reply_badge}` : ''}
                            {topCard.reliability_badge ? ` · ✓ ${topCard.reliability_badge}` : ''}
                          </span>
                          {topCard.free_tonight_until && new Date(topCard.free_tonight_until).getTime() > nowTs && (
                            <span className="swipe-tonight-cue">
                              · {formatIrlWindowLabel(topCard.free_tonight_window)}
                              {topCard.free_tonight_vibe ? ` · ${topCard.free_tonight_vibe}` : ''}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="swipe-name-row">
                        <div className="swipe-name-title">
                          {feedTag === 'doubledate' && nextCard ? (
                            <h2 className="tabular-nums" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                              <button
                                type="button"
                                className="name-detail-btn"
                                onClick={() => setDetailMember(topCard)}
                              >
                                {topCard.display_name.split(' ')[0]} {topCard.age}
                              </button>
                              <span>&amp;</span>
                              <button
                                type="button"
                                className="name-detail-btn"
                                onClick={() => setDetailMember(nextCard)}
                              >
                                {nextCard.display_name.split(' ')[0]} {nextCard.age}
                              </button>
                            </h2>
                          ) : (
                            <button
                              type="button"
                              className="name-detail-btn"
                              aria-label={`View full profile for ${topCard.display_name}`}
                              onClick={() => setDetailMember(topCard)}
                            >
                              <h2 className="tabular-nums">
                                {topCard.display_name} {topCard.age}
                              </h2>
                            </button>
                          )}
                          {(topCard.is_verified ||
                            (topCard.profile_extras?.isVerified &&
                              topCard.profile_extras?.verificationEngine === 'mediapipe_face_landmarker')) && (
                            <VerifiedBadge />
                          )}
                          {(topCard.vouch_count ?? topCard.approved_vouches?.length ?? 0) > 0 && (
                            <button
                              type="button"
                              className="v5-vouch-pill"
                              title="Read real friend vouches"
                              onClick={e => {
                                e.stopPropagation();
                                setDetailMember(topCard);
                              }}
                            >
                              ✓ Vouched · {topCard.vouch_count ?? topCard.approved_vouches?.length}
                            </button>
                          )}
                        </div>
                        <div className="v5-card-right-actions">
                          {!isExploreSheet && (
                            <button
                              type="button"
                              className="v5-react-photo-btn"
                              aria-label={`React to ${topCard.display_name}'s photo ${cardSlide + 1}`}
                              title="Reply to this specific slide"
                              onClick={e => {
                                e.stopPropagation();
                                setImpressionPerson(topCard);
                                setImpressionContext(
                                  cardSlide % 3 === 1 && topCard.profile_extras?.prompt3Answer
                                    ? `Replying to Prompt: ${topCard.profile_extras.prompt3Title || 'Highlight'}`
                                    : `Replying to Photo #${(cardSlide % Math.max(1, topPhotos.length)) + 1}`
                                );
                                setImpressionDraft('');
                              }}
                            >
                              ✦
                            </button>
                          )}
                          <button
                            type="button"
                            className="swipe-info-btn"
                            aria-label={`Open full profile for ${topCard.display_name}`}
                            onClick={() => setDetailMember(topCard)}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6">
                              <path d="M12 19V5M5 12l7-7 7 7" />
                            </svg>
                          </button>
                        </div>
                      </div>

                      {!detailsOpen && Array.isArray(topCard.match_reasons) && topCard.match_reasons.length > 0 && (
                        <p className="swipe-reasons-line">
                          {topCard.match_reasons.slice(0, 2).join(' · ')}
                        </p>
                      )}

                      {detailsOpen ? (
                        <div className="swipe-details-sheet">
                          <p>{topCard.bio || 'Still writing their introduction.'}</p>
                          <div className="swipe-details-actions">
                            <button type="button" onClick={() => setDetailMember(topCard)}>
                              Full profile &amp; {topPhotos.length} photos
                            </button>
                            <button type="button" onClick={() => setReportingPerson(topCard)}>
                              Report
                            </button>
                            <button type="button" onClick={() => setBlockingPerson(topCard)}>
                              Block
                            </button>
                          </div>
                        </div>
                      ) : feedTag === 'doubledate' && nextCard ? (
                        <>
                          <div className="double-date-quote">
                            “{topCard.display_name.split(' ')[0]} &amp; {nextCard.display_name.split(' ')[0]} are up for {hangoutTopic.toLowerCase()}, rooftop drinks, and good conversation in {topCard.city}.”
                          </div>
                          <div className="swipe-card-chips">
                            <span className="swipe-card-chip accent">{topCard.city}</span>
                            <span className="swipe-card-chip">{formatDistanceLabel(topCard.distance_km, settings.distanceUnit)}</span>
                            <span className="swipe-card-chip">Tap either name for details</span>
                          </div>
                        </>
                      ) : cardSlide % 3 === 0 ? (
                        <>
                          <div className="swipe-section-block">
                            <span className="swipe-section-kicker">
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                                <circle cx="11" cy="11" r="7" />
                                <path d="m21 21-4.3-4.3" />
                              </svg>
                              Looking for
                            </span>
                            <p className="swipe-section-value">
                              {topCard.profile_extras?.relationshipGoal ||
                                exploreTag?.title ||
                                (topCard.interested_in?.[0]
                                  ? `Interested in ${topCard.interested_in[0]}`
                                  : 'Mutual connection')}
                            </p>
                          </div>
                          {!isExploreSheet && (
                            <div className="swipe-card-chips">
                              <span className="swipe-card-chip accent">
                                {topCard.city}
                                {typeof topCard.distance_km === 'number' && Number.isFinite(topCard.distance_km)
                                  ? ` · ${formatDistanceLabel(topCard.distance_km, settings.distanceUnit)}`
                                  : ''}
                              </span>
                              {feedTag === 'astrology' && zodiacBadge ? (
                                <span className="swipe-card-chip">{zodiacBadge}</span>
                              ) : feedTag === 'music' && topCard.profile_extras?.topArtists ? (
                                <span className="swipe-card-chip">{topCard.profile_extras.topArtists}</span>
                              ) : (
                                (topCard.interests ?? []).slice(0, 2).map(interest => (
                                  <span key={interest} className="swipe-card-chip">{interest}</span>
                                ))
                              )}
                            </div>
                          )}
                          {topCard.approved_vouches && topCard.approved_vouches.length > 0 && (
                            <div
                              className="v4-card-vouch"
                              onClick={e => {
                                e.stopPropagation();
                                setImpressionPerson(topCard);
                                setImpressionContext(`Replying to ${topCard.approved_vouches![0].friend_name}'s vouch`);
                                setImpressionDraft('');
                              }}
                            >
                              <span>
                                “{topCard.approved_vouches[0].quote}” — {topCard.approved_vouches[0].friend_name}
                              </span>
                            </div>
                          )}
                        </>
                      ) : cardSlide % 3 === 1 ? (
                        <>
                          {topCard.profile_extras?.prompt3Answer || topCard.profile_extras?.photoPromptCaption || topCard.profile_extras?.currentlyInto ? (
                            <div className="v5-inline-prompt-card">
                              <span className="swipe-section-kicker">
                                {topCard.profile_extras?.prompt3Answer
                                  ? topCard.profile_extras.prompt3Title || 'Profile prompt'
                                  : topCard.profile_extras?.photoPromptCaption
                                    ? topCard.profile_extras.photoPromptTitle || 'Snapshot story'
                                    : 'Currently into'}
                              </span>
                              <p className="v5-inline-prompt-quote">
                                “{topCard.profile_extras?.prompt3Answer || topCard.profile_extras?.photoPromptCaption || topCard.profile_extras?.currentlyInto}”
                              </p>
                              <button
                                type="button"
                                className="swipe-inline-reply-btn"
                                onClick={e => {
                                  e.stopPropagation();
                                  setImpressionPerson(topCard);
                                  setImpressionContext(
                                    `Replying to Prompt: ${topCard.profile_extras?.prompt3Title || topCard.profile_extras?.photoPromptTitle || 'Currently into'}`
                                  );
                                  setImpressionDraft('');
                                }}
                              >
                                React to this ✈
                              </button>
                            </div>
                          ) : (
                            <div className="swipe-section-block">
                              <span className="swipe-section-kicker">Basics &amp; Lifestyle</span>
                            </div>
                          )}
                          <div className="swipe-card-chips">
                            {topCard.profile_extras?.jobTitle && <span className="swipe-card-chip accent">{topCard.profile_extras.jobTitle}</span>}
                            {topCard.profile_extras?.zodiac && <span className="swipe-card-chip">{topCard.profile_extras.zodiac}</span>}
                            {topCard.profile_extras?.height && <span className="swipe-card-chip">{topCard.profile_extras.height}</span>}
                            {!topCard.profile_extras?.jobTitle &&
                              (topCard.interests ?? []).slice(0, 2).map(interest => (
                                <span key={interest} className="swipe-card-chip">{interest}</span>
                              ))}
                          </div>
                        </>
                      ) : (
                        <div className="swipe-details-sheet" style={{ marginTop: 8 }}>
                          <p>{topCard.bio || 'Still writing their introduction.'}</p>
                          <div className="swipe-details-actions">
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                setImpressionPerson(topCard);
                                setImpressionContext('Replying to Bio');
                                setImpressionDraft('');
                              }}
                            >
                              Reply to bio ✈
                            </button>
                            <button type="button" onClick={() => setDetailMember(topCard)}>
                              Open full details ↗
                            </button>
                            <button type="button" onClick={() => setReportingPerson(topCard)}>
                              Report
                            </button>
                            <button type="button" onClick={() => setBlockingPerson(topCard)}>
                              Block
                            </button>
                          </div>
                        </div>
                      )}

                      {isSafeAudioUrl(topCard.profile_extras?.voiceAudioUrl) && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                          <button
                            type="button"
                            className="swipe-card-voice-btn"
                            onClick={e => {
                              e.stopPropagation();
                              toggleCardVoiceIntro(topCard.id, topCard.profile_extras!.voiceAudioUrl!);
                            }}
                          >
                            <span>{voicePlayingId === topCard.id ? '⏸ Pause voice intro' : '▶ Hear voice intro'}</span>
                            <small>{topCard.profile_extras?.voicePromptTitle || 'Voice intro'}</small>
                          </button>
                          <button
                            type="button"
                            className="swipe-inline-reply-btn"
                            onClick={e => {
                              e.stopPropagation();
                              setImpressionPerson(topCard);
                              setImpressionContext('Replying to Voice intro');
                              setImpressionDraft('');
                            }}
                          >
                            Reply to voice ✈
                          </button>
                        </div>
                      )}
                    </div>

                    {!isExploreSheet && (
                      <div className="swipe-action-dock" aria-label="Profile decisions">
                        <button
                          type="button"
                          className="dock-btn dock-btn-sm dock-btn-rewind"
                          onClick={() => void rewindLastPass()}
                          disabled={(goldUnlocked && !sessionPassHistory.length) || Boolean(busyId)}
                          aria-label={goldUnlocked ? 'Rewind last pass' : 'Rewind last pass (VELO Gold)'}
                          title={goldUnlocked ? 'Rewind last pass (Z)' : 'Rewind · VELO Gold'}
                        >
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                            <path d="M3 7v6h6" />
                            <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
                          </svg>
                          {!goldUnlocked && (
                            <span className="dock-gold-dot" aria-hidden="true">★</span>
                          )}
                        </button>

                        <button
                          type="button"
                          className="dock-btn dock-btn-lg dock-btn-pass"
                          onClick={() => triggerAnimatedSwipe(topCard, 'pass')}
                          disabled={busyId === topCard.id || Boolean(swipeExit)}
                          aria-label={`Pass on ${topCard.display_name}`}
                          title="Pass (Swipe left or ←)"
                          style={passStampOpacity > 0 ? { transform: `scale(${1 + passStampOpacity * 0.14})` } : undefined}
                        >
                          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8">
                            <path d="M18 6 6 18M6 6l12 12" />
                          </svg>
                        </button>

                        <button
                          type="button"
                          className="dock-btn dock-btn-sm dock-btn-super"
                          onClick={() => void like(topCard, undefined, 'Super Like')}
                          disabled={busyId === topCard.id || Boolean(swipeExit)}
                          aria-label={goldUnlocked ? `Super Like ${topCard.display_name}` : `Super Like ${topCard.display_name} (VELO Gold)`}
                          title={goldUnlocked ? 'Super Like' : 'Super Like · VELO Gold'}
                        >
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                            <path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                          </svg>
                          {!goldUnlocked && (
                            <span className="dock-gold-dot" aria-hidden="true">★</span>
                          )}
                        </button>

                        <button
                          type="button"
                          className="dock-btn dock-btn-lg dock-btn-like"
                          onClick={() => triggerAnimatedSwipe(topCard, 'like')}
                          disabled={busyId === topCard.id || Boolean(swipeExit)}
                          aria-label={`Like ${topCard.display_name}`}
                          title="Like (Swipe right or →)"
                          style={likeStampOpacity > 0 ? { transform: `scale(${1 + likeStampOpacity * 0.14})` } : undefined}
                        >
                          <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                          </svg>
                        </button>

                        <button
                          type="button"
                          className="dock-btn dock-btn-sm dock-btn-impression"
                          onClick={() => {
                            setImpressionPerson(topCard);
                            setImpressionDraft('');
                          }}
                          disabled={busyId === topCard.id}
                          aria-label={`Send First Impression to ${topCard.display_name}`}
                          title="First Impression"
                        >
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M2.01 21 23 12 2.01 3 2 10l15 2-15 2z" />
                          </svg>
                        </button>
                      </div>
                    )}
                  </div>
                </article>

                {isExploreSheet && (
                  <div className="swipe-action-dock light-dock exp-floating-dock" aria-label="Profile decisions">
                    <button
                      type="button"
                      className="dock-btn dock-btn-sm exp-dock-rewind"
                      onClick={() => void rewindLastPass()}
                      disabled={(goldUnlocked && !sessionPassHistory.length) || Boolean(busyId)}
                      aria-label={goldUnlocked ? 'Rewind last pass' : 'Rewind last pass (VELO Gold)'}
                      title={goldUnlocked ? 'Rewind last pass (Z)' : 'Rewind · VELO Gold'}
                    >
                      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3 7v6h6" />
                        <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
                      </svg>
                      {!goldUnlocked && (
                        <span className="dock-gold-dot" aria-hidden="true">★</span>
                      )}
                    </button>

                    <button
                      type="button"
                      className="dock-btn dock-btn-lg exp-dock-pass"
                      onClick={() => triggerAnimatedSwipe(topCard, 'pass')}
                      disabled={busyId === topCard.id || Boolean(swipeExit)}
                      aria-label={`Pass on ${topCard.display_name}`}
                      title="Pass (Swipe left or ←)"
                      style={passStampOpacity > 0 ? { transform: `scale(${1 + passStampOpacity * 0.14})` } : undefined}
                    >
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round">
                        <path d="M18 6 6 18M6 6l12 12" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      className="dock-btn dock-btn-sm exp-dock-super"
                      onClick={() => void like(topCard, undefined, 'Super Like')}
                      disabled={busyId === topCard.id || Boolean(swipeExit)}
                      aria-label={goldUnlocked ? `Super Like ${topCard.display_name}` : `Super Like ${topCard.display_name} (VELO Gold)`}
                      title={goldUnlocked ? 'Super Like' : 'Super Like · VELO Gold'}
                    >
                      <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor">
                        <path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                      </svg>
                      {!goldUnlocked && (
                        <span className="dock-gold-dot" aria-hidden="true">★</span>
                      )}
                    </button>

                    <button
                      type="button"
                      className="dock-btn dock-btn-lg exp-dock-like"
                      onClick={() => triggerAnimatedSwipe(topCard, 'like')}
                      disabled={busyId === topCard.id || Boolean(swipeExit)}
                      aria-label={`Like ${topCard.display_name}`}
                      title="Like (Swipe right or →)"
                      style={likeStampOpacity > 0 ? { transform: `scale(${1 + likeStampOpacity * 0.14})` } : undefined}
                    >
                      <svg width="29" height="29" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      className="dock-btn dock-btn-sm exp-dock-impression"
                      onClick={() => {
                        setImpressionPerson(topCard);
                        setImpressionDraft('');
                      }}
                      disabled={busyId === topCard.id}
                      aria-label={`Send First Impression to ${topCard.display_name}`}
                      title="First Impression"
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M21.4 3.4a1 1 0 0 0-1.05-.24l-17 6.3a1 1 0 0 0-.06 1.85l6.86 2.86 2.86 6.86a1 1 0 0 0 .92.62h.04a1 1 0 0 0 .91-.69l6.3-17a1 1 0 0 0-.24-1.06l.46.5Z" />
                      </svg>
                    </button>
                  </div>
                )}
              </div>
              <p className="swipe-kbd-hint" aria-hidden="true">
                ← Pass · → Like · ↑ Super Like · Space Photo · Z Rewind
              </p>
            </div>
          </div>
          </>
        ) : (
          <>
            <ExplorePeopleGrid
              items={visibleMembers.map((person): ExplorePersonCardItem => {
                const photos = getMemberPhotos(person);
                const goal = person.profile_extras?.relationshipGoal || person.profile_extras?.jobTitle || '';
                const reason = person.match_reasons?.[0];
                const teaser = reason || goal || person.bio || 'Open to meaningful introductions.';
                const distLabel =
                  typeof person.distance_km === 'number' && !Number.isNaN(person.distance_km)
                    ? formatDistanceLabel(person.distance_km, settings.distanceUnit).replace(' away', '')
                    : null;
                return {
                  id: person.id,
                  name: person.display_name,
                  age: person.age,
                  city: person.city || 'Nearby',
                  photoUrl: photos[0] ?? null,
                  photoCount: photos.length,
                  activeLabel: formatRelativeActive(person.last_active_at),
                  isActiveNow: isActiveNow(person.last_active_at),
                  distanceLabel: distLabel,
                  distanceKm: person.distance_km,
                  teaser,
                  verified: Boolean(
                    person.is_verified ||
                      (person.profile_extras?.isVerified &&
                        person.profile_extras?.verificationEngine === 'mediapipe_face_landmarker')
                  ),
                  boosted: Boolean(person.boosted),
                  replyBadge: person.reply_badge ?? person.reliability_badge ?? null,
                  freeTonightLabel:
                    person.free_tonight_until && new Date(person.free_tonight_until).getTime() > nowTs
                      ? person.free_tonight_vibe || formatIrlWindowLabel(person.free_tonight_window)
                      : null,
                };
              })}
              categoryTitle={exploreTag?.title}
              loading={categoryLoading}
              busyId={busyId}
              brokenImages={brokenImages}
              onImageError={id => setBrokenImages(current => ({ ...current, [id]: true }))}
              onOpenProfile={id => {
                const found = visibleMembers.find(m => m.id === id);
                if (found) setDetailMember(found);
              }}
              onPass={id => void pass(id)}
              onLike={id => {
                const found = visibleMembers.find(m => m.id === id);
                if (found) void like(found);
              }}
              onPriorityLike={id => {
                const found = visibleMembers.find(m => m.id === id);
                if (found) void like(found, undefined, 'Super Like');
              }}
              onBrowseCategories={
                exploreTag
                  ? () => {
                      setExploreTag(null);
                      setViewMode('explore');
                      void fetchFeedPage({ offset: 0, append: false, tag: feedTag, exploreDbId: '' });
                    }
                  : undefined
              }
            />
            {members.length < totalAvailable && (
              <div className="grid-load-more-wrap">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={loadingMore}
                  onClick={() =>
                    void fetchFeedPage({
                      offset: members.length,
                      append: true,
                      tag: feedTag,
                      exploreDbId: exploreTag?.dbId ?? '',
                    })
                  }
                >
                  {loadingMore ? (
                    <VeloInlineSpinner size={14} label="Loading more profiles…" />
                  ) : (
                    `Load more profiles (${members.length} of ${totalAvailable})`
                  )}
                </button>
              </div>
            )}
          </>
        )}

        {detailMember && (
          <MemberProfileModal
            member={detailMember}
            distanceUnit={settings.distanceUnit}
            busy={busyId === detailMember.id}
            onClose={() => setDetailMember(null)}
            onLike={() => void like(detailMember)}
            onPriorityLike={() => void like(detailMember, undefined, 'Super Like')}
            onPass={() => void pass(detailMember.id)}
            onFirstImpression={() => {
              const target = detailMember;
              setDetailMember(null);
              setImpressionPerson(target);
              setImpressionContext('');
              setImpressionDraft('');
            }}
            onCommentTarget={contextLabel => {
              const target = detailMember;
              setDetailMember(null);
              setImpressionPerson(target);
              setImpressionContext(contextLabel);
              setImpressionDraft('');
            }}
            onReport={() => {
              const target = detailMember;
              setDetailMember(null);
              setReportingPerson(target);
            }}
            onBlock={() => {
              const target = detailMember;
              setDetailMember(null);
              setBlockingPerson(target);
            }}
          />
        )}

        {impressionPerson && (
          <div className="impression-backdrop" role="dialog" aria-modal="true" aria-label="First Impression">
            <div className="impression-inner">
              <div className="impression-top">
                <div>
                  <span className="impression-count-pill tabular-nums">
                    ✈ {impressionsLeft} First Impressions left · 1/3
                  </span>
                  <p className="impression-title" style={{ marginTop: 8 }}>
                    {impressionContext
                      ? `${impressionContext} on ${impressionPerson.display_name}’s profile`
                      : `Up to 5x your chances to match! Send ${impressionPerson.display_name} an opener.`}
                  </p>
                </div>
                <button
                  type="button"
                  className="report-close"
                  style={{ position: 'static', background: 'rgba(255,255,255,0.12)', color: '#fff', border: 0 }}
                  onClick={() => {
                    setImpressionPerson(null);
                    setImpressionContext('');
                    setImpressionQuotaHit(false);
                  }}
                  aria-label="Close First Impressions"
                >
                  ×
                </button>
              </div>

              {(impressionsLeft <= 0 || impressionQuotaHit) && (
                <div className="impression-unlock-banner" role="region" aria-label="Unlock First Impressions">
                  <div>
                    <strong>Out of free openers</strong>
                    <span>Unlock 1 Priority First Impression · KES 49 (or 5 for KES 199)</span>
                  </div>
                  <button
                    type="button"
                    className="impression-unlock-btn"
                    onClick={() => setImpressionPackOpen(true)}
                  >
                    Unlock KES 49
                  </button>
                </div>
              )}

              <div className="impression-photo">
                {impressionPerson.avatar_url && !brokenImages[impressionPerson.id] ? (
                  <Image unoptimized={!isOptimizableImageUrl(impressionPerson.avatar_url)} width={1200} height={1200}
                    src={impressionPerson.avatar_url}
                    alt={`${impressionPerson.display_name} portrait`}
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="swipe-card-monogram">
                    {impressionPerson.display_name.slice(0, 1).toUpperCase()}
                  </span>
                )}
              </div>

              <div className="v5-opener-chips is-dark" role="group" aria-label="Suggested openers">
                {buildContextualOpeners({
                  firstName: impressionPerson.display_name.split(' ')[0],
                  context: impressionContext,
                  sharedInterest: impressionPerson.interests?.[0],
                  city: impressionPerson.city,
                  promptAnswer: impressionPerson.profile_extras?.prompt3Answer,
                }).map(suggestion => (
                  <button
                    key={suggestion}
                    type="button"
                    className="v5-opener-chip"
                    onClick={() => setImpressionDraft(suggestion)}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>

              <form
                className="impression-composer"
                onSubmit={event => {
                  event.preventDefault();
                  const target = impressionPerson;
                  const note = impressionDraft.trim();
                  if (!note) {
                    setError('Write a short message before sending a First Impression.');
                    return;
                  }
                  if (impressionsLeft <= 0) {
                    setImpressionQuotaHit(true);
                    setImpressionPackOpen(true);
                    return;
                  }
                  const ctx = impressionContext.trim();
                  void (async () => {
                    try {
                      const { data, error: sendError } = await createClient().rpc('send_first_impression', {
                        p_recipient_id: target.id,
                        p_body: note.slice(0, 500),
                        p_target_context: ctx ? ctx.slice(0, 120) : null,
                      });
                      if (sendError) throw sendError;
                      if (ctx) {
                        void Promise.resolve(
                          createClient().rpc('log_funnel_event', {
                            p_event_type: 'prompt_reaction_sent',
                            p_target_id: target.id,
                            p_meta: { context: ctx.slice(0, 60) },
                          })
                        ).catch(() => undefined);
                      }
                      setImpressionsLeft(Number((data as { remaining?: number } | null)?.remaining ?? 0));
                      setImpressionQuotaHit(false);
                      setImpressionPerson(null);
                      setImpressionDraft('');
                      setImpressionContext('');
                      await like(target, undefined, 'First Impression', ctx ? ctx.slice(0, 120) : undefined);
                    } catch (error) {
                      const msg =
                        error instanceof Error && error.message
                          ? error.message
                          : error && typeof error === 'object' && typeof (error as { message?: unknown }).message === 'string'
                            ? String((error as { message: string }).message)
                            : 'Could not send your First Impression.';
                      if (/free first impressions|limit|out of|used all|unlock|credit/i.test(msg)) {
                        setImpressionQuotaHit(true);
                        setImpressionsLeft(0);
                        setImpressionPackOpen(true);
                      } else {
                        setError(msg || 'Could not send your First Impression.');
                      }
                    }
                  })();
                }}
              >
                <input
                  value={impressionDraft}
                  onChange={event => setImpressionDraft(event.target.value)}
                  placeholder={`Send a message to ${impressionPerson.display_name}...`}
                  maxLength={500}
                />
                <button type="submit" className="impression-send-btn" aria-label="Send First Impression">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M2.01 21 23 12 2.01 3 2 10l15 2-15 2z" />
                  </svg>
                </button>
              </form>
            </div>
          </div>
        )}

        {prefsOpen && (
          <PreferencesSheet
            prefs={prefs}
            currentCity={myProfile?.city ?? ''}
            distanceUnit={settings.distanceUnit}
            saving={prefsSaving}
            saveError={prefsSaveError}
            hydrated={prefsHydrated}
            hasLocation={Boolean(myProfile?.has_location)}
            passportUnlocked={passportUnlocked}
            onRetryLoad={retryLoadPrefs}
            onUpdateLocation={refreshMyLocation}
            onChange={next => {
              void updatePrefs(
                {
                  ...next,
                  cityFilter: tierHydratedRef.current && !passportUnlocked ? '' : next.cityFilter,
                },
                false
              );
            }}
            onReset={async () => {
              const saved = await updatePrefs(DEFAULT_PREFS, true);
              if (!saved) return;
              setExploreTag(null);
              setZodiacFilter('All Signs');
              setFeedTag('foryou');
              setViewMode('deck');
              setPrefsOpen(false);
            }}
            onClose={async () => {
              try {
                await flushPendingPrefs({ refreshFeed: false, finalPrefs: latestPrefsRef.current });
                setPrefsSaveError('');
                setPrefsOpen(false);
              } catch (saveError) {
                const msg =
                  saveError instanceof Error
                    ? saveError.message
                    : 'Could not confirm your preferences were saved. Please try again.';
                setPrefsSaveError(msg);
                setError(msg);
              }
            }}
          />
        )}

        {friendsOpen && (
          <FriendsSheet
            friends={friends}
            onRemoveFriend={id => {
              const next = friends.filter(item => item.id !== id);
              setFriends(next);
              if (memberIdRef.current) {
                void saveMemberSettings(createClient(), memberIdRef.current, { double_date_friends: next })
                  .catch(err => setError(err instanceof Error ? err.message : 'Could not save Double Date friends.'));
              }
            }}
            onCrewUpdated={() => {
              void createClient()
                .rpc('get_my_double_date_crew')
                .then(({ data, error: crewErr }) => {
                  if (!crewErr) setDoubleDateCrew((data ?? null) as DoubleDateCrewData | null);
                });
            }}
            onClose={() => {
              setFriendsOpen(false);
              void createClient()
                .rpc('get_my_double_date_crew')
                .then(({ data, error: crewErr }) => {
                  if (!crewErr) setDoubleDateCrew((data ?? null) as DoubleDateCrewData | null);
                });
            }}
          />
        )}

        {hangoutsOpen && (
          <GroupHangoutsSheet
            activeTopic={hangoutTopic}
            events={hangoutEvents}
            joinedEventIds={joinedHangoutIds}
            loadingEvents={loadingHangoutEvents}
            onCreateEvent={async event => {
              const userId = memberIdRef.current;
              if (!userId) throw new Error('Please sign in again.');
              const supabase = createClient();
              const { data, error: createError } = await supabase.from('hangout_events')
                .insert({ ...event, host_user_id: userId })
                .select('id, title, topic, city, starts_at, details')
                .single();
              if (createError) throw createError;
              const { error: joinError } = await supabase.from('hangout_event_members')
                .insert({ event_id: data.id, user_id: userId });
              if (joinError && joinError.code !== '23505') throw joinError;
              await loadHangouts();
            }}
            onJoinEvent={async eventId => {
              const userId = memberIdRef.current;
              if (!userId) throw new Error('Please sign in again.');
              const { error: joinError } = await createClient().from('hangout_event_members')
                .insert({ event_id: eventId, user_id: userId });
              if (joinError && joinError.code !== '23505') throw joinError;
              await loadHangouts();
            }}
            onLeaveEvent={async eventId => {
              const userId = memberIdRef.current;
              if (!userId) throw new Error('Please sign in again.');
              const { error: leaveError } = await createClient().from('hangout_event_members')
                .delete()
                .eq('event_id', eventId)
                .eq('user_id', userId);
              if (leaveError) throw leaveError;
              await loadHangouts();
            }}
            onSelectTopic={setHangoutTopic}
            onTryMode={() => {
              setFeedTag('hangouts');
              setViewMode('deck');
              setHangoutsOpen(false);
            }}
            onClose={() => setHangoutsOpen(false)}
          />
        )}

        {photoPromptOpen && (
          <PhotoPromptSheet
            selectedTitle={profileExtras.photoPromptTitle}
            caption={profileExtras.photoPromptCaption}
            onSave={(title, caption) => {
              const next = { ...profileExtras, photoPromptTitle: title, photoPromptCaption: caption };
              const userId = memberIdRef.current;
              if (!userId) {
                setError('Please sign in again before editing your profile.');
                return;
              }
              void saveMemberSettings(createClient(), userId, { profile_extras: cleanProfileExtras(next) })
                .then(() => {
                  setProfileExtras(next);
                  setPhotoPromptOpen(false);
                })
                .catch(error => setError(error instanceof Error ? error.message : 'Could not save profile prompt.'));
            }}
            onClose={() => setPhotoPromptOpen(false)}
          />
        )}

        {superLikesOpen && (
          <SuperLikesSheet
            onOpenGold={() => {
              setSuperLikesOpen(false);
              setTierDuration(7);
              setTierPrompt(undefined);
              setTierOpen(true);
            }}
            onClose={() => setSuperLikesOpen(false)}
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
            avatarUrl={myProfile?.avatar_url ?? undefined}
            onOpenGold={() => {
              setBoostOpen(false);
              setTierDuration(30);
              setTierPrompt('1 Month VELO Gold includes 1 free Boost every month.');
              setTierOpen(true);
            }}
            onClose={() => setBoostOpen(false)}
          />
        )}

        {tierOpen && (
          <TierPerksSheet
            initialTier="gold"
            initialDuration={tierDuration}
            promptReason={tierPrompt}
            onClose={() => {
              setTierOpen(false);
              setTierPrompt(undefined);
            }}
          />
        )}

        {impressionPackOpen && (
          <FirstImpressionPackSheet
            recipientName={impressionPerson?.display_name}
            onPurchased={newRemaining => {
              setImpressionsLeft(Math.max(1, newRemaining));
              setImpressionQuotaHit(false);
              setError('');
              setImpressionPackOpen(false);
            }}
            onOpenPlatinum={() => {
              setImpressionPackOpen(false);
              setTierDuration(7);
              setTierPrompt('VELO Platinum unlocks priority First Impressions & unlimited Likes.');
              setTierOpen(true);
            }}
            onClose={() => setImpressionPackOpen(false)}
          />
        )}

        {reportingPerson && (
          <ReportDialog
            personName={reportingPerson.display_name}
            onClose={() => setReportingPerson(null)}
            onSubmit={submitReport}
          />
        )}

        {blockingPerson && (
          <div
            className="report-backdrop"
            role="presentation"
            onMouseDown={event => {
              if (event.target === event.currentTarget && !busyId) setBlockingPerson(null);
            }}
          >
            <section
              className="report-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="block-title"
            >
              <button
                className="report-close"
                type="button"
                onClick={() => setBlockingPerson(null)}
                disabled={Boolean(busyId)}
                aria-label="Close block confirmation"
              >
                ×
              </button>
              <span className="eyebrow-line">Trust &amp; Safety</span>
              <h2 id="block-title">Block {blockingPerson.display_name}?</h2>
              <p className="report-lead">
                They will be removed from your discovery feed and will not be able to match or
                message with you.
              </p>
              <div className="report-dialog-foot">
                <span />
                <div className="report-dialog-buttons">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setBlockingPerson(null)}
                    disabled={Boolean(busyId)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => void confirmBlock(blockingPerson)}
                    disabled={Boolean(busyId)}
                  >
                    {busyId ? 'Blocking…' : 'Block member'}
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {speedDateOpen && (
          <div
            className="report-backdrop is-sheet"
            role="presentation"
            onMouseDown={event => {
              if (event.target === event.currentTarget && speedDateStage === 'idle') {
                void closeSpeedDateModal();
              }
            }}
          >
            <section
              className="report-dialog is-sheet v4-speeddate-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="speed-date-title"
            >
              <audio ref={speedDateAudioRef} autoPlay playsInline style={{ display: 'none' }} />
              <span className="settings-modal-handle" aria-hidden="true" />
              <div className="settings-modal-head">
                <div>
                  <span className="v4-free-safety-tag">{isSpeedDatePeakHour().label}</span>
                  <h2 id="speed-date-title">3-Minute Audio Speed Date</h2>
                </div>
                <button
                  type="button"
                  className="report-close"
                  onClick={() => void closeSpeedDateModal()}
                  aria-label="Close Speed Date lounge"
                >
                  ×
                </button>
              </div>

              {speedDateError && (
                <p className="banner-error" role="alert" style={{ marginBottom: 10 }}>
                  {speedDateError}
                </p>
              )}

              {speedDateStage === 'idle' && (() => {
                const drop = getNextSpeedDateDrop(new Date(nowTs));
                return (
                <div className="v4-speeddate-body">
                  <div className={`v5-drop-schedule-card${drop.isLive ? ' is-live' : ''}`}>
                    <div>
                      <strong>{drop.label}</strong>
                      <small>{drop.countdown} · Featured: {drop.nextDropLabel}</small>
                    </div>
                    <button
                      type="button"
                      className={`v5-remind-btn${settings.speedDateReminder ? ' active' : ''}`}
                      onClick={() => {
                        const nextVal = !settings.speedDateReminder;
                        const nextSettings = { ...settings, speedDateReminder: nextVal };
                        setSettings(nextSettings);
                        if (memberIdRef.current) {
                          void patchMemberSettings(createClient(), memberIdRef.current, {
                            settings: nextSettings,
                          }).catch(() => undefined);
                        }
                        void Promise.resolve(
                          createClient().rpc('log_funnel_event', {
                            p_event_type: 'speed_date_reminder_toggled',
                            p_meta: { enabled: nextVal },
                          })
                        ).catch(() => undefined);
                      }}
                    >
                      {settings.speedDateReminder ? '✓ Reminded' : 'Remind me'}
                    </button>
                  </div>
                  <p className="report-lead">
                    Skip 3 days of awkward small talk. Get paired live with a compatible member for a crisp 3-minute audio call — photos stay blurred until you both choose to match.
                  </p>
                  <div className="v4-speeddate-topics" role="group" aria-label="Conversation topic">
                    {SPEED_DATE_TOPICS.map(topic => (
                      <button
                        key={topic}
                        type="button"
                        className={`dm-spot-chip${speedDateTopic === topic ? ' active' : ''}`}
                        onClick={() => setSpeedDateTopic(topic)}
                      >
                        {topic}
                      </button>
                    ))}
                  </div>
                  <div className="report-dialog-buttons is-full">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void closeSpeedDateModal()}
                    >
                      Not now
                    </button>
                    <button
                      type="button"
                      className="btn-dark-pill"
                      disabled={speedDateBusy}
                      onClick={() => {
                        void Promise.resolve(
                          createClient().rpc('log_funnel_event', {
                            p_event_type: 'speed_date_joined',
                            p_meta: { topic: speedDateTopic, live: drop.isLive },
                          })
                        ).catch(() => undefined);
                        void enterSpeedDateQueue();
                      }}
                    >
                      {speedDateBusy ? 'Joining lounge…' : drop.isLive ? 'Join Live Drop' : 'Enter 3-Min Lounge'}
                    </button>
                  </div>
                </div>
                );
              })()}

              {speedDateStage === 'waiting' && (
                <div className="v4-speeddate-waiting">
                  <VeloInlineSpinner size={24} label="Matching you with someone compatible…" />
                  <p>
                    Topic: <strong>{speedDateTopic}</strong> · {speedDateWaitingCount} waiting now
                  </p>
                  <p className="v4-speeddate-sub">
                    Honoring your Verified-Only &amp; discovery preferences automatically.
                  </p>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void closeSpeedDateModal()}
                  >
                    Leave queue
                  </button>
                </div>
              )}

              {(speedDateStage === 'connecting' || speedDateStage === 'live') && speedDatePartner && (
                <div className="v4-speeddate-live">
                  <div className="v4-speeddate-timer-pill tabular-nums">
                    {formatTimerSecs(speedDateSecondsLeft)}
                  </div>
                  <div className="v4-speeddate-partner">
                    <span className="v4-speeddate-avatar">
                      {speedDatePartner.avatar_url ? (
                        <Image
                          unoptimized={!isOptimizableImageUrl(speedDatePartner.avatar_url)}
                          width={140}
                          height={140}
                          src={speedDatePartner.avatar_url}
                          alt={speedDatePartner.display_name}
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span>{speedDatePartner.display_name.slice(0, 1).toUpperCase()}</span>
                      )}
                    </span>
                    <strong>
                      {speedDatePartner.display_name}, {speedDatePartner.age}
                    </strong>
                    <span>
                      {speedDatePartner.city}
                      {speedDatePartner.is_verified ? ' · Verified' : ''}
                    </span>
                    <small>
                      {speedDateStage === 'connecting'
                        ? 'Connecting encrypted voice…'
                        : `Live · ${speedDateTopic}`}
                    </small>
                  </div>
                  <div className="v4-speeddate-controls">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        const nextMuted = !speedDateMuted;
                        setSpeedDateMuted(nextMuted);
                        speedDateLocalStreamRef.current?.getAudioTracks().forEach(t => {
                          t.enabled = !nextMuted;
                        });
                      }}
                    >
                      {speedDateMuted ? 'Unmute Mic' : 'Mute Mic'}
                    </button>
                    <button
                      type="button"
                      className="btn-dark-pill"
                      onClick={() => endSpeedDateCall(true)}
                    >
                      Finish &amp; Decide
                    </button>
                  </div>
                </div>
              )}

              {speedDateStage === 'ended' && (
                <div className="v4-speeddate-ended">
                  <strong>
                    {speedDatePartner
                      ? `How was the spark with ${speedDatePartner.display_name.split(' ')[0]}?`
                      : '3-Minute Speed Date finished'}
                  </strong>
                  <p>
                    Keep the match to open your private chat &amp; plan a real date, or pass cleanly.
                  </p>
                  <div className="report-dialog-buttons is-full">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void handleSpeedDateDecision(false)}
                    >
                      Pass &amp; Next
                    </button>
                    <button
                      type="button"
                      className="btn-dark-pill"
                      onClick={() => void handleSpeedDateDecision(true)}
                    >
                      Keep Match &amp; Chat
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {!loading && myProfile && !myProfile.is_complete && !onboardingDismissed && memberIdRef.current && (
          <OnboardingWizard
            userId={memberIdRef.current}
            initialCity={myProfile.city}
            initialInterestedIn={myProfile.interested_in}
            onDismiss={() => setOnboardingDismissed(true)}
            onCompleted={updated => {
              setMyProfile(curr => ({
                ...(curr ?? { gender: null, interested_in: [], is_complete: true }),
                ...updated,
                is_complete: true,
              }));
              if (Array.isArray(updated.interested_in) && updated.interested_in.length > 0 && memberIdRef.current) {
                const syncedAudience = interestedInToAudience(updated.interested_in);
                const syncedInterestedIn = audienceToInterestedIn(syncedAudience);
                lastSavedAudienceRef.current = syncedAudience;
                lastSavedProfileInterestedInRef.current = syncedInterestedIn;
                const nextPrefs = { ...latestPrefsRef.current, lookingForAudience: syncedAudience };
                latestPrefsRef.current = nextPrefs;
                setPrefs(nextPrefs);
                void patchMemberSettings(createClient(), memberIdRef.current, {
                  preferences: { lookingForAudience: syncedAudience },
                }).catch(() => undefined);
              }
              setOnboardingDismissed(true);
              void fetchFeedPage({ offset: 0, append: false, tag: feedTag, exploreDbId: exploreTag?.dbId ?? '' });
            }}
          />
        )}
      </main>
    </div>
  );
}

export default function DiscoverPage() {
  return (
    <Suspense
      fallback={
        <div className="member-shell is-dark">
          <MemberNav variant="dark" />
          <main className="swipe-main swipe-main-loading">
            <SwipeDeckSkeleton dark />
          </main>
        </div>
      }
    >
      <DiscoverContent />
    </Suspense>
  );
}
