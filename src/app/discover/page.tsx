'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import ReportDialog from '@/components/ReportDialog';
import PreferencesSheet from '@/components/PreferencesSheet';
import MemberProfileModal, {
  formatRelativeActive,
  isActiveNow,
  type MemberProfileModalData,
} from '@/components/MemberProfileModal';
import { cleanProfileExtras, loadMemberSettings, saveMemberSettings } from '@/lib/member-settings';
import { BoostSheet, FriendsSheet, GroupHangoutsSheet, PhotoPromptSheet } from '@/components/SwipeExtrasModals';
import {
  DEFAULT_PREFS,
  DEFAULT_PROFILE_EXTRAS,
  DEFAULT_SETTINGS,
  FRIENDS_STORAGE_KEY,
  PREFS_STORAGE_KEY,
  PROFILE_EXTRAS_KEY,
  SETTINGS_STORAGE_KEY,
  readLocalArray,
  readLocalState,
  writeLocalState,
  type VeloFriend,
  type VeloPrefsState,
  type VeloProfileExtras,
  type VeloSettingsState,
} from '@/lib/velo-local';

type Member = MemberProfileModalData & {
  age: number;
  gender: string | null;
  interested_in: string[];
  city: string;
  bio: string;
  boosted?: boolean;
};

type HangoutEvent = {
  id: string;
  title: string;
  topic: string;
  city: string;
  starts_at: string;
  details: string;
};

type MyProfile = {
  gender: string | null;
  interested_in: string[];
  is_complete: boolean;
  city?: string | null;
};

type ExploreCounts = {
  all: number;
  coffee: number;
  datenight: number;
  longterm: number;
  commitment: number;
  spontaneous: number;
  top_city: string | null;
  top_city_count: number;
};

type ExploreCategory = {
  id: string;
  dbId: string;
  title: string;
  count: number;
  art: 'coffee' | 'datenight' | 'longterm' | 'commitment' | 'spontaneous' | 'city';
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
  const all = [person.avatar_url, ...(person.extra_photos ?? [])].filter(
    (url): url is string => Boolean(url && typeof url === 'string')
  );
  return Array.from(new Set(all));
}

function formatDistanceLabel(distanceKm: number | null | undefined, unit: 'km' | 'mi') {
  if (typeof distanceKm !== 'number' || Number.isNaN(distanceKm)) return 'Nearby';
  if (unit === 'km') return `${Math.max(1, Math.round(distanceKm))} km away`;
  return `${Math.max(1, Math.round(distanceKm * 0.621371))} miles away`;
}

function VerifiedBadge() {
  return (
    <span className="swipe-verified" title="Complete member profile">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2l2.4 2.1 3.1-.4.9 3 2.7 1.6-.6 3.1 1.6 2.7-2.1 2.4.4 3.1-3 .9-1.6 2.7-3.1-.6-2.7 1.6-2.4-2.1-3.1.4-.9-3-2.7-1.6.6-3.1L2 12l2.1-2.4-.4-3.1 3-.9 1.6-2.7 3.1.6L12 2zm-1.1 13.4l5.2-5.2-1.4-1.4-3.8 3.8-1.8-1.8-1.4 1.4 3.2 3.2z" />
      </svg>
    </span>
  );
}

