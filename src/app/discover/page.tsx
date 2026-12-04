'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import ReportDialog from '@/components/ReportDialog';
import PreferencesSheet from '@/components/PreferencesSheet';
import { cleanProfileExtras, loadMemberSettings, saveMemberSettings } from '@/lib/member-settings';
import { BoostSheet, GroupHangoutsSheet, PhotoPromptSheet } from '@/components/SwipeExtrasModals';
import {
  DEFAULT_PREFS,
  DEFAULT_PROFILE_EXTRAS,
  DEFAULT_SETTINGS,
  PREFS_STORAGE_KEY,
  PROFILE_EXTRAS_KEY,
  SETTINGS_STORAGE_KEY,
  readLocalState,
  writeLocalState,
  type VeloPrefsState,
  type VeloProfileExtras,
  type VeloSettingsState,
} from '@/lib/velo-local';

type Member = {
  id: string;
  display_name: string;
  age: number;
  gender: string | null;
  interested_in: string[];
  city: string;
  bio: string;
  avatar_url: string | null;
  interests?: string[];
  last_active_at?: string | null;
  distance_km?: number | null;
  profile_extras?: {
    zodiac?: string | null;
    relationshipGoal?: string | null;
    listening?: string | null;
    topArtists?: string | null;
    currentlyInto?: string | null;
    movieNight?: string | null;
    watching?: string | null;
    rootingFor?: string | null;
    playing?: string | null;
  };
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
};

type ExploreCategory = {
  id: string;
  title: string;
  count: number;
  kind: 'interest' | 'goal' | 'city';
  art: 'coffee' | 'datenight' | 'longterm' | 'commitment' | 'spontaneous' | 'city';
  cityValue?: string;
  matchValue?: string;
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
  const iLikeThem =
    myPreferences.includes('everyone') || myPreferences.includes(preferenceForGender(person.gender));
  const theyLikeMe =
    theirPreferences.includes('everyone') || theirPreferences.includes(preferenceForGender(me.gender));
  return Boolean(iLikeThem && theyLikeMe);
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
  const [myProfile, setMyProfile] = useState<MyProfile | null>(null);
  const [likedIds, setLikedIds] = useState<string[]>([]);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [passedIds, setPassedIds] = useState<string[]>([]);
  const [sessionPassHistory, setSessionPassHistory] = useState<string[]>([]);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const [feedTag, setFeedTag] = useState<
    'foryou' | 'doubledate' | 'hangouts' | 'music' | 'astrology' | 'recent'
  >('foryou');
  const [prefs, setPrefs] = useState<VeloPrefsState>(DEFAULT_PREFS);
  const [settings, setSettings] = useState<VeloSettingsState>(DEFAULT_SETTINGS);
  const [profileExtras, setProfileExtras] = useState<VeloProfileExtras>(DEFAULT_PROFILE_EXTRAS);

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
  const [cardSlide, setCardSlide] = useState<0 | 1 | 2>(0);
  const [impressionPerson, setImpressionPerson] = useState<Member | null>(null);
  const [impressionDraft, setImpressionDraft] = useState('');
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState('');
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

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const supabase = createClient();
      // getSession reads the already-persisted browser session; the database RPC
      // validates its JWT before returning any discovery data.
      const {
        data: { session },
        error: authError,
      } = await supabase.auth.getSession();
      if (authError || !session?.user) {
        router.replace('/auth');
        return;
      }

      memberIdRef.current = session.user.id;
      // Presence is recorded even when location permission is denied. Coordinates are
      // stored privately on the member row and are never returned to the browser.
      void supabase.rpc('update_member_presence');
      if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        navigator.geolocation.getCurrentPosition(
          position => {
            void supabase.rpc('update_member_presence', {
              p_latitude: position.coords.latitude,
              p_longitude: position.coords.longitude,
            });
          },
          () => {
            // Location is optional; presence still works without it.
          },
          { enableHighAccuracy: false, timeout: 8000, maximumAge: 10 * 60 * 1000 }
        );
      }
      // The feed is one RPC; member-owned settings are fetched alongside it.
      const [{ data, error: feedError }, memberSettings, impressionsResult] = await Promise.all([
        supabase.rpc('get_discovery_feed'),
        loadMemberSettings(supabase, session.user.id),
        supabase.rpc('get_first_impressions_remaining'),
      ]);
      if (feedError) throw feedError;
      if (impressionsResult.error) throw impressionsResult.error;
      setImpressionsLeft(Number(impressionsResult.data ?? 0));
      if (!data) throw new Error('Your discovery feed is unavailable. Please try again.');

      const feed = data as {
        profile: MyProfile | null;
        people: Member[];
        liked_ids: string[];
        blocked_ids: string[];
        passed_ids: string[];
      };
      const me = feed.profile;
      if (!me?.is_complete) {
        router.replace('/profile');
        return;
      }

      const initialPrefs = memberSettings?.preferences
        ? { ...DEFAULT_PREFS, ...memberSettings.preferences }
        : readLocalState(PREFS_STORAGE_KEY, DEFAULT_PREFS);
      const initialSettings = memberSettings?.settings
        ? { ...DEFAULT_SETTINGS, ...memberSettings.settings }
        : readLocalState(SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS);
      const initialExtras = memberSettings?.profile_extras
        ? { ...DEFAULT_PROFILE_EXTRAS, ...memberSettings.profile_extras, extraPhotos: [] }
        : readLocalState(PROFILE_EXTRAS_KEY, DEFAULT_PROFILE_EXTRAS);
      setPrefs(initialPrefs);
      setSettings(initialSettings);
      setProfileExtras(initialExtras);
      setBoostActive(Boolean(initialSettings.boostExpiresAt && new Date(initialSettings.boostExpiresAt).getTime() > Date.now()));
      if (!memberSettings) {
        await saveMemberSettings(supabase, session.user.id, {
          preferences: initialPrefs,
          settings: initialSettings,
          profile_extras: cleanProfileExtras(initialExtras),
          double_date_friends: [],
        });
      }
      setMyProfile(me);
      setLikedIds(feed.liked_ids ?? []);
      setBlockedIds(feed.blocked_ids ?? []);
      setPassedIds(feed.passed_ids ?? []);
      setMembers((feed.people ?? []).filter(person => isCompatible(me, person)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load people right now.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const refreshPresence = () => {
      if (document.visibilityState === 'visible' && memberIdRef.current) {
        void createClient().rpc('update_member_presence');
      }
    };
    const interval = window.setInterval(refreshPresence, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', refreshPresence);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshPresence);
    };
  }, []);

  useEffect(() => {
    if (!hangoutsOpen || !memberIdRef.current) return;
    let active = true;
    setLoadingHangoutEvents(true);
    const supabase = createClient();
    Promise.all([
      supabase.from('hangout_events').select('id, title, topic, city, starts_at, details')
        .eq('status', 'open').gte('starts_at', new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString())
        .order('starts_at', { ascending: true }).limit(40),
      supabase.from('hangout_event_members').select('event_id').eq('user_id', memberIdRef.current),
    ]).then(([eventsResult, joinedResult]) => {
      if (!active) return;
      if (eventsResult.error) throw eventsResult.error;
      if (joinedResult.error) throw joinedResult.error;
      setHangoutEvents((eventsResult.data ?? []) as HangoutEvent[]);
      setJoinedHangoutIds((joinedResult.data ?? []).map(row => row.event_id));
    }).catch(error => {
      if (active) setError(error instanceof Error ? error.message : 'Could not load hangouts.');
    }).finally(() => {
      if (active) setLoadingHangoutEvents(false);
    });
    return () => { active = false; };
  }, [hangoutsOpen]);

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
    const matchesInterest = (person: Member, pattern: RegExp) =>
      (person.interests ?? []).some(value => pattern.test(value)) ||
      [person.profile_extras?.currentlyInto, person.profile_extras?.listening, person.profile_extras?.topArtists]
        .some(value => Boolean(value && pattern.test(value)));
    const definitions: Array<Omit<ExploreCategory, 'count'>> = [
      { id: 'coffee', title: 'Coffee Date', kind: 'interest', matchValue: 'coffee|cafe|espresso', art: 'coffee' },
      { id: 'datenight', title: 'Date Night', kind: 'interest', matchValue: 'date|dinner|restaurant|cinema|movie|jazz', art: 'datenight' },
      { id: 'longterm', title: 'Long-term partner', kind: 'goal', matchValue: 'long.?term|life partner|marriage', art: 'longterm' },
      { id: 'commitment', title: 'Serious commitment', kind: 'goal', matchValue: 'serious|committed|marriage|long.?term', art: 'commitment' },
      { id: 'spontaneous', title: 'Spontaneous', kind: 'interest', matchValue: 'adventure|spontaneous|travel|road trip|outdoor|hiking', art: 'spontaneous' },
    ];
    const list: ExploreCategory[] = definitions.map(item => ({
      ...item,
      count: activePool.filter(person => item.kind === 'goal'
        ? new RegExp(item.matchValue ?? '', 'i').test(person.profile_extras?.relationshipGoal ?? '')
        : matchesInterest(person, new RegExp(item.matchValue ?? '', 'i'))).length,
    }));
    const cityCounts = new Map<string, number>();
    for (const person of activePool) {
      const city = person.city?.trim();
      if (city) cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1);
    }
    const topCity = [...cityCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    list.push({
      id: topCity ? 'city-' + topCity[0].toLowerCase() : 'outdoors',
      title: topCity ? topCity[0] : 'Nature & Outdoors',
      count: topCity ? topCity[1] : activePool.filter(person => matchesInterest(person, /outdoor|hiking|nature|camping|trail/i)).length,
      kind: topCity ? 'city' : 'interest', art: 'city', cityValue: topCity?.[0],
      matchValue: 'outdoor|hiking|nature|camping|trail',
    });
    return list;
  }, [activePool]);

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
      if (feedTag === 'recent') {
        const lastActive = person.last_active_at ? new Date(person.last_active_at).getTime() : 0;
        if (!lastActive || Date.now() - lastActive > 15 * 60 * 1000) return false;
      }
      if (feedTag === 'music' && !(
        person.profile_extras?.listening ||
        person.profile_extras?.topArtists ||
        person.interests?.some(value => /music|jazz|soul|afro|concert/i.test(value))
      )) return false;
      if (feedTag === 'astrology' && !person.profile_extras?.zodiac) return false;
      if (exploreTag) {
        if (exploreTag.kind === 'goal' && !new RegExp(exploreTag.matchValue ?? '', 'i').test(person.profile_extras?.relationshipGoal ?? '')) return false;
        if (exploreTag.kind === 'interest') {
          const pattern = new RegExp(exploreTag.matchValue ?? '', 'i');
          const hasMatch = (person.interests ?? []).some(value => pattern.test(value)) ||
            [person.profile_extras?.currentlyInto, person.profile_extras?.listening, person.profile_extras?.topArtists]
              .some(value => Boolean(value && pattern.test(value)));
          if (!hasMatch) return false;
        }
        if (exploreTag.kind === 'city' && exploreTag.cityValue && person.city.toLowerCase() !== exploreTag.cityValue.toLowerCase()) return false;
      }
      return true;
    });

    if (prefs.sortOrder === 'age-youngest') filtered.sort((a, b) => a.age - b.age);
    if (prefs.sortOrder === 'age-oldest') filtered.sort((a, b) => b.age - a.age);
    if (prefs.sortOrder === 'name') filtered.sort((a, b) => a.display_name.localeCompare(b.display_name));

    if (pinnedId) {
      const idx = filtered.findIndex(person => person.id === pinnedId);
      if (idx > 0) {
        const [chosen] = filtered.splice(idx, 1);
        filtered.unshift(chosen);
      }
    }
    return filtered;
  }, [activePool, exploreTag, feedTag, pinnedId, prefs.ageMax, prefs.ageMin, prefs.ageOnlyInRange, prefs.cityFilter, prefs.hasBioOnly, prefs.sortOrder]);

  const topCard = visibleMembers[0] ?? null;
  const nextCard = visibleMembers[1] ?? null;
  const upcomingCards = visibleMembers.slice(1, 5);

  useEffect(() => {
    setCardSlide(0);
    setDetailsOpen(false);
  }, [topCard?.id]);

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
          .insert({ from_user: user.id, to_user: person.id, is_priority: priorityLabel === 'Priority like' });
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
    if (viewMode !== 'deck' || loading || !topCard || reportingPerson || blockingPerson || impressionPerson || prefsOpen) {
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
  }, [blockingPerson, impressionPerson, like, loading, pass, prefsOpen, reportingPerson, rewindLastPass, sessionPassHistory.length, topCard, viewMode]);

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
      exploreTag
  );
  const zodiacBadge = topCard?.profile_extras?.zodiac || '';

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
                onClick={() => void load()}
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
                    onClick={() => {
                      setFeedTag('foryou');
                      setViewMode('deck');
                    }}
                  >
                    For You
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'doubledate'}
                    className={`swipe-mode-pill${viewMode === 'deck' && feedTag === 'doubledate' ? ' active' : ''}`}
                    onClick={() => {
                      setFeedTag('doubledate');
                      setViewMode('deck');
                    }}
                  >
                    Double Date
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'hangouts'}
                    className={`swipe-mode-pill${viewMode === 'deck' && feedTag === 'hangouts' ? ' active' : ''}`}
                    onClick={() => setHangoutsOpen(true)}
                  >
                    Group Hangouts
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'music'}
                    className={`swipe-mode-pill${viewMode === 'deck' && feedTag === 'music' ? ' active' : ''}`}
                    onClick={() => {
                      setFeedTag('music');
                      setViewMode('deck');
                    }}
                  >
                    Music
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'astrology'}
                    className={`swipe-mode-pill${viewMode === 'deck' && feedTag === 'astrology' ? ' active' : ''}`}
                    onClick={() => {
                      setFeedTag('astrology');
                      setViewMode('deck');
                    }}
                  >
                    Astrology
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'deck' && feedTag === 'recent'}
                    className={`swipe-mode-pill${viewMode === 'deck' && feedTag === 'recent' ? ' active' : ''}`}
                    onClick={() => {
                      setFeedTag('recent');
                      setViewMode('deck');
                    }}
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
                    Grid · {visibleMembers.length}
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

        {notice && !matchedChat && (
          <p className="banner-notice" role="status">
            {notice}
          </p>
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
                ? 'Adjust your preferences to see more profiles.'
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
                    setFeedTag('foryou');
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
          <div className={upcomingCards.length ? 'swipe-stage-layout' : 'swipe-stage-layout single-column'}>
            <div className="swipe-deck-column">
              <div className="swipe-card-stack">
                {nextCard && nextCard.avatar_url && !brokenImages[nextCard.id] && (
                  <div className="swipe-card-behind" aria-hidden="true">
                    <img src={nextCard.avatar_url} alt="" referrerPolicy="no-referrer" />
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
                          <img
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
                          <img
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
                  ) : topCard.avatar_url && !brokenImages[topCard.id] ? (
                    <img
                      src={topCard.avatar_url}
                      alt={`${topCard.display_name} portrait`}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages(current => ({ ...current, [topCard.id]: true }))
                      }
                    />
                  ) : (
                    <span className="swipe-card-monogram">
                      {topCard.display_name.slice(0, 1).toUpperCase()}
                    </span>
                  )}

                  <div className="swipe-card-bars" aria-hidden="true">
                    <span className={cardSlide === 0 ? 'active' : ''} />
                    <span className={cardSlide === 1 ? 'active' : ''} />
                    <span className={cardSlide === 2 ? 'active' : ''} />
                  </div>

                  <div className="swipe-card-tap-zones" aria-label="Cycle profile highlights">
                    <button
                      type="button"
                      aria-label="Previous highlight"
                      onClick={() => setCardSlide(prev => (prev === 0 ? 0 : ((prev - 1) as 0 | 1 | 2)))}
                    />
                    <button
                      type="button"
                      aria-label="Next highlight"
                      onClick={() => setCardSlide(prev => ((prev + 1) % 3) as 0 | 1 | 2)}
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
                          ✨ Astrology Mode · {zodiacBadge}
                        </span>
                      ) : feedTag === 'music' ? (
                        <span className="double-date-banner-pill" style={{ borderColor: '#4ade80', color: '#bbf7d0', background: 'rgba(20,83,45,0.55)' }}>
                          🎵 Music Mode · Soul &amp; Live Jazz
                        </span>
                      ) : (
                        <div className="swipe-status-pill">
                          <span className="swipe-active-dot" aria-hidden="true" />
                          <span>{topCard.last_active_at && Date.now() - new Date(topCard.last_active_at).getTime() <= 15 * 60 * 1000 ? 'Active Now' : 'Recently Active'}</span>
                        </div>
                      )}

                      <div className="swipe-name-row">
                        <div className="swipe-name-title">
                          <h2 className="tabular-nums">
                            {feedTag === 'doubledate' && nextCard
                              ? `${topCard.display_name.split(' ')[0]} ${topCard.age} & ${nextCard.display_name.split(' ')[0]} ${nextCard.age}`
                              : `${topCard.display_name} ${topCard.age}`}
                          </h2>
                          <VerifiedBadge />
                        </div>
                        <button
                          type="button"
                          className="swipe-info-btn"
                          aria-label={detailsOpen ? 'Hide profile details' : 'Show profile details'}
                          aria-expanded={detailsOpen}
                          onClick={() => setDetailsOpen(current => !current)}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6">
                            {detailsOpen ? (
                              <path d="M6 9l6 6 6-6" />
                            ) : (
                              <path d="M12 19V5M5 12l7-7 7 7" />
                            )}
                          </svg>
                        </button>
                      </div>

                      {detailsOpen ? (
                        <div className="swipe-details-sheet">
                          <p>{topCard.bio || 'Still writing their introduction.'}</p>
                          <div className="swipe-details-actions">
                            <button type="button" onClick={() => setReportingPerson(topCard)}>
                              Report member
                            </button>
                            <button type="button" onClick={() => setBlockingPerson(topCard)}>
                              Block member
                            </button>
                          </div>
                        </div>
                      ) : feedTag === 'doubledate' && nextCard ? (
                        <>
                          <div className="double-date-quote">
                            “We’re down for cocktail bar, chill drinks, happy hour, rooftop drinks &amp; trivia night in {topCard.city}.”
                          </div>
                          <div className="swipe-card-chips">
                            <span className="swipe-card-chip accent">{topCard.city}</span>
                            <span className="swipe-card-chip">Double Date</span>
                          </div>
                        </>
                      ) : cardSlide === 0 ? (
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
                              {topCard.interested_in?.[0]
                                ? `Interested in ${topCard.interested_in[0]}`
                                : 'Mutual connection'}
                            </p>
                          </div>
                          <div className="swipe-card-chips">
                            <span className="swipe-card-chip accent">{topCard.city}</span>
                            {topCard.distance_km != null && (
                              <span className="swipe-card-chip tabular-nums">
                                {(() => {
                                  const distance = settings.distanceUnit === 'mi'
                                    ? topCard.distance_km! * 0.621371
                                    : topCard.distance_km!;
                                  return distance < 1 ? '<1' : String(Math.round(distance));
                                })()} {settings.distanceUnit} away
                              </span>
                            )}
                            {feedTag === 'astrology' && zodiacBadge && (
                              <span className="swipe-card-chip">{zodiacBadge}</span>
                            )}
                            {feedTag === 'music' && topCard.profile_extras?.listening && (
                              <span className="swipe-card-chip">{topCard.profile_extras.listening}</span>
                            )}
                            {(topCard.interests ?? []).slice(0, 3).map(interest => (
                              <span key={interest} className="swipe-card-chip">{interest}</span>
                            ))}
                            <button
                              type="button"
                              className="swipe-card-chip"
                              style={{ border: 0, cursor: 'pointer' }}
                              onClick={() => setPhotoPromptOpen(true)}
                            >
                              + Photo Prompt
                            </button>
                          </div>
                        </>
                      ) : cardSlide === 1 ? (
                        <>
                          <div className="swipe-section-block">
                            <span className="swipe-section-kicker">Basics &amp; Lifestyle</span>
                          </div>
                          <div className="swipe-card-chips">
                            {topCard.profile_extras?.zodiac && <span className="swipe-card-chip">{topCard.profile_extras.zodiac}</span>}
                            {topCard.profile_extras?.listening && <span className="swipe-card-chip accent">{topCard.profile_extras.listening}</span>}
                            {topCard.profile_extras?.topArtists && <span className="swipe-card-chip">{topCard.profile_extras.topArtists}</span>}
                            {(topCard.interests ?? []).map(interest => <span key={interest} className="swipe-card-chip">{interest}</span>)}
                            {!topCard.profile_extras?.zodiac && !topCard.profile_extras?.listening && !topCard.profile_extras?.topArtists && !(topCard.interests?.length) && (
                              <span className="swipe-card-chip">Still adding profile details</span>
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="swipe-details-sheet" style={{ marginTop: 8 }}>
                          <p>{topCard.bio || 'Still writing their introduction.'}</p>
                          <div className="swipe-details-actions">
                            <button type="button" onClick={() => setReportingPerson(topCard)}>
                              Report member
                            </button>
                            <button type="button" onClick={() => setBlockingPerson(topCard)}>
                              Block member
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

            {upcomingCards.length > 0 && (
              <aside className="deck-queue" aria-label="Upcoming profiles">
                <div className="deck-queue-head">
                  <h3>Up next</h3>
                  <span className="tabular-nums">{visibleMembers.length - 1}</span>
                </div>
                <div className="deck-queue-list">
                  {upcomingCards.map(person => (
                    <button
                      key={person.id}
                      type="button"
                      className="deck-queue-item"
                      onClick={() => {
                        setPinnedId(person.id);
                        setDetailsOpen(false);
                      }}
                    >
                      <div className="deck-queue-thumb">
                        {person.avatar_url && !brokenImages[person.id] ? (
                          <img
                            src={person.avatar_url}
                            alt=""
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages(current => ({ ...current, [person.id]: true }))
                            }
                          />
                        ) : (
                          <span>{person.display_name.slice(0, 1).toUpperCase()}</span>
                        )}
                      </div>
                      <div className="deck-queue-meta">
                        <strong className="tabular-nums">
                          {person.display_name}, {person.age}
                        </strong>
                        <span>{person.city}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </aside>
            )}
          </div>
        ) : (
          <div className="member-grid">
            {visibleMembers.map(person => (
              <article className="member-card" key={person.id}>
                <div className="member-photo">
                  {person.avatar_url && !brokenImages[person.id] ? (
                    <img
                      src={person.avatar_url}
                      alt={`${person.display_name} portrait`}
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
                      {person.display_name}, {person.age}
                    </h2>
                    <div className="member-meta-line">
                      <span>{person.city}</span>
                      <span aria-hidden="true"> · </span>
                      <span>Mutual preferences</span>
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
                        onClick={() => setReportingPerson(person)}
                      >
                        Report
                      </button>
                      <button
                        type="button"
                        className="btn-text-action"
                        onClick={() => setBlockingPerson(person)}
                      >
                        Block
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
            ))}
          </div>
        )}

        {impressionPerson && (
          <div className="impression-backdrop" role="dialog" aria-modal="true" aria-label="First Impression">
            <div className="impression-inner">
              <div className="impression-top">
                <div>
                  <span className="impression-count-pill tabular-nums">
                    ✈ {impressionsLeft} First Impressions left · {5 - impressionsLeft}/5 used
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
                  <img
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
              setFeedTag('foryou');
              setPrefsOpen(false);
            }}
            onClose={() => setPrefsOpen(false)}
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
              setHangoutEvents(current => [...current, data as HangoutEvent].sort((a,b) => a.starts_at.localeCompare(b.starts_at)));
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
                  void load();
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