function ExploreIllustration({ art }: { art: ExploreCategory['art'] }) {
  if (art === 'coffee') {
    return (
      <svg width="78" height="78" viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <defs>
          <radialGradient id="cup-saucer" cx="45%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#ff7aa2" />
            <stop offset="100%" stopColor="#e11d48" />
          </radialGradient>
          <linearGradient id="cup-body" x1="20" y1="26" x2="54" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ff477e" />
            <stop offset="55%" stopColor="#e11d48" />
            <stop offset="100%" stopColor="#9f1239" />
          </linearGradient>
        </defs>
        <ellipse cx="38" cy="59" rx="26" ry="8" fill="url(#cup-saucer)" />
        <ellipse cx="38" cy="58" rx="18" ry="4.5" fill="#be123c" opacity="0.45" />
        <path d="M53 34h7c4.5 0 8 3.2 8 7.2S64.5 48.5 60 48.5h-7" stroke="#e11d48" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M18 28h38v16c0 9.5-8.2 16-19 16s-19-6.5-19-16V28Z" fill="url(#cup-body)" />
        <ellipse cx="37" cy="28" rx="19" ry="5.5" fill="#fda4af" />
        <ellipse cx="37" cy="28.5" rx="14" ry="3.5" fill="#7f1d1d" />
        <path d="M23 35c1 8 4 14 10 18" stroke="#ffffff" strokeOpacity="0.32" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }
  if (art === 'datenight') {
    return (
      <svg width="78" height="78" viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="glass-bowl" x1="20" y1="16" x2="60" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fb7185" />
            <stop offset="50%" stopColor="#f43f5e" />
            <stop offset="100%" stopColor="#be123c" />
          </linearGradient>
        </defs>
        <ellipse cx="40" cy="65" rx="15" ry="4.5" fill="#f43f5e" />
        <rect x="37.5" y="42" width="5" height="22" rx="2.5" fill="#fb7185" />
        <path d="M19 18h42l-3.5 14c-2 7.8-8.8 13-17.5 13s-15.5-5.2-17.5-13L19 18Z" fill="url(#glass-bowl)" />
        <ellipse cx="40" cy="18" rx="21" ry="5.5" fill="#fda4af" />
        <ellipse cx="40" cy="18.5" rx="17" ry="3.5" fill="#fb923c" opacity="0.7" />
        <path d="M25 23c1.5 7 4.5 12 9 15" stroke="#ffffff" strokeOpacity="0.4" strokeWidth="2.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (art === 'longterm') {
    return (
      <svg width="78" height="78" viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <path d="M40 40v30" stroke="#16a34a" strokeWidth="5" strokeLinecap="round" />
        <path d="M40 56c-8-1-14-6-15-13 7 1 12 5 15 13Z" fill="#22c55e" />
        <path d="M40 60c7-1 12-5 13-11-6 1-10 4-13 11Z" fill="#15803d" />
        <path d="M40 12c8 5 13 11 13 19 0 8-5.5 14-13 14s-13-6-13-14c0-8 5-14 13-19Z" fill="#e11d48" />
        <path d="M40 12c-5 5-8 11-8 19 0 6 3 11 8 14 5-3 8-8 8-14 0-8-3-14-8-19Z" fill="#f43f5e" />
        <path d="M32 21c3 4 5 9 5 16" stroke="#fda4af" strokeOpacity="0.7" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
    );
  }
  if (art === 'commitment') {
    return (
      <svg width="78" height="78" viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="40" cy="48" r="19" stroke="#f43f5e" strokeWidth="6.5" />
        <circle cx="40" cy="48" r="19" stroke="#fda4af" strokeWidth="2" strokeDasharray="16 90" strokeLinecap="round" />
        <polygon points="28,15 52,15 58,24 40,33 22,24" fill="#f472b6" stroke="#db2777" strokeWidth="2" />
        <polygon points="33,15 47,15 40,33" fill="#fbcfe8" opacity="0.75" />
      </svg>
    );
  }
  if (art === 'spontaneous') {
    return (
      <svg width="78" height="78" viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <g transform="rotate(-10 40 40)">
          <rect x="17" y="17" width="46" height="46" rx="12" fill="#ef4444" />
          <rect x="17" y="17" width="46" height="46" rx="12" stroke="#fca5a5" strokeOpacity="0.45" strokeWidth="2" />
          <circle cx="29" cy="29" r="3.5" fill="#ffffff" />
          <circle cx="51" cy="29" r="3.5" fill="#ffffff" />
          <circle cx="40" cy="40" r="3.8" fill="#ffffff" />
          <circle cx="29" cy="51" r="3.5" fill="#ffffff" />
          <circle cx="51" cy="51" r="3.5" fill="#ffffff" />
        </g>
      </svg>
    );
  }
  return (
    <svg width="78" height="78" viewBox="0 0 80 80" fill="none" aria-hidden="true">
      <path d="M40 12c-12 0-22 9.8-22 22 0 16.5 22 33 22 33s22-16.5 22-33c0-12.2-10-22-22-22Z" fill="#2563eb" />
      <circle cx="40" cy="34" r="8" fill="#ffffff" />
      <path d="M27 24c3-5 8-8 13-8" stroke="#93c5fd" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

function DiscoverContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlTab = searchParams.get('tab');

  const [members, setMembers] = useState<Member[]>([]);
  const [totalAvailable, setTotalAvailable] = useState(0);
  const [exploreCounts, setExploreCounts] = useState<ExploreCounts | null>(null);
  const [myProfile, setMyProfile] = useState<MyProfile | null>(null);
  const [likedIds, setLikedIds] = useState<string[]>([]);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [passedIds, setPassedIds] = useState<string[]>([]);
  const [sessionPassHistory, setSessionPassHistory] = useState<string[]>([]);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const [feedTag, setFeedTag] = useState<
    'foryou' | 'doubledate' | 'hangouts' | 'music' | 'astrology' | 'recent'
  >('foryou');
  const [zodiacFilter, setZodiacFilter] = useState('All Signs');
  const [prefs, setPrefs] = useState<VeloPrefsState>(DEFAULT_PREFS);
  const [settings, setSettings] = useState<VeloSettingsState>(DEFAULT_SETTINGS);
  const [profileExtras, setProfileExtras] = useState<VeloProfileExtras>(DEFAULT_PROFILE_EXTRAS);
  const [friends, setFriends] = useState<VeloFriend[]>([]);
  const [friendsOpen, setFriendsOpen] = useState(false);

  const memberIdRef = useRef<string | null>(null);
  const prefsSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [viewMode, setViewMode] = useState<'deck' | 'explore' | 'grid'>(
    urlTab === 'explore' ? 'explore' : 'deck'
  );
  const [exploreTag, setExploreTag] = useState<ExploreCategory | null>(null);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [hangoutsOpen, setHangoutsOpen] = useState(false);
  const [hangoutTopic, setHangoutTopic] = useState('Trivia Night');
  const [hangoutEvents, setHangoutEvents] = useState<HangoutEvent[]>([]);
  const [joinedHangoutIds, setJoinedHangoutIds] = useState<string[]>([]);
  const [loadingHangoutEvents, setLoadingHangoutEvents] = useState(false);
  const [photoPromptOpen, setPhotoPromptOpen] = useState(false);
  const [boostOpen, setBoostOpen] = useState(false);
  const [boostActive, setBoostActive] = useState(false);
  const [impressionsLeft, setImpressionsLeft] = useState(5);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailMember, setDetailMember] = useState<Member | null>(null);
  const [cardSlide, setCardSlide] = useState(0);
  const [impressionPerson, setImpressionPerson] = useState<Member | null>(null);
  const [impressionDraft, setImpressionDraft] = useState('');
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [, setNotice] = useState('');
  const [matchedChat, setMatchedChat] = useState<{ matchId: string; name: string } | null>(null);
  const [error, setError] = useState('');
  const [reportingPerson, setReportingPerson] = useState<Member | null>(null);
  const [blockingPerson, setBlockingPerson] = useState<Member | null>(null);

  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const pointerStartX = useRef<number | null>(null);

  useEffect(() => {
    if (urlTab === 'explore') {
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
    } = {}) => {
      const { offset = 0, append = false, tag = feedTag, exploreDbId = exploreTag?.dbId ?? '', initial = false } = opts;
      if (append) setLoadingMore(true);
      else if (initial) setLoading(true);
      setError('');
      try {
        const supabase = createClient();
        const {
          data: { session },
          error: authError,
        } = await supabase.auth.getSession();
        if (authError || !session?.user) {
          router.replace('/auth');
          return;
        }
        memberIdRef.current = session.user.id;

        const rpcPromise = supabase.rpc('get_discovery_feed', {
          p_limit: PAGE_SIZE,
          p_offset: offset,
          p_feed_tag: tag,
          p_explore_id: exploreDbId || null,
        });

        let feedRes;
        if (initial) {
          const [fRes, memberSettings, impressionsResult] = await Promise.all([
            rpcPromise,
            loadMemberSettings(supabase, session.user.id),
            supabase.rpc('get_first_impressions_remaining'),
          ]);
          feedRes = fRes;
          if (impressionsResult.error) throw impressionsResult.error;
          setImpressionsLeft(Number(impressionsResult.data ?? 0));

          const initialPrefs = memberSettings?.preferences
            ? { ...DEFAULT_PREFS, ...memberSettings.preferences }
            : readLocalState(PREFS_STORAGE_KEY, DEFAULT_PREFS);
          const initialSettings = memberSettings?.settings
            ? { ...DEFAULT_SETTINGS, ...memberSettings.settings }
            : readLocalState(SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS);
          const initialExtras = memberSettings?.profile_extras
            ? {
                ...DEFAULT_PROFILE_EXTRAS,
                ...memberSettings.profile_extras,
                extraPhotos: Array.isArray(memberSettings.profile_extras.extraPhotos)
                  ? memberSettings.profile_extras.extraPhotos
                  : [],
              }
            : readLocalState(PROFILE_EXTRAS_KEY, DEFAULT_PROFILE_EXTRAS);
          const initialFriends = memberSettings?.double_date_friends
            ?? readLocalArray<VeloFriend>(FRIENDS_STORAGE_KEY, []);

          setPrefs(initialPrefs);
          setSettings(initialSettings);
          setProfileExtras(initialExtras);
          setFriends(initialFriends);
          setBoostActive(Boolean(initialSettings.boostExpiresAt && new Date(initialSettings.boostExpiresAt).getTime() > Date.now()));
          if (!memberSettings) {
            await saveMemberSettings(supabase, session.user.id, {
              preferences: initialPrefs,
              settings: initialSettings,
              profile_extras: cleanProfileExtras(initialExtras),
              double_date_friends: initialFriends,
            });
          }
        } else {
          feedRes = await rpcPromise;
        }

        if (feedRes.error) throw feedRes.error;
        if (!feedRes.data) throw new Error('Your discovery feed is unavailable. Please try again.');

        const feed = feedRes.data as {
          profile: MyProfile | null;
          total_available?: number;
          explore_counts?: ExploreCounts;
          people: Member[];
          liked_ids: string[];
          blocked_ids: string[];
          passed_ids: string[];
        };
        // Discovery tabs must never redirect members to Profile or force profile editing.
        // Keep the feed route stable even when a member still has an incomplete profile.
        const me = feed.profile ?? {
          gender: null,
          interested_in: [],
          is_complete: false,
          city: null,
        };

        setMyProfile(me);
        setTotalAvailable(Number(feed.total_available ?? feed.people?.length ?? 0));
        if (feed.explore_counts) setExploreCounts(feed.explore_counts);
        setLikedIds(feed.liked_ids ?? []);
        setBlockedIds(feed.blocked_ids ?? []);
        setPassedIds(feed.passed_ids ?? []);
        const incoming = (feed.people ?? []).filter(person => isCompatible(me, person));
        if (append) {
          setMembers(curr => {
            const seen = new Set(curr.map(m => m.id));
            return [...curr, ...incoming.filter(m => !seen.has(m.id))];
          });
        } else {
          setMembers(incoming);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load people right now.');
      } finally {
        if (initial) setLoading(false);
        if (append) setLoadingMore(false);
      }
    },
    [exploreTag?.dbId, feedTag, router]
  );

  useEffect(() => {
    void fetchFeedPage({ initial: true, offset: 0, tag: 'foryou', exploreDbId: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadHangouts = useCallback(async () => {
    if (!memberIdRef.current) return;
    setLoadingHangoutEvents(true);
    try {
      const supabase = createClient();
      const [eventsResult, joinedResult] = await Promise.all([
        supabase
          .from('hangout_events')
          .select('id, title, topic, city, starts_at, details')
          .eq('status', 'open')
          .gte('starts_at', new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString())
          .order('starts_at', { ascending: true })
          .limit(40),
        supabase.from('hangout_event_members').select('event_id').eq('user_id', memberIdRef.current),
      ]);
      if (eventsResult.error) throw eventsResult.error;
      if (joinedResult.error) throw joinedResult.error;
      setHangoutEvents((eventsResult.data ?? []) as HangoutEvent[]);
      setJoinedHangoutIds((joinedResult.data ?? []).map(row => row.event_id));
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

  const exploreCategories = useMemo<ExploreCategory[]>(() => {
    const counts = exploreCounts;
    const topCity = counts?.top_city || 'Nairobi';
    const topCityCount = counts?.top_city_count ?? activePool.length;
    return [
      {
        id: 'coffee',
        dbId: 'coffee',
        title: 'Coffee Date',
        count: counts?.coffee ?? activePool.length,
        art: 'coffee',
      },
      {
        id: 'datenight',
        dbId: 'datenight',
        title: 'Date Night',
        count: counts?.datenight ?? activePool.length,
        art: 'datenight',
      },
      {
        id: 'longterm',
        dbId: 'longterm',
        title: 'Long-term partner',
        count: counts?.longterm ?? activePool.length,
        art: 'longterm',
      },
      {
        id: 'commitment',
        dbId: 'commitment',
        title: 'Serious commitment',
        count: counts?.commitment ?? activePool.length,
        art: 'commitment',
      },
      {
        id: 'spontaneous',
        dbId: 'spontaneous',
        title: 'Spontaneous',
        count: counts?.spontaneous ?? activePool.length,
        art: 'spontaneous',
      },
      {
        id: `city-${topCity.toLowerCase()}`,
        dbId: `city:${topCity.toLowerCase()}`,
        title: topCity,
        count: topCityCount,
        art: 'city',
        cityValue: topCity,
      },
    ];
  }, [activePool.length, exploreCounts]);

  const visibleMembers = useMemo(() => {
    const filtered = activePool.filter(person => {
      if (
        prefs.cityFilter.trim() &&
        !person.city.toLowerCase().includes(prefs.cityFilter.trim().toLowerCase())
      ) {
        return false;
      }
      if (prefs.ageOnlyInRange && (person.age < prefs.ageMin || person.age > prefs.ageMax)) {
        return false;
      }
      if (prefs.hasBioOnly && (person.bio ?? '').trim().length < 35) return false;
      if (
        prefs.lookingForGoal &&
        !(person.profile_extras?.relationshipGoal ?? '')
          .toLowerCase()
          .includes(prefs.lookingForGoal.toLowerCase())
      ) {
        return false;
      }
      if (
        prefs.zodiac &&
        !(person.profile_extras?.zodiac ?? '').toLowerCase().includes(prefs.zodiac.toLowerCase())
      ) {
        return false;
      }
      if (
        prefs.selectedInterests.length > 0 &&
        !prefs.selectedInterests.some(want =>
          (person.interests ?? []).some(i => i.toLowerCase().includes(want.toLowerCase()))
        )
      ) {
        return false;
      }
      if (feedTag === 'music') {
        const hasMusic =
          Boolean(person.profile_extras?.listening || person.profile_extras?.topArtists) ||
          Boolean(person.interests?.some(v => /music|jazz|soul|afro|concert|vinyl/i.test(v)));
        if (!hasMusic) return false;
      }
      if (feedTag === 'astrology') {
        const z = person.profile_extras?.zodiac ?? '';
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

    if (prefs.sortOrder === 'age-youngest') filtered.sort((a, b) => a.age - b.age);
    else if (prefs.sortOrder === 'age-oldest') filtered.sort((a, b) => b.age - a.age);
    else if (prefs.sortOrder === 'name') filtered.sort((a, b) => a.display_name.localeCompare(b.display_name));
    else if (feedTag === 'recent') {
      filtered.sort(
        (a, b) =>
          new Date(b.last_active_at ?? 0).getTime() - new Date(a.last_active_at ?? 0).getTime()
      );
    }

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
    feedTag,
    pinnedId,
    prefs.ageMax,
    prefs.ageMin,
    prefs.ageOnlyInRange,
    prefs.cityFilter,
    prefs.hasBioOnly,
    prefs.lookingForGoal,
    prefs.selectedInterests,
    prefs.sortOrder,
    prefs.zodiac,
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
  }, [topCard?.id]);

  // Preload next 2 cards' photos so swiping feels instantaneous
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urls = visibleMembers.slice(1, 3).flatMap(m => getMemberPhotos(m).slice(0, 2));
    for (const url of urls) {
      const img = new window.Image();
      img.src = url;
    }
  }, [visibleMembers]);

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
    async (person: Member, openerMessage?: string, priorityLabel?: string) => {
      if (!myProfile || busyId) return;
      setBusyId(person.id);
      setNotice('');
      setMatchedChat(null);
      setDetailsOpen(false);
      setDragOffset(0);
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

        const { data: reciprocal, error: reciprocalError } = await supabase
          .from('likes')
          .select('from_user')
          .eq('from_user', person.id)
          .eq('to_user', user.id)
          .maybeSingle();
        if (reciprocalError) throw reciprocalError;

        if (reciprocal) {
          const [first, second] = [user.id, person.id].sort();
          const { error: matchError } = await supabase
            .from('matches')
            .upsert({ user_one: first, user_two: second }, { onConflict: 'user_one,user_two', ignoreDuplicates: true });
          if (matchError) throw matchError;
          const { data: matchRow } = await supabase
            .from('matches')
            .select('id')
            .eq('user_one', first)
            .eq('user_two', second)
            .maybeSingle();
          if (matchRow?.id) {
            if (openerMessage?.trim()) {
              await supabase.from('messages').insert({
                match_id: matchRow.id,
                sender_id: user.id,
                body: openerMessage.trim().slice(0, 2000),
              });
            }
            setMatchedChat({ matchId: String(matchRow.id), name: person.display_name });
          } else {
            setNotice(`It’s a match with ${person.display_name}! You both liked each other.`);
          }
        } else {
          setNotice(
            priorityLabel
              ? `${priorityLabel} sent to ${person.display_name}!`
              : `Liked ${person.display_name}`
          );
        }
        setLikedIds(current => [...current, person.id]);
        if (pinnedId === person.id) setPinnedId(null);
        setDetailMember(curr => (curr?.id === person.id ? null : curr));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not send your like. Please try again.');
      } finally {
        setBusyId('');
      }
    },
    [busyId, myProfile, pinnedId, router]
  );

  const pass = useCallback(
    async (id: string) => {
      if (busyId) return;
      setBusyId(id);
      setError('');
      setDetailsOpen(false);
      setDragOffset(0);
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
            { user_id: user.id, passed_user_id: id },
            { onConflict: 'user_id,passed_user_id', ignoreDuplicates: true }
          );
        if (passError) throw passError;
        setPassedIds(current => (current.includes(id) ? current : [...current, id]));
        setSessionPassHistory(current => (current.includes(id) ? current : [...current, id]));
        if (pinnedId === id) setPinnedId(null);
        setDetailMember(curr => (curr?.id === id ? null : curr));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not save this decision. Please try again.');
      } finally {
        setBusyId('');
      }
    },
    [busyId, pinnedId, router]
  );

  const rewindLastPass = useCallback(async () => {
    if (!sessionPassHistory.length || busyId) return;
    const lastId = sessionPassHistory[sessionPassHistory.length - 1];
    setBusyId(lastId);
    setError('');
    setDetailsOpen(false);
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        router.replace('/auth');
        return;
      }
      const { error: delError } = await supabase
        .from('user_passes')
        .delete()
        .eq('user_id', user.id)
        .eq('passed_user_id', lastId);
      if (delError) throw delError;
      setPassedIds(current => current.filter(id => id !== lastId));
      setSessionPassHistory(current => current.slice(0, -1));
      setPinnedId(lastId);
      setNotice('Rewound your last pass.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not rewind right now.');
    } finally {
      setBusyId('');
    }
  }, [busyId, router, sessionPassHistory]);

  useEffect(() => {
    if (viewMode !== 'deck' || loading || !topCard || reportingPerson || blockingPerson || impressionPerson || prefsOpen || detailMember) {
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
        void pass(topCard.id);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        void like(topCard);
      } else if (event.key.toLowerCase() === 'z' && sessionPassHistory.length) {
        event.preventDefault();
        void rewindLastPass();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [blockingPerson, detailMember, impressionPerson, like, loading, pass, prefsOpen, reportingPerson, rewindLastPass, sessionPassHistory.length, topCard, viewMode]);

  async function confirmBlock(person: Member) {
    setBusyId(person.id);
    setError('');
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        router.replace('/auth');
        return;
      }
      const { error: blockError } = await supabase
        .from('user_blocks')
        .insert({ blocker_id: user.id, blocked_id: person.id });
      if (blockError && blockError.code !== '23505') throw blockError;
      setBlockedIds(current => [...current, person.id]);
      if (pinnedId === person.id) setPinnedId(null);
      setDetailMember(curr => (curr?.id === person.id ? null : curr));
      setNotice(`${person.display_name} has been blocked.`);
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
      router.replace('/auth');
      throw new Error('Please sign in again.');
    }
    const { error: reportError } = await supabase.from('user_reports').insert({
      reporter_id: user.id,
      reported_id: reportingPerson?.id,
      reason,
      details: details.slice(0, 2000) || null,
    });
    if (reportError) throw reportError;
    setNotice('Thank you. Your report has been submitted for review.');
  }

  function onPointerDown(event: React.PointerEvent<HTMLElement>) {
    if ((event.target as HTMLElement).closest('button, a')) return;
    pointerStartX.current = event.clientX;
    setIsDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent<HTMLElement>) {
    if (pointerStartX.current === null) return;
    setDragOffset(event.clientX - pointerStartX.current);
  }

  function onPointerUp(person: Member) {
    if (pointerStartX.current === null) return;
    const delta = dragOffset;
    pointerStartX.current = null;
    setIsDragging(false);
    if (delta > 84) {
      void like(person);
    } else if (delta < -84) {
      void pass(person.id);
    } else {
      setDragOffset(0);
    }
  }

  const swipeStamp = dragOffset > 40 ? 'like' : dragOffset < -40 ? 'pass' : null;
  const isDarkStage = viewMode === 'deck' && !exploreTag;
  const hasFilters = Boolean(
    prefs.cityFilter.trim() ||
      prefs.sortOrder !== 'recommended' ||
      prefs.hasBioOnly ||
      prefs.ageOnlyInRange ||
      prefs.lookingForGoal ||
      prefs.zodiac ||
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

  function updatePrefs(next: VeloPrefsState) {
    setPrefs(next);
    writeLocalState(PREFS_STORAGE_KEY, next);
    if (prefsSaveTimer.current) clearTimeout(prefsSaveTimer.current);
    prefsSaveTimer.current = setTimeout(() => {
      if (memberIdRef.current) {
        void saveMemberSettings(createClient(), memberIdRef.current, { preferences: next })
          .catch(error => setError(error instanceof Error ? error.message : 'Could not save discovery preferences.'));
      }
    }, 450);
  }

  return (
    <div className={`member-shell${isDarkStage ? ' is-dark' : ''}`}>
      <MemberNav variant={isDarkStage ? 'dark' : 'light'} />
      <main className={viewMode === 'deck' ? 'swipe-main' : 'page-main'}>
        {exploreTag && viewMode === 'deck' ? (
          <div className="explore-deck-bar">
            <button
              type="button"
              className="explore-deck-close"
              onClick={() => {
                setExploreTag(null);
                setViewMode('explore');
                void fetchFeedPage({ offset: 0, append: false, tag: feedTag, exploreDbId: '' });
              }}
            >
              <span aria-hidden="true">×</span>
              <span>{exploreTag.title}</span>
            </button>
            <div className="swipe-topbar-actions">
              <button
                type="button"
                className="swipe-boost-btn"
                aria-label="Refresh profiles"
                onClick={() =>
                  void fetchFeedPage({ offset: 0, append: false, tag: feedTag, exploreDbId: exploreTag.dbId })
                }
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
                </svg>
              </button>
              <button
                type="button"
                className="icon-plain-btn"
                aria-label="Open My Preferences"
                onClick={() => setPrefsOpen(true)}
              >
                ⋯
              </button>
            </div>
          </div>
        ) : (
          <div className="swipe-topbar">
            {viewMode !== 'explore' ? (
              <>
                <button
                  type="button"
                  className="swipe-filter-btn"
                  aria-label="Open My Preferences"
                  onClick={() => setPrefsOpen(true)}
                >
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
                    <line x1="4" y1="6" x2="20" y2="6" />
                    <circle cx="9" cy="6" r="2" fill="currentColor" />
                    <line x1="4" y1="12" x2="20" y2="12" />
                    <circle cx="15" cy="12" r="2" fill="currentColor" />
                    <line x1="4" y1="18" x2="20" y2="18" />
                    <circle cx="10" cy="18" r="2" fill="currentColor" />
                  </svg>
                  {hasFilters && <span className="swipe-filter-dot" aria-hidden="true" />}
                </button>
                <div className="swipe-mode-pills" role="tablist" aria-label="Discovery feeds">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'foryou'}
                    className={`swipe-mode-pill${viewMode === 'deck' && feedTag === 'foryou' ? ' active' : ''}`}
                    onClick={() => switchFeedTag('foryou')}
                  >
                    For You
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'doubledate'}
                    className={`swipe-mode-pill${viewMode === 'deck' && feedTag === 'doubledate' ? ' active' : ''}`}
                    onClick={() => switchFeedTag('doubledate')}
                  >
                    Double Date
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'hangouts'}
                    className={`swipe-mode-pill${viewMode === 'deck' && feedTag === 'hangouts' ? ' active' : ''}`}
                    onClick={() => {
                      switchFeedTag('hangouts');
                    }}
                  >
                    Group Hangouts
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'music'}
                    className={`swipe-mode-pill${viewMode === 'deck' && feedTag === 'music' ? ' active' : ''}`}
                    onClick={() => switchFeedTag('music')}
                  >
                    Music
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'astrology'}
                    className={`swipe-mode-pill${viewMode === 'deck' && feedTag === 'astrology' ? ' active' : ''}`}
                    onClick={() => switchFeedTag('astrology')}
                  >
                    Astrology
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'recent'}
                    className={`swipe-mode-pill${viewMode === 'deck' && feedTag === 'recent' ? ' active' : ''}`}
                    onClick={() => switchFeedTag('recent')}
                  >
                    <span className="swipe-pill-dot" aria-hidden="true" />
                    Active Now
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'grid'}
                    className={`swipe-mode-pill${viewMode === 'grid' ? ' active' : ''}`}
                    onClick={() => setViewMode('grid')}
                  >
                    Grid · {totalAvailable || visibleMembers.length}
                  </button>
                </div>
                {isDarkStage && (
                  <button
                    type="button"
                    className="swipe-boost-btn"
                    aria-label="Boost profile spotlight"
                    title="Get more views with Boost"
                    onClick={() => setBoostOpen(true)}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
                    </svg>
                  </button>
                )}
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
              🥂 Your Crew ({friends.length}/3) · Manage
            </button>
            {friends.map(f => (
              <span key={f.id} className="mode-context-pill">
                {f.name} · {f.vibe}
              </span>
            ))}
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
          <div className="match-celebration-banner" role="status">
            <div>
              <strong>It’s a match with {matchedChat.name}!</strong>
              <span>Your private conversation is ready.</span>
            </div>
            <Link className="btn-light" href={`/messages/${matchedChat.matchId}`}>
              Message {matchedChat.name.split(' ')[0]} ↗
            </Link>
          </div>
        )}

        {error && (
          <p className="banner-error" role="alert">
            {error}
          </p>
        )}

        {loading ? (
          <p className="status-text">Finding compatible people…</p>
        ) : viewMode === 'explore' ? (
          <section aria-label="Explore categories">
            <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--ink-muted)' }}>
              Find people with similar relationship goals
            </p>
            <div className="explore-grid">
              {exploreCategories.map(category => (
                <button
                  key={category.id}
                  type="button"
                  className="explore-tile"
                  onClick={() => {
                    setExploreTag(category);
                    setViewMode('deck');
                    void fetchFeedPage({
                      offset: 0,
                      append: false,
                      tag: 'foryou',
                      exploreDbId: category.dbId,
                    });
                  }}
                >
                  <div className="explore-tile-art">
                    <ExploreIllustration art={category.art} />
                  </div>
                  <div className="explore-tile-foot">
                    <strong>{category.title}</strong>
                    <span className="explore-tile-count tabular-nums">{category.count}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        ) : visibleMembers.length === 0 ? (
          <div className="empty-state">
            <h2>
              {hasFilters ? 'No matches in this view.' : 'You have seen everyone for now.'}
            </h2>
            <p>
              {hasFilters
                ? 'Adjust your preferences or switch back to For You to see more profiles.'
                : 'Rewind your last pass for free or check your active matches.'}
            </p>
            <div className="card-action-row" style={{ justifyContent: 'center' }}>
              {sessionPassHistory.length > 0 && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void rewindLastPass()}
                >
                  ↩ Rewind last pass
                </button>
              )}
              {hasFilters && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    updatePrefs(DEFAULT_PREFS);
                    setExploreTag(null);
                    setZodiacFilter('All Signs');
                    switchFeedTag('foryou');
                  }}
                >
                  Go to For You
                </button>
              )}
              {!hasFilters && members.length === 0 && (
                <Link className="btn-primary" href="/profile">
                  Review my profile ↗
                </Link>
              )}
            </div>
          </div>
        ) : viewMode === 'deck' && topCard ? (
          <div className="swipe-stage-layout single-column">
            <div className="swipe-deck-column">
              <div className="swipe-card-stack">
                {nextCard && nextCard.avatar_url && !brokenImages[nextCard.id] && (
                  <div className="swipe-card-behind" aria-hidden="true">
                    <Image unoptimized width={1200} height={1200} src={nextCard.avatar_url} alt="" referrerPolicy="no-referrer" />
                  </div>
                )}

                <article
                  className="swipe-card"
                  key={topCard.id}
                  style={{
                    transform: `translate3d(${dragOffset}px, ${Math.abs(dragOffset) * 0.05}px, 0) rotate(${dragOffset * 0.03}deg)`,
                    transition: isDragging
                      ? 'none'
                      : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
                    touchAction: 'pan-y',
                  }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={() => onPointerUp(topCard)}
                  onPointerCancel={() => onPointerUp(topCard)}
                >
                  {feedTag === 'doubledate' && nextCard ? (
                    <div className="double-date-split">
                      <div className="double-date-pane">
                        {topCard.avatar_url && !brokenImages[topCard.id] ? (
                          <Image unoptimized width={1200} height={1200}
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
                          <Image unoptimized width={1200} height={1200}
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
                    <Image unoptimized width={1200} height={1200}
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

                  <div className="swipe-card-tap-zones" aria-label="Cycle profile photos and highlights">
                    <button
                      type="button"
                      aria-label="Previous photo"
                      onClick={() => setCardSlide(prev => (prev === 0 ? 0 : prev - 1))}
                    />
                    <button
                      type="button"
                      aria-label="Next photo"
                      onClick={() => setCardSlide(prev => (prev + 1) % slideTotal)}
                    />
                  </div>

                  {swipeStamp === 'like' && (
                    <span className="swipe-stamp swipe-stamp-like">LIKE</span>
                  )}
                  {swipeStamp === 'pass' && (
                    <span className="swipe-stamp swipe-stamp-pass">NOPE</span>
                  )}

                  <div className="swipe-card-scrim" />

                  <div className="swipe-card-bottom">
                    <div className="swipe-card-overlay">
                      {feedTag === 'doubledate' && nextCard ? (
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
                        <div className="swipe-status-pill">
                          <span className="swipe-active-dot" aria-hidden="true" />
                          <span>{formatRelativeActive(topCard.last_active_at)}</span>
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
                          <VerifiedBadge />
                        </div>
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
                                (topCard.interested_in?.[0]
                                  ? `Interested in ${topCard.interested_in[0]}`
                                  : 'Mutual connection')}
                            </p>
                          </div>
                          <div className="swipe-card-chips">
                            <span className="swipe-card-chip accent">{topCard.city}</span>
                            <span className="swipe-card-chip tabular-nums">
                              {formatDistanceLabel(topCard.distance_km, settings.distanceUnit)}
                            </span>
                            {topPhotos.length > 1 && (
                              <span className="swipe-card-chip tabular-nums">
                                📷 {topPhotos.length} photos
                              </span>
                            )}
                            {feedTag === 'astrology' && zodiacBadge && (
                              <span className="swipe-card-chip">{zodiacBadge}</span>
                            )}
                            {feedTag === 'music' && topCard.profile_extras?.topArtists && (
                              <span className="swipe-card-chip">{topCard.profile_extras.topArtists}</span>
                            )}
                            {(topCard.interests ?? []).slice(0, 2).map(interest => (
                              <span key={interest} className="swipe-card-chip">{interest}</span>
                            ))}
                          </div>
                        </>
                      ) : cardSlide % 3 === 1 ? (
                        <>
                          <div className="swipe-section-block">
                            <span className="swipe-section-kicker">Basics &amp; Lifestyle</span>
                          </div>
                          <div className="swipe-card-chips">
                            {topCard.profile_extras?.jobTitle && <span className="swipe-card-chip accent">{topCard.profile_extras.jobTitle}</span>}
                            {topCard.profile_extras?.zodiac && <span className="swipe-card-chip">{topCard.profile_extras.zodiac}</span>}
                            {topCard.profile_extras?.listening && <span className="swipe-card-chip">{topCard.profile_extras.listening}</span>}
                            {topCard.profile_extras?.height && <span className="swipe-card-chip">{topCard.profile_extras.height}</span>}
                            {(topCard.interests ?? []).slice(0, 3).map(interest => <span key={interest} className="swipe-card-chip">{interest}</span>)}
                          </div>
                        </>
                      ) : (
                        <div className="swipe-details-sheet" style={{ marginTop: 8 }}>
                          <p>{topCard.bio || 'Still writing their introduction.'}</p>
                          <div className="swipe-details-actions">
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
                    </div>

                    <div className={`swipe-action-dock${exploreTag ? ' light-dock' : ''}`} aria-label="Profile decisions">
                      <button
                        type="button"
                        className="dock-btn dock-btn-sm dock-btn-rewind"
                        onClick={() => void rewindLastPass()}
                        disabled={!sessionPassHistory.length || Boolean(busyId)}
                        aria-label="Rewind last pass"
                        title="Free rewind (Z)"
                      >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                          <path d="M3 7v6h6" />
                          <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        className="dock-btn dock-btn-lg dock-btn-pass"
                        onClick={() => void pass(topCard.id)}
                        disabled={busyId === topCard.id}
                        aria-label={`Pass on ${topCard.display_name}`}
                        title="Pass (Left arrow)"
                      >
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8">
                          <path d="M18 6 6 18M6 6l12 12" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        className="dock-btn dock-btn-sm dock-btn-super"
                        onClick={() => void like(topCard, undefined, 'Priority like')}
                        disabled={busyId === topCard.id}
                        aria-label={`Priority like ${topCard.display_name}`}
                        title="Priority like"
                      >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                          <path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        className="dock-btn dock-btn-lg dock-btn-like"
                        onClick={() => void like(topCard)}
                        disabled={busyId === topCard.id}
                        aria-label={`Like ${topCard.display_name}`}
                        title="Like (Right arrow)"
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
                  </div>
                </article>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="member-grid">
              {visibleMembers.map(person => {
                const photoCount = getMemberPhotos(person).length;
                return (
                  <article className="member-card" key={person.id}>
                    <div
                      className="member-photo"
                      style={{ cursor: 'pointer' }}
                      onClick={() => setDetailMember(person)}
                    >
                      {person.avatar_url && !brokenImages[person.id] ? (
                        <Image unoptimized width={1200} height={1200}
                          src={person.avatar_url}
                          alt={`${person.display_name} portrait`}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImages(current => ({ ...current, [person.id]: true }))
                          }
                        />
                      ) : (
                        <span className="member-monogram">
                          {person.display_name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                    </div>

                    <div className="member-body">
                      <div className="member-card-head">
                        <h2 className="tabular-nums">
                          <button
                            type="button"
                            className="name-detail-btn"
                            onClick={() => setDetailMember(person)}
                          >
                            {person.display_name}, {person.age}
                          </button>
                        </h2>
                        <div className="member-meta-line">
                          <span>{person.city}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{formatRelativeActive(person.last_active_at)}</span>
                          {photoCount > 1 && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="tabular-nums">{photoCount} photos</span>
                            </>
                          )}
                        </div>
                      </div>
                      <p className="member-bio">
                        {person.bio || 'Still writing their introduction.'}
                      </p>
                      <div className="member-actions">
                        <div className="member-actions-left">
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => void pass(person.id)}
                            disabled={busyId === person.id}
                          >
                            Pass
                          </button>
                          <button
                            type="button"
                            className="btn-text-action"
                            onClick={() => setDetailMember(person)}
                          >
                            View profile
                          </button>
                        </div>
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={() => void like(person)}
                          disabled={busyId === person.id}
                        >
                          {busyId === person.id ? 'Sending…' : 'Like ♥'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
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
                  {loadingMore
                    ? 'Loading more profiles…'
                    : `Load more profiles (${members.length} of ${totalAvailable})`}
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
            onPriorityLike={() => void like(detailMember, undefined, 'Priority like')}
            onPass={() => void pass(detailMember.id)}
            onFirstImpression={() => {
              const target = detailMember;
              setDetailMember(null);
              setImpressionPerson(target);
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
                    Up to 5x your chances to match! Send {impressionPerson.display_name} an opener.
                  </p>
                </div>
                <button
                  type="button"
                  className="report-close"
                  style={{ position: 'static', background: 'rgba(255,255,255,0.12)', color: '#fff', border: 0 }}
                  onClick={() => setImpressionPerson(null)}
                  aria-label="Close First Impressions"
                >
                  ×
                </button>
              </div>

              <div className="impression-photo">
                {impressionPerson.avatar_url && !brokenImages[impressionPerson.id] ? (
                  <Image unoptimized width={1200} height={1200}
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
                  void (async () => {
                    try {
                      const { data, error: sendError } = await createClient().rpc('send_first_impression', {
                        p_recipient_id: target.id,
                        p_body: note,
                      });
                      if (sendError) throw sendError;
                      setImpressionsLeft(Number((data as { remaining?: number } | null)?.remaining ?? 0));
                      setImpressionPerson(null);
                      setImpressionDraft('');
                      await like(target, undefined, 'First Impression');
                      setNotice('Your First Impression was sent.');
                    } catch (error) {
                      setError(error instanceof Error ? error.message : 'Could not send your First Impression.');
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
            distanceUnit={settings.distanceUnit}
            onChange={updatePrefs}
            onReset={() => {
              updatePrefs(DEFAULT_PREFS);
              setExploreTag(null);
              setZodiacFilter('All Signs');
              switchFeedTag('foryou');
              setPrefsOpen(false);
            }}
            onClose={() => setPrefsOpen(false)}
          />
        )}

        {friendsOpen && (
          <FriendsSheet
            friends={friends}
            onAddFriend={friend => {
              const next = [...friends, friend].slice(0, 3);
              setFriends(next);
              writeLocalState(FRIENDS_STORAGE_KEY, next);
              if (memberIdRef.current) {
                void saveMemberSettings(createClient(), memberIdRef.current, { double_date_friends: next })
                  .catch(err => setError(err instanceof Error ? err.message : 'Could not save Double Date friends.'));
              }
            }}
            onRemoveFriend={id => {
              const next = friends.filter(item => item.id !== id);
              setFriends(next);
              writeLocalState(FRIENDS_STORAGE_KEY, next);
              if (memberIdRef.current) {
                void saveMemberSettings(createClient(), memberIdRef.current, { double_date_friends: next })
                  .catch(err => setError(err instanceof Error ? err.message : 'Could not save Double Date friends.'));
              }
            }}
            onClose={() => setFriendsOpen(false)}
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
              setHangoutEvents(current => [...current, data as HangoutEvent].sort((a, b) => a.starts_at.localeCompare(b.starts_at)));
              setJoinedHangoutIds(current => current.includes(data.id) ? current : [...current, data.id]);
              setNotice('Your hangout is live and you are on the guest list.');
            }}
            onJoinEvent={async eventId => {
              const userId = memberIdRef.current;
              if (!userId) throw new Error('Please sign in again.');
              const { error: joinError } = await createClient().from('hangout_event_members')
                .insert({ event_id: eventId, user_id: userId });
              if (joinError && joinError.code !== '23505') throw joinError;
              setJoinedHangoutIds(current => current.includes(eventId) ? current : [...current, eventId]);
              setNotice('You joined the hangout.');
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
                  writeLocalState(PROFILE_EXTRAS_KEY, next);
                  setPhotoPromptOpen(false);
                  setNotice(`Saved photo prompt: "${title}"`);
                })
                .catch(error => setError(error instanceof Error ? error.message : 'Could not save profile prompt.'));
            }}
            onClose={() => setPhotoPromptOpen(false)}
          />
        )}

        {boostOpen && (
          <BoostSheet
            boostActive={boostActive}
            onActivate={() => {
              const userId = memberIdRef.current;
              if (!userId) {
                setError('Please sign in again to activate Boost.');
                return;
              }
              const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
              const nextSettings = { ...settings, boostExpiresAt: expiresAt };
              void saveMemberSettings(createClient(), userId, { settings: nextSettings })
                .then(() => {
                  setSettings(nextSettings);
                  setBoostActive(true);
                  writeLocalState(SETTINGS_STORAGE_KEY, nextSettings);
                  setNotice('Your profile Boost is active for 30 minutes and saved to your account.');
                  void fetchFeedPage({ offset: 0, append: false, tag: feedTag, exploreDbId: exploreTag?.dbId ?? '' });
                })
                .catch(error => setError(error instanceof Error ? error.message : 'Could not activate your Boost.'));
            }}
            onClose={() => setBoostOpen(false)}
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
      </main>
    </div>
  );
}

export default function DiscoverPage() {
  return (
    <Suspense fallback={<div className="member-shell is-dark" />}>
      <DiscoverContent />
    </Suspense>
  );
}
