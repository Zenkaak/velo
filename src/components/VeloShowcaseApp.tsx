'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image, { type StaticImageData } from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import PreferencesSheet from '@/components/PreferencesSheet';
import SettingsView from '@/components/SettingsView';
import {
  BoostSheet,
  FriendsSheet,
  GroupHangoutsSheet,
  PhotoPromptSheet,
} from '@/components/SwipeExtrasModals';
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
import amaraPortrait from '@/assets/images/member_amara_portrait_1796375633273.jpg';
import ethanPortrait from '@/assets/images/member_ethan_portrait_1796375633938.jpg';
import zuriPortrait from '@/assets/images/member_zuri_portrait_1796375634573.jpg';
import heroPortrait from '@/assets/images/hero_editorial_portrait_1796375634119.jpg';
import couplePortrait from '@/assets/images/auth_editorial_couple_1796375634920.jpg';

type TabKey = 'swipe' | 'explore' | 'likes' | 'chat' | 'profile';
type ExploreCategoryId =
  | 'coffee'
  | 'datenight'
  | 'longterm'
  | 'commitment'
  | 'spontaneous'
  | 'outdoors';

type ShowcaseProfile = {
  id: string;
  name: string;
  age: number;
  city: string;
  distanceMiles: number;
  zodiac: string;
  lookingFor: string;
  chips: string[];
  lifestyle: string[];
  bio: string;
  image: StaticImageData;
  category: ExploreCategoryId;
  likedYou?: boolean;
};

const SHOWCASE_PROFILES: ShowcaseProfile[] = [
  {
    id: 'amara',
    name: 'Amara',
    age: 26,
    city: 'Nairobi',
    distanceMiles: 4,
    zodiac: 'Scorpio ♏',
    lookingFor: 'Long-term partner',
    chips: ['Nairobi', 'Soul music', 'Art Galleries', 'Travel'],
    lifestyle: ['Non-smoker', 'Socially', 'Big time texter', 'In College'],
    bio: 'Contemporary art curator who values warmth, curiosity, and unhurried Sunday mornings.',
    image: amaraPortrait,
    category: 'longterm',
    likedYou: true,
  },
  {
    id: 'zuri',
    name: 'Zuri',
    age: 25,
    city: 'Kisumu',
    distanceMiles: 12,
    zodiac: 'Leo ♌',
    lookingFor: 'Spontaneous dates & deep talks',
    chips: ['Kisumu', 'Foodie', 'Vinyl Records', 'Road Trips'],
    lifestyle: ['Dog', 'Often', 'Quality time', 'Non-smoker'],
    bio: 'Vinyl collector and foodie ready to skip small talk and actually meet someone genuine.',
    image: zuriPortrait,
    category: 'datenight',
    likedYou: true,
  },
  {
    id: 'ethan',
    name: 'Ethan',
    age: 29,
    city: 'Mombasa',
    distanceMiles: 9,
    zodiac: 'Libra ♎',
    lookingFor: 'Serious commitment',
    chips: ['Mombasa', 'Architecture', 'Coastal Food', 'Cinema'],
    lifestyle: ['Non-smoker', 'Never', 'Thoughtful gestures', 'Bachelors'],
    bio: 'Coastal architect who loves ocean air, good design, and cooking dinner from scratch.',
    image: ethanPortrait,
    category: 'commitment',
    likedYou: true,
  },
  {
    id: 'nadia',
    name: 'Nadia',
    age: 24,
    city: 'Nairobi',
    distanceMiles: 6,
    zodiac: 'Pisces ♓',
    lookingFor: 'Coffee dates & creative energy',
    chips: ['Nairobi', 'Coffee', 'Photography', 'Pilates'],
    lifestyle: ['Cat', 'Socially', 'Big time texter', 'Everyday'],
    bio: 'Editorial photographer always looking for great espresso spots and honest conversation.',
    image: heroPortrait,
    category: 'coffee',
    likedYou: false,
  },
  {
    id: 'claire',
    name: 'Claire & Sam',
    age: 27,
    city: 'Westlands',
    distanceMiles: 7,
    zodiac: 'Aries ♈',
    lookingFor: 'Date Night',
    chips: ['Westlands', 'Bistro Nights', 'Live Jazz'],
    lifestyle: ['Bird', 'Socially', 'Better in person'],
    bio: 'Big believer in first-date chemistry over endless texting—say hello if you love jazz.',
    image: couplePortrait,
    category: 'spontaneous',
    likedYou: false,
  },
];

const EXPLORE_CARDS: Array<{
  id: ExploreCategoryId;
  title: string;
  count: string;
}> = [
  { id: 'coffee', title: 'Coffee Date', count: '76' },
  { id: 'datenight', title: 'Date Night', count: '139' },
  { id: 'longterm', title: 'Long-term partner', count: '1K' },
  { id: 'commitment', title: 'Serious commitment', count: '366' },
  { id: 'spontaneous', title: 'Spontaneous', count: '214' },
  { id: 'outdoors', title: 'Nature & Outdoors', count: '482' },
];

function VerifiedIcon({ size = 20 }: { size?: number }) {
  return (
    <span className="swipe-verified" aria-label="Verified profile">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2l2.4 2.1 3.1-.4.9 3 2.7 1.6-.6 3.1 1.6 2.7-2.1 2.4.4 3.1-3 .9-1.6 2.7-3.1-.6-2.7 1.6-2.4-2.1-3.1.4-.9-3-2.7-1.6.6-3.1L2 12l2.1-2.4-.4-3.1 3-.9 1.6-2.7 3.1.6L12 2zm-1.1 13.4l5.2-5.2-1.4-1.4-3.8 3.8-1.8-1.8-1.4 1.4 3.2 3.2z" />
      </svg>
    </span>
  );
}

function ExploreCardArt({ id }: { id: ExploreCategoryId }) {
  if (id === 'coffee') {
    return (
      <svg width="78" height="78" viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <ellipse cx="38" cy="59" rx="26" ry="8" fill="#fb7185" />
        <path d="M53 34h7c4.5 0 8 3.2 8 7.2S64.5 48.5 60 48.5h-7" stroke="#e11d48" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M18 28h38v16c0 9.5-8.2 16-19 16s-19-6.5-19-16V28Z" fill="#e11d48" />
        <ellipse cx="37" cy="28" rx="19" ry="5.5" fill="#fda4af" />
        <ellipse cx="37" cy="28.5" rx="14" ry="3.5" fill="#7f1d1d" />
      </svg>
    );
  }
  if (id === 'datenight') {
    return (
      <svg width="78" height="78" viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <ellipse cx="40" cy="65" rx="15" ry="4.5" fill="#f43f5e" />
        <rect x="37.5" y="42" width="5" height="22" rx="2.5" fill="#fb7185" />
        <path d="M19 18h42l-3.5 14c-2 7.8-8.8 13-17.5 13s-15.5-5.2-17.5-13L19 18Z" fill="#f43f5e" />
        <ellipse cx="40" cy="18" rx="21" ry="5.5" fill="#fda4af" />
      </svg>
    );
  }
  if (id === 'longterm') {
    return (
      <svg width="78" height="78" viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <path d="M40 40v30" stroke="#16a34a" strokeWidth="5" strokeLinecap="round" />
        <path d="M40 56c-8-1-14-6-15-13 7 1 12 5 15 13Z" fill="#22c55e" />
        <path d="M40 12c8 5 13 11 13 19 0 8-5.5 14-13 14s-13-6-13-14c0-8 5-14 13-19Z" fill="#e11d48" />
        <path d="M32 21c3 4 5 9 5 16" stroke="#fda4af" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === 'commitment') {
    return (
      <svg width="78" height="78" viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="40" cy="48" r="19" stroke="#f43f5e" strokeWidth="6.5" />
        <polygon points="28,15 52,15 58,24 40,33 22,24" fill="#f472b6" stroke="#db2777" strokeWidth="2" />
      </svg>
    );
  }
  if (id === 'spontaneous') {
    return (
      <svg width="78" height="78" viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <g transform="rotate(-10 40 40)">
          <rect x="17" y="17" width="46" height="46" rx="12" fill="#ef4444" />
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
      <path d="M12 62 32 26l14 22 10-14 14 28H12Z" fill="#16a34a" />
      <circle cx="56" cy="22" r="8" fill="#fbbf24" />
    </svg>
  );
}

function BottomTabIcon({ name, filled = false }: { name: TabKey; filled?: boolean }) {
  const props = {
    width: 22,
    height: 22,
    viewBox: '0 0 24 24',
    fill: filled ? 'currentColor' : 'none',
    stroke: 'currentColor',
    strokeWidth: filled ? 1.5 : 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (name === 'swipe') {
    return (
      <svg {...props}>
        <path d="M12.3 2.2c.8 3.6-1.5 5.4-3.4 7.1A5.9 5.9 0 0 0 6.5 14a5.5 5.5 0 1 0 11 0c0-3.3-2-5.9-4.1-8.3-.4-.5-.8-1.9-1.1-3.5z" />
      </svg>
    );
  }
  if (name === 'explore') {
    return (
      <svg {...props}>
        <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
        <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
        <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
        <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
      </svg>
    );
  }
  if (name === 'likes') {
    return (
      <svg {...props}>
        <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
      </svg>
    );
  }
  if (name === 'chat') {
    return (
      <svg {...props}>
        <path d="M21 14.5a2.5 2.5 0 0 1-2.5 2.5H8l-5 4V5.5A2.5 2.5 0 0 1 5.5 3h13A2.5 2.5 0 0 1 21 5.5z" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </svg>
  );
}

export default function VeloShowcaseApp() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabKey>('swipe');
  const [feedMode, setFeedMode] = useState<
    'foryou' | 'doubledate' | 'hangouts' | 'music' | 'astrology' | 'active'
  >('foryou');
  const [exploreFilter, setExploreFilter] = useState<ExploreCategoryId | null>(null);
  const [decidedIds, setDecidedIds] = useState<string[]>([]);
  const [passHistory, setPassHistory] = useState<string[]>([]);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [likesFilter, setLikesFilter] = useState<'yourtype' | 'all' | 'recent' | 'distance' | 'online'>('yourtype');
  const [cardSlide, setCardSlide] = useState<0 | 1 | 2>(0);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const [prefs, setPrefs] = useState<VeloPrefsState>(DEFAULT_PREFS);
  const [extras, setExtras] = useState<VeloProfileExtras>(DEFAULT_PROFILE_EXTRAS);
  const [settings, setSettings] = useState<VeloSettingsState>(DEFAULT_SETTINGS);
  const [friends, setFriends] = useState<VeloFriend[]>([]);
  const [chatSearch, setChatSearch] = useState('');

  useEffect(() => {
    setPrefs(readLocalState(PREFS_STORAGE_KEY, DEFAULT_PREFS));
    setExtras(readLocalState(PROFILE_EXTRAS_KEY, DEFAULT_PROFILE_EXTRAS));
    setSettings(readLocalState(SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS));
    setFriends(readLocalArray<VeloFriend>(FRIENDS_STORAGE_KEY, []));
  }, []);

  const [prefsOpen, setPrefsOpen] = useState(false);
  const [hangoutsOpen, setHangoutsOpen] = useState(false);
  const [hangoutTopic, setHangoutTopic] = useState('Trivia Night');
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [photoPromptOpen, setPhotoPromptOpen] = useState(false);
  const [boostOpen, setBoostOpen] = useState(false);
  const [boostActive, setBoostActive] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [impressionsLeft, setImpressionsLeft] = useState(5);
  const [impressionTarget, setImpressionTarget] = useState<ShowcaseProfile | null>(null);
  const [impressionText, setImpressionText] = useState('');
  const [profileSubView, setProfileSubView] = useState<'main' | 'settings'>('main');
  const [editingInterest, setEditingInterest] = useState<{
    key: keyof VeloProfileExtras;
    label: string;
    value: string;
  } | null>(null);
  const [toast, setToast] = useState('');
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const pointerStartX = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    void createClient()
      .auth.getSession()
      .then(({ data: { session } }) => {
        if (active && session?.user) {
          router.replace('/discover');
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [router]);

  const swipePool = useMemo(() => {
    let remaining = SHOWCASE_PROFILES.filter(p => !decidedIds.includes(p.id));
    if (prefs.cityFilter.trim()) {
      const q = prefs.cityFilter.trim().toLowerCase();
      remaining = remaining.filter(p => p.city.toLowerCase().includes(q));
    }
    if (prefs.distanceOnlyInRange) {
      remaining = remaining.filter(p => p.distanceMiles <= prefs.maxDistance);
    }
    if (prefs.ageOnlyInRange) {
      remaining = remaining.filter(p => p.age >= prefs.ageMin && p.age <= prefs.ageMax);
    }
    if (prefs.hasBioOnly) {
      remaining = remaining.filter(p => p.bio.trim().length > 0);
    }
    if (prefs.zodiac) {
      remaining = remaining.filter(p => p.zodiac.toLowerCase().includes(prefs.zodiac.toLowerCase()));
    }
    if (prefs.lookingForGoal) {
      remaining = remaining.filter(p =>
        p.lookingFor.toLowerCase().includes(prefs.lookingForGoal.toLowerCase())
      );
    }
    if (prefs.selectedInterests.length > 0) {
      remaining = remaining.filter(p =>
        prefs.selectedInterests.some(interest =>
          p.chips.some(chip => chip.toLowerCase().includes(interest.toLowerCase()))
        )
      );
    }
    const lifestyleFilters = [
      prefs.education,
      prefs.communicationStyle,
      prefs.loveStyle,
      prefs.pets,
      prefs.drinking,
      prefs.smoking,
      prefs.workout,
      prefs.socialMedia,
    ].filter(Boolean);
    if (lifestyleFilters.length > 0) {
      remaining = remaining.filter(p =>
        lifestyleFilters.every(val =>
          p.lifestyle.some(item => item.toLowerCase() === val.toLowerCase())
        )
      );
    }
    if (exploreFilter) {
      const cat = remaining.filter(p => p.category === exploreFilter);
      if (cat.length) remaining = cat;
    }
    if (prefs.sortOrder === 'age-youngest') remaining = [...remaining].sort((a, b) => a.age - b.age);
    if (prefs.sortOrder === 'age-oldest') remaining = [...remaining].sort((a, b) => b.age - a.age);
    if (prefs.sortOrder === 'name') remaining = [...remaining].sort((a, b) => a.name.localeCompare(b.name));
    return remaining;
  }, [
    decidedIds,
    exploreFilter,
    prefs.ageMax,
    prefs.ageMin,
    prefs.ageOnlyInRange,
    prefs.cityFilter,
    prefs.communicationStyle,
    prefs.distanceOnlyInRange,
    prefs.drinking,
    prefs.education,
    prefs.hasBioOnly,
    prefs.lookingForGoal,
    prefs.loveStyle,
    prefs.maxDistance,
    prefs.pets,
    prefs.selectedInterests,
    prefs.smoking,
    prefs.socialMedia,
    prefs.sortOrder,
    prefs.workout,
    prefs.zodiac,
  ]);

  const topCard = swipePool[0] ?? null;
  const nextCard = swipePool[1] ?? null;
  const upcomingCards = swipePool.slice(1, 4);

  const pendingLikes = useMemo(() => {
    const base = SHOWCASE_PROFILES.filter(
      p => p.likedYou && !matchedIds.includes(p.id) && !decidedIds.includes(p.id)
    );
    if (likesFilter === 'distance') return [...base].sort((a, b) => a.distanceMiles - b.distanceMiles);
    if (likesFilter === 'online') return [...base].sort((a, b) => b.age - a.age);
    return base;
  }, [decidedIds, likesFilter, matchedIds]);

  const matchedProfiles = useMemo(
    () => SHOWCASE_PROFILES.filter(p => matchedIds.includes(p.id)),
    [matchedIds]
  );

  const filteredMatchedProfiles = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return matchedProfiles;
    return matchedProfiles.filter(
      p => p.name.toLowerCase().includes(q) || p.city.toLowerCase().includes(q)
    );
  }, [chatSearch, matchedProfiles]);

  function actOnCard(person: ShowcaseProfile, action: 'like' | 'pass' | 'super', opener?: string) {
    setDragOffset(0);
    setDetailsOpen(false);
    setCardSlide(0);
    setDecidedIds(prev => (prev.includes(person.id) ? prev : [...prev, person.id]));
    if (action === 'pass') {
      setPassHistory(prev => [...prev, person.id]);
      setToast('');
    } else if (person.likedYou) {
      setMatchedIds(prev => (prev.includes(person.id) ? prev : [...prev, person.id]));
      setToast(
        opener
          ? `It’s a match with ${person.name}! Opener ready—create your free account to chat.`
          : `It’s a match with ${person.name}! Create a free account to message live.`
      );
    } else {
      setToast(
        action === 'super'
          ? `Priority like sent to ${person.name}. Join VELO free to save your likes.`
          : `Liked ${person.name}.`
      );
    }
  }

  function rewindLast() {
    if (!passHistory.length) return;
    const lastId = passHistory[passHistory.length - 1];
    setPassHistory(prev => prev.slice(0, -1));
    setDecidedIds(prev => prev.filter(id => id !== lastId));
    setToast('Free rewind restored the last profile.');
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

  function onPointerUp(person: ShowcaseProfile) {
    if (pointerStartX.current === null) return;
    const delta = dragOffset;
    pointerStartX.current = null;
    setIsDragging(false);
    if (delta > 80) {
      actOnCard(person, 'like');
    } else if (delta < -80) {
      actOnCard(person, 'pass');
    } else {
      setDragOffset(0);
    }
  }

  const isDarkStage = activeTab === 'swipe' && !exploreFilter;
  const darkClass = isDarkStage ? ' is-dark' : '';
  const swipeStamp = dragOffset > 40 ? 'like' : dragOffset < -40 ? 'pass' : null;
  const distanceLabel = (miles: number) =>
    settings.distanceUnit === 'km' ? `${Math.round(miles * 1.6)} km away` : `${miles} miles away`;

  return (
    <div className={`member-shell${darkClass}`}>
      <header className={`member-topbar${darkClass}`}>
        <div className="member-topbar-inner">
          <Link className="brand" href="/">
            VELO<span>.</span>
          </Link>
          <nav className="member-links" aria-label="Main navigation">
            {(
              [
                { key: 'swipe', label: 'Swipe' },
                { key: 'explore', label: 'Explore' },
                { key: 'likes', label: 'Likes', badge: pendingLikes.length },
                { key: 'chat', label: 'Chat', badge: matchedProfiles.length },
                { key: 'profile', label: 'Profile' },
              ] as Array<{ key: TabKey; label: string; badge?: number }>
            ).map(item => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveTab(item.key);
                  if (item.key !== 'swipe') setExploreFilter(null);
                  setProfileSubView('main');
                }}
                className={activeTab === item.key ? 'member-link active' : 'member-link'}
                style={{ background: 'transparent', borderTop: 0, borderLeft: 0, borderRight: 0, cursor: 'pointer' }}
              >
                {item.label}
                {item.badge && item.badge > 0 ? (
                  <span className="nav-count tabular-nums">{item.badge}</span>
                ) : null}
              </button>
            ))}
          </nav>
          <Link className="site-cta" href="/auth">
            Join free ↗
          </Link>
        </div>
      </header>

      {activeTab === 'swipe' ? (
        <main className="swipe-main">
          {exploreFilter ? (
            <div className="explore-deck-bar">
              <button
                type="button"
                className="explore-deck-close"
                onClick={() => {
                  setExploreFilter(null);
                  setActiveTab('explore');
                }}
              >
                <span aria-hidden="true">×</span>
                <span>{EXPLORE_CARDS.find(c => c.id === exploreFilter)?.title ?? 'Explore'}</span>
              </button>
              <div className="swipe-topbar-actions">
                <button
                  type="button"
                  className="swipe-boost-btn"
                  aria-label="Boost profile spotlight"
                  onClick={() => setBoostOpen(true)}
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
              </button>
              <div className="swipe-mode-pills" role="tablist" aria-label="Discovery feeds">
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedMode === 'foryou'}
                  className={`swipe-mode-pill${feedMode === 'foryou' ? ' active' : ''}`}
                  onClick={() => setFeedMode('foryou')}
                >
                  For You
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedMode === 'doubledate'}
                  className={`swipe-mode-pill${feedMode === 'doubledate' ? ' active' : ''}`}
                  onClick={() => setFeedMode('doubledate')}
                >
                  Double Date
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedMode === 'hangouts'}
                  className={`swipe-mode-pill${feedMode === 'hangouts' ? ' active' : ''}`}
                  onClick={() => setHangoutsOpen(true)}
                >
                  Group Hangouts
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedMode === 'music'}
                  className={`swipe-mode-pill${feedMode === 'music' ? ' active' : ''}`}
                  onClick={() => setFeedMode('music')}
                >
                  Music
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedMode === 'astrology'}
                  className={`swipe-mode-pill${feedMode === 'astrology' ? ' active' : ''}`}
                  onClick={() => setFeedMode('astrology')}
                >
                  Astrology
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedMode === 'active'}
                  className={`swipe-mode-pill${feedMode === 'active' ? ' active' : ''}`}
                  onClick={() => setFeedMode('active')}
                >
                  <span className="swipe-pill-dot" aria-hidden="true" />
                  Active Now
                </button>
              </div>
              <button
                type="button"
                className="swipe-boost-btn"
                aria-label="Boost profile spotlight"
                onClick={() => setBoostOpen(true)}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
                </svg>
              </button>
            </div>
          )}

          {toast && (
            <div className="match-celebration-banner" role="status" style={{ marginBottom: 10 }}>
              <div>
                <strong>{toast}</strong>
              </div>
              <Link className="btn-light" href="/auth">
                Join free ↗
              </Link>
            </div>
          )}

          {topCard ? (
            <div className={upcomingCards.length ? 'swipe-stage-layout' : 'swipe-stage-layout single-column'}>
              <div className="swipe-deck-column">
                <div className="swipe-card-stack">
                  {nextCard && (
                    <div className="swipe-card-behind" aria-hidden="true">
                      <Image src={nextCard.image} alt="" fill sizes="420px" style={{ objectFit: 'cover', objectPosition: 'center 20%' }} />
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
                    {feedMode === 'doubledate' && nextCard ? (
                      <div className="double-date-split">
                        <div className="double-date-pane">
                          <Image src={topCard.image} alt={topCard.name} fill sizes="210px" draggable={false} />
                        </div>
                        <div className="double-date-pane">
                          <Image src={nextCard.image} alt={nextCard.name} fill sizes="210px" draggable={false} />
                        </div>
                      </div>
                    ) : (
                      <Image
                        src={topCard.image}
                        alt={`${topCard.name}, ${topCard.age}`}
                        fill
                        priority
                        draggable={false}
                        sizes="(max-width: 720px) 100vw, 420px"
                        style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                      />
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

                    {swipeStamp === 'like' && <span className="swipe-stamp swipe-stamp-like">LIKE</span>}
                    {swipeStamp === 'pass' && <span className="swipe-stamp swipe-stamp-pass">NOPE</span>}

                    <div className="swipe-card-scrim" />

                    <div className="swipe-card-bottom">
                      <div className="swipe-card-overlay">
                        {feedMode === 'doubledate' && nextCard ? (
                          <span className="double-date-banner-pill">🥂 Double Date · Match with pairs</span>
                        ) : feedMode === 'hangouts' ? (
                          <span
                            className="double-date-banner-pill"
                            style={{ borderColor: '#1ee598', color: '#6ee7b7', background: 'rgba(6,46,33,0.75)' }}
                          >
                            🌿 Group Hangouts · {hangoutTopic}
                          </span>
                        ) : feedMode === 'astrology' ? (
                          <span
                            className="double-date-banner-pill"
                            style={{ borderColor: '#c084fc', color: '#e9d5ff', background: 'rgba(88,28,135,0.55)' }}
                          >
                            ✨ Astrology Mode · {topCard.zodiac}
                          </span>
                        ) : feedMode === 'music' ? (
                          <span
                            className="double-date-banner-pill"
                            style={{ borderColor: '#4ade80', color: '#bbf7d0', background: 'rgba(20,83,45,0.55)' }}
                          >
                            🎵 Music Mode · {topCard.chips[1] || 'Soul music'}
                          </span>
                        ) : (
                          <div className="swipe-status-pill">
                            <span className="swipe-active-dot" aria-hidden="true" />
                            <span>Recently Active</span>
                          </div>
                        )}

                        <div className="swipe-name-row">
                          <div className="swipe-name-title">
                            <h2 className="tabular-nums">
                              {feedMode === 'doubledate' && nextCard
                                ? `${topCard.name} ${topCard.age} & ${nextCard.name} ${nextCard.age}`
                                : `${topCard.name} ${topCard.age}`}
                            </h2>
                            <VerifiedIcon />
                          </div>
                          <button
                            type="button"
                            className="swipe-info-btn"
                            aria-label={detailsOpen ? 'Hide details' : 'Show details'}
                            onClick={() => setDetailsOpen(current => !current)}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6">
                              {detailsOpen ? <path d="M6 9l6 6 6-6" /> : <path d="M12 19V5M5 12l7-7 7 7" />}
                            </svg>
                          </button>
                        </div>

                        {detailsOpen || cardSlide === 2 ? (
                          <div className="swipe-details-sheet" style={{ marginTop: 8 }}>
                            <p>{topCard.bio}</p>
                            <div className="swipe-details-actions">
                              <Link href="/auth" style={{ color: '#fda4af', fontWeight: 700, fontSize: 12 }}>
                                Join VELO free to connect →
                              </Link>
                            </div>
                          </div>
                        ) : feedMode === 'doubledate' && nextCard ? (
                          <>
                            <div className="double-date-quote">
                              “We’re down for cocktail bar, chill drinks, happy hour, rooftop drinks &amp; trivia night in {topCard.city}.”
                            </div>
                            <div className="swipe-card-chips">
                              <span className="swipe-card-chip accent">{topCard.city}</span>
                              <span className="swipe-card-chip">Try Double Date</span>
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
                              <p className="swipe-section-value">{topCard.lookingFor}</p>
                            </div>
                            <div className="swipe-card-chips">
                              <span className="swipe-card-chip accent">{topCard.city}</span>
                              <span className="swipe-card-chip tabular-nums">{distanceLabel(topCard.distanceMiles)}</span>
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
                        ) : (
                          <>
                            <div className="swipe-section-block">
                              <span className="swipe-section-kicker">Basics &amp; Lifestyle</span>
                            </div>
                            <div className="swipe-card-chips">
                              <span className="swipe-card-chip">{topCard.zodiac}</span>
                              {topCard.lifestyle.map(item => (
                                <span key={item} className="swipe-card-chip">
                                  {item}
                                </span>
                              ))}
                              {topCard.chips.map((chip, idx) => (
                                <span key={chip} className={idx === 1 ? 'swipe-card-chip accent' : 'swipe-card-chip'}>
                                  {chip}
                                </span>
                              ))}
                            </div>
                          </>
                        )}
                      </div>

                      <div className={`swipe-action-dock${exploreFilter ? ' light-dock' : ''}`} aria-label="Profile decisions">
                        <button
                          type="button"
                          className="dock-btn dock-btn-sm dock-btn-rewind"
                          onClick={rewindLast}
                          disabled={!passHistory.length}
                          aria-label="Free rewind"
                        >
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                            <path d="M3 7v6h6" />
                            <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          className="dock-btn dock-btn-lg dock-btn-pass"
                          onClick={() => actOnCard(topCard, 'pass')}
                          aria-label={`Pass on ${topCard.name}`}
                        >
                          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8">
                            <path d="M18 6 6 18M6 6l12 12" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          className="dock-btn dock-btn-sm dock-btn-super"
                          onClick={() => actOnCard(topCard, 'super')}
                          aria-label={`Priority like ${topCard.name}`}
                        >
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                            <path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          className="dock-btn dock-btn-lg dock-btn-like"
                          onClick={() => actOnCard(topCard, 'like')}
                          aria-label={`Like ${topCard.name}`}
                        >
                          <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          className="dock-btn dock-btn-sm dock-btn-impression"
                          onClick={() => {
                            setImpressionTarget(topCard);
                            setImpressionText('');
                          }}
                          aria-label={`First Impression to ${topCard.name}`}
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
                <aside className="deck-queue" aria-label="Up next">
                  <div className="deck-queue-head">
                    <h3>Up next</h3>
                    <span className="tabular-nums">{swipePool.length - 1}</span>
                  </div>
                  <div className="deck-queue-list">
                    {upcomingCards.map(person => (
                      <div key={person.id} className="deck-queue-item" style={{ cursor: 'default' }}>
                        <div className="deck-queue-thumb" style={{ position: 'relative' }}>
                          <Image src={person.image} alt="" fill sizes="48px" style={{ objectFit: 'cover', objectPosition: 'center 20%' }} />
                        </div>
                        <div className="deck-queue-meta">
                          <strong className="tabular-nums">
                            {person.name}, {person.age}
                          </strong>
                          <span>{person.city}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <Link className="btn-primary" style={{ width: '100%' }} href="/auth">
                      Join VELO free ↗
                    </Link>
                  </div>
                </aside>
              )}
            </div>
          ) : (
            <div className="empty-state">
              <h2>Ready for real local matches?</h2>
              <p>Create your free VELO profile to discover verified members near you with zero paywalls.</p>
              <div className="card-action-row" style={{ justifyContent: 'center' }}>
                <button type="button" className="btn-secondary" onClick={() => setDecidedIds([])}>
                  Reset stack
                </button>
                <Link className="btn-primary" href="/auth">
                  Create free account ↗
                </Link>
              </div>
            </div>
          )}
        </main>
      ) : activeTab === 'explore' ? (
        <main className="page-main page-main-narrow">
          <div className="explore-header">
            <h1>Explore</h1>
            <p>Find people with similar relationship goals</p>
          </div>
          <div className="explore-grid">
            {EXPLORE_CARDS.map(card => (
              <button
                key={card.id}
                type="button"
                className="explore-tile"
                onClick={() => {
                  setExploreFilter(card.id);
                  setDecidedIds([]);
                  setActiveTab('swipe');
                }}
              >
                <div className="explore-tile-art">
                  <ExploreCardArt id={card.id} />
                </div>
                <div className="explore-tile-foot">
                  <strong>{card.title}</strong>
                  <span className="explore-tile-count tabular-nums">{card.count}</span>
                </div>
              </button>
            ))}
          </div>
        </main>
      ) : activeTab === 'likes' ? (
        <main className="page-main page-main-narrow">
          <div className="page-header" style={{ borderBottom: 0, paddingBottom: 4, marginBottom: 12 }}>
            <div className="likes-title-row">
              <h1>Likes</h1>
              <span className="likes-count-pill tabular-nums">{pendingLikes.length}</span>
            </div>
          </div>

          <div className="likes-filter-row" role="tablist">
            {(
              [
                { key: 'yourtype', label: 'Your Type' },
                { key: 'all', label: `All Likes · ${pendingLikes.length}` },
                { key: 'recent', label: 'Most Recent' },
                { key: 'distance', label: 'Distance' },
                { key: 'online', label: 'Last Online' },
              ] as const
            ).map(item => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={likesFilter === item.key}
                className={likesFilter === item.key ? 'likes-filter-pill active' : 'likes-filter-pill'}
                onClick={() => setLikesFilter(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>

          {pendingLikes.length > 0 ? (
            <>
              <div className="likes-grid">
                {pendingLikes.map(person => (
                  <article key={person.id} className="likes-portrait-card">
                    <Image
                      src={person.image}
                      alt={`${person.name}, ${person.age}`}
                      fill
                      sizes="(max-width: 720px) 48vw, 320px"
                      style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                    />
                    <div className="likes-portrait-scrim" />
                    <div className="likes-portrait-overlay">
                      <div className="swipe-status-pill" style={{ marginBottom: 6 }}>
                        <span className="swipe-active-dot" aria-hidden="true" />
                        <span>Recently Active</span>
                      </div>
                      <strong className="tabular-nums">
                        {person.name}, {person.age}
                      </strong>
                      <span>{person.city}</span>
                      <div className="likes-card-actions">
                        <button
                          type="button"
                          className="likes-mini-btn pass"
                          onClick={() => actOnCard(person, 'pass')}
                        >
                          ✕
                        </button>
                        <button
                          type="button"
                          className="likes-mini-btn like"
                          onClick={() => actOnCard(person, 'like')}
                        >
                          ♥ Match
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
              <div style={{ marginTop: 18 }}>
                <Link className="btn-dark-pill" href="/auth">
                  See All Your Likes Now
                </Link>
              </div>
            </>
          ) : (
            <div className="empty-state">
              <h2>You matched with everyone here</h2>
              <p>Sign up free to meet real members and see everyone who likes your profile.</p>
              <Link className="btn-dark-pill" href="/auth" style={{ maxWidth: 260, marginInline: 'auto' }}>
                Join VELO Free
              </Link>
            </div>
          )}
        </main>
      ) : activeTab === 'chat' ? (
        <main className="page-main page-main-narrow">
          <div className="page-header" style={{ borderBottom: 0, paddingBottom: 4, marginBottom: 12 }}>
            <div>
              <h1>Chat</h1>
            </div>
            <div className="matches-header-actions">
              <button
                type="button"
                className="icon-plain-btn"
                aria-label="Safety Center"
                onClick={() => setSafetyOpen(true)}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
                </svg>
              </button>
              <button
                type="button"
                className="icon-plain-btn"
                aria-label="Double Date Friends"
                onClick={() => setFriendsOpen(true)}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                </svg>
              </button>
            </div>
          </div>

          <div className="matches-search-wrap">
            <span className="matches-search-icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <circle cx="11" cy="11" r="7" />
                <path d="m21 21-4.3-4.3" />
              </svg>
            </span>
            <input
              type="search"
              aria-label="Search matches"
              className="matches-search-input"
              value={chatSearch}
              onChange={event => setChatSearch(event.target.value)}
              placeholder={`Search ${matchedProfiles.length} ${matchedProfiles.length === 1 ? 'Match' : 'Matches'}`}
            />
          </div>

          <section aria-label="New matches">
            <p className="matches-section-label">New Matches</p>
            <div className="new-matches-strip">
              <button
                type="button"
                onClick={() => setActiveTab('likes')}
                className="new-match-tile"
                style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer' }}
              >
                <div
                  className="new-match-avatar"
                  style={{
                    background: 'linear-gradient(145deg, #fde68a 0%, #f59e0b 100%)',
                    color: '#7c2d12',
                  }}
                >
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="#d97706" aria-hidden="true">
                    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                  </svg>
                </div>
                <strong className="tabular-nums">{pendingLikes.length} Likes</strong>
              </button>

              {filteredMatchedProfiles.map(person => (
                <Link key={person.id} href="/auth" className="new-match-tile">
                  <div className="new-match-avatar" style={{ position: 'relative' }}>
                    <Image src={person.image} alt={person.name} fill sizes="80px" style={{ objectFit: 'cover', objectPosition: 'center 20%' }} />
                  </div>
                  <strong>{person.name}</strong>
                </Link>
              ))}
            </div>
          </section>

          <div className="empty-state" style={{ border: 0, background: 'transparent', paddingBlock: 24 }}>
            <div style={{ margin: '0 auto 14px', width: 112, height: 112, display: 'grid', placeItems: 'center' }} aria-hidden="true">
              <svg width="108" height="108" viewBox="0 0 120 120" fill="none">
                <path d="M60 16 96 36 60 56 24 36 60 16Z" fill="#60a5fa" />
                <path d="M24 36 60 56v46L24 82V36Z" fill="#3b82f6" />
                <path d="M96 36 60 56v46l36-20V36Z" fill="#1d4ed8" />
                <path d="M60 32c1.2-1.4 3.4-1.2 4.3.3.8 1.4.2 3.2-1 4.4L60 39.5l-3.3-2.8c-1.2-1.2-1.8-3-1-4.4.9-1.5 3.1-1.7 4.3-.3Z" fill="#ffffff" />
                <path d="M36 52c.9-1 2.5-.9 3.1.2.6 1 .1 2.3-.7 3.2L36 57.4l-2.4-2c-.8-.9-1.3-2.2-.7-3.2.6-1.1 2.2-1.2 3.1-.2Z" fill="#ffffff" />
                <path d="M48 72c.9-1 2.5-.9 3.1.2.6 1 .1 2.3-.7 3.2L48 77.4l-2.4-2c-.8-.9-1.3-2.2-.7-3.2.6-1.1 2.2-1.2 3.1-.2Z" fill="#ffffff" />
                <path d="M78 58c.9-1 2.5-.9 3.1.2.6 1 .1 2.3-.7 3.2L78 63.4l-2.4-2c-.8-.9-1.3-2.2-.7-3.2.6-1.1 2.2-1.2 3.1-.2Z" fill="#ffffff" />
                <path d="M78 78c.9-1 2.5-.9 3.1.2.6 1 .1 2.3-.7 3.2L78 83.4l-2.4-2c-.8-.9-1.3-2.2-.7-3.2.6-1.1 2.2-1.2 3.1-.2Z" fill="#ffffff" />
              </svg>
            </div>
            <h2 style={{ fontSize: 24 }}>Get Swiping</h2>
            <p>
              When you match with other users they’ll appear here where you can send them a message.
            </p>
            <button
              type="button"
              className="btn-dark-pill"
              style={{ maxWidth: 240, marginInline: 'auto' }}
              onClick={() => setActiveTab('swipe')}
            >
              Start Swiping
            </button>
          </div>
        </main>
      ) : (
        <main className="page-main page-main-narrow">
          {profileSubView === 'settings' ? (
            <SettingsView
              userEmail="member@velo.app"
              city="Nairobi"
              interestedInLabel={prefs.lookingForAudience}
              prefs={prefs}
              settings={settings}
              isGuest
              onBack={() => setProfileSubView('main')}
              onEditProfile={() => router.push('/auth')}
              onOpenMode={mode => {
                setProfileSubView('main');
                setActiveTab('swipe');
                if (mode === 'hangouts') setHangoutsOpen(true);
                else setFeedMode(mode);
              }}
              onPrefsChange={next => {
                setPrefs(next);
                writeLocalState(PREFS_STORAGE_KEY, next);
              }}
              onSettingsChange={next => {
                setSettings(next);
                writeLocalState(SETTINGS_STORAGE_KEY, next);
              }}
              onLogout={() => router.push('/auth')}
            />
          ) : (
            <>
              <div className="profile-top-bar">
                <div className="profile-identity">
                  <div className="profile-avatar-ring">
                    <Image src={amaraPortrait} alt="Member preview" fill sizes="56px" style={{ objectFit: 'cover', objectPosition: 'center 20%' }} />
                  </div>
                  <div className="profile-name-cluster">
                    <div className="profile-name-line">
                      <h1>Amara, 26</h1>
                      <VerifiedIcon size={18} />
                    </div>
                    <button type="button" className="profile-preview-link" onClick={() => setActiveTab('swipe')}>
                      Preview ▸
                    </button>
                  </div>
                </div>
                <div className="matches-header-actions">
                  <button
                    type="button"
                    className="icon-circle-btn"
                    aria-label="Share VELO"
                    onClick={() => setFriendsOpen(true)}
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                      <polyline points="16 6 12 2 8 6" />
                      <line x1="12" y1="2" x2="12" y2="15" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="icon-circle-btn"
                    aria-label="Open Settings"
                    onClick={() => setProfileSubView('settings')}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="3" />
                      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1Z" />
                    </svg>
                  </button>
                </div>
              </div>

              <div className="profile-chip-rail">
                <span className="profile-chip">📍 Nairobi</span>
                <span className="profile-chip">📏 {extras.height || 'Height +'}</span>
                <span className="profile-chip">💼 {extras.jobTitle || 'Art Curator'}</span>
                <span className="profile-chip">✨ {extras.relationshipGoal}</span>
                <span className="profile-chip">💬 English, Swahili</span>
              </div>

              <section className="profile-photos-card" aria-label="My Photos">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <h2 style={{ margin: 0 }}>My Photos</h2>
                  <span className="tabular-nums" style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-muted)' }}>
                    3/6
                  </span>
                </div>
                <div className="profile-photos-grid-6">
                  <div className="profile-photo-frame">
                    <Image src={amaraPortrait} alt="Sample photo 1" fill sizes="180px" style={{ objectFit: 'cover', objectPosition: 'center 20%' }} />
                  </div>
                  <div className="profile-photo-frame">
                    <Image src={zuriPortrait} alt="Sample photo 2" fill sizes="180px" style={{ objectFit: 'cover', objectPosition: 'center 20%' }} />
                  </div>
                  <div className="profile-photo-frame">
                    <Image src={heroPortrait} alt="Sample photo 3" fill sizes="180px" style={{ objectFit: 'cover', objectPosition: 'center 20%' }} />
                  </div>
                  {[0, 1, 2].map(slot => (
                    <button
                      key={slot}
                      type="button"
                      className="profile-photo-upload-tile"
                      onClick={() => setPhotoPromptOpen(true)}
                    >
                      <span style={{ fontSize: 18 }} aria-hidden="true">
                        +
                      </span>
                      <span>Add photo</span>
                    </button>
                  ))}
                </div>
                <div className="profile-photos-foot">
                  <p>Get up to 2x more Likes with 6 pics.</p>
                  <Link
                    href="/auth"
                    className="btn-dark-pill"
                    style={{ width: 'auto', minHeight: 36, padding: '7px 18px' }}
                  >
                    Edit
                  </Link>
                </div>
              </section>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
                <h2 className="profile-section-heading" style={{ margin: 0 }}>
                  My Prompts
                </h2>
                <button
                  type="button"
                  className="btn-dark-pill"
                  style={{ width: 32, height: 32, minHeight: 32, padding: 0, borderRadius: '50%' }}
                  aria-label="Add photo prompt"
                  onClick={() => setPhotoPromptOpen(true)}
                >
                  +
                </button>
              </div>
              <section className="prompts-grid" style={{ marginTop: 10 }}>
                <button type="button" className="prompt-square-card" onClick={() => setPhotoPromptOpen(true)}>
                  <div>
                    <small>{extras.photoPromptTitle}</small>
                    <p>{extras.photoPromptCaption || 'Coffee in hand, camera ready for weekend art walks.'}</p>
                  </div>
                  <span className="prompt-pencil-btn" aria-hidden="true">
                    ✎
                  </span>
                </button>
                <button
                  type="button"
                  className="prompt-square-card"
                  onClick={() =>
                    setEditingInterest({
                      key: 'prompt3Answer',
                      label: extras.prompt3Title,
                      value: extras.prompt3Answer,
                    })
                  }
                >
                  <div>
                    <small>{extras.prompt3Title}</small>
                    <p>{extras.prompt3Answer || 'Select a prompt & write your answer.'}</p>
                  </div>
                  <span className="prompt-pencil-btn" aria-hidden="true">
                    ✎
                  </span>
                </button>
              </section>

              <Link href="/auth" className="velo-free-banner">
                <div>
                  <span className="velo-free-banner-tag">VELO FREE · ALL ACCESS</span>
                  <p>See who likes you, rewind free, and chat live on mutual match.</p>
                </div>
                <span className="velo-free-badge">Join Free</span>
              </Link>

              <div className="velo-perks-strip">
                <div className="velo-perk-stat">
                  <strong>Unlimited</strong>
                  <span>Priority Likes</span>
                </div>
                <div className="velo-perk-stat">
                  <strong>Free</strong>
                  <span>Boosts</span>
                </div>
                <div className="velo-perk-stat">
                  <strong>∞</strong>
                  <span>Rewinds</span>
                </div>
              </div>

              <h2 className="profile-section-heading">My Interests</h2>
              <div className="interests-grid">
                {(
                  [
                    { key: 'currentlyInto', label: 'Currently Into', icon: '⚡' },
                    { key: 'movieNight', label: 'Movie night', icon: '🎬' },
                    { key: 'watching', label: 'Watching', icon: '📺' },
                    { key: 'rootingFor', label: 'Rooting for', icon: '🏆' },
                    { key: 'playing', label: 'Playing', icon: '🎮' },
                    { key: 'listening', label: 'Listening', icon: '🎧' },
                  ] as Array<{ key: keyof VeloProfileExtras; label: string; icon: string }>
                ).map(item => (
                  <button
                    key={item.key}
                    type="button"
                    className="interest-tile"
                    onClick={() =>
                      setEditingInterest({
                        key: item.key,
                        label: item.label,
                        value: String(extras[item.key] ?? ''),
                      })
                    }
                  >
                    <div className="interest-tile-top">
                      <span className="interest-tile-kicker">
                        {item.icon} {item.label}
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>✎</span>
                    </div>
                    <p className="interest-tile-val">{String(extras[item.key] ?? '')}</p>
                  </button>
                ))}
              </div>

              <div className="settings-menu-card" style={{ marginBottom: 16 }}>
                <button
                  type="button"
                  className="settings-menu-row"
                  style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
                  onClick={() => {
                    const next = { ...extras, spotifyConnected: !extras.spotifyConnected };
                    setExtras(next);
                    writeLocalState(PROFILE_EXTRAS_KEY, next);
                  }}
                >
                  <div>
                    <strong>🎧 Top artists</strong>
                    <span>{extras.spotifyConnected ? extras.topArtists : 'Connect Spotify'}</span>
                  </div>
                  <span className="velo-free-badge">
                    {extras.spotifyConnected ? 'Connected ✓' : 'Connect'}
                  </span>
                </button>
                <button
                  type="button"
                  className="settings-menu-row"
                  style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
                  onClick={() => {
                    const next = { ...extras, duolingoConnected: !extras.duolingoConnected };
                    setExtras(next);
                    writeLocalState(PROFILE_EXTRAS_KEY, next);
                  }}
                >
                  <div>
                    <strong>🦉 Connect Duolingo</strong>
                    <span>{extras.duolingoConnected ? extras.duolingoCourse : 'Add Courses'}</span>
                  </div>
                  <span className="velo-free-badge">
                    {extras.duolingoConnected ? 'Connected ✓' : 'Add Courses'}
                  </span>
                </button>
              </div>
            </>
          )}
        </main>
      )}

      <nav className={`mobile-tabbar${darkClass}`} aria-label="Mobile navigation">
        {(
          [
            { key: 'swipe', label: 'Swipe' },
            { key: 'explore', label: 'Explore' },
            { key: 'likes', label: 'Likes', badge: pendingLikes.length },
            { key: 'chat', label: 'Chat', badge: matchedProfiles.length },
            { key: 'profile', label: 'Profile' },
          ] as Array<{ key: TabKey; label: string; badge?: number }>
        ).map(item => (
          <button
            key={item.key}
            type="button"
            onClick={() => {
              setActiveTab(item.key);
              if (item.key !== 'swipe') setExploreFilter(null);
              setProfileSubView('main');
            }}
            className={activeTab === item.key ? 'mobile-tab active' : 'mobile-tab'}
            style={{ background: 'transparent', border: 0, cursor: 'pointer' }}
          >
            <span className="mobile-tab-icon">
              <BottomTabIcon name={item.key} filled={activeTab === item.key} />
              {item.badge && item.badge > 0 ? (
                <span className="mobile-tab-count tabular-nums">{item.badge}</span>
              ) : null}
            </span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      {impressionTarget && (
        <div className="impression-backdrop" role="dialog" aria-modal="true" aria-label="First Impression">
          <div className="impression-inner">
            <div className="impression-top">
              <div>
                <span className="impression-count-pill tabular-nums">
                  ✈ {impressionsLeft} First Impressions left · 1/3
                </span>
                <p className="impression-title" style={{ marginTop: 8 }}>
                  Up to 5x your chances to match! Send {impressionTarget.name} an opener.
                </p>
              </div>
              <button
                type="button"
                className="report-close"
                style={{ position: 'static', background: 'rgba(255,255,255,0.12)', color: '#fff', border: 0 }}
                onClick={() => setImpressionTarget(null)}
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <div className="impression-photo">
              <Image
                src={impressionTarget.image}
                alt={impressionTarget.name}
                fill
                sizes="420px"
                style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
              />
            </div>
            <form
              className="impression-composer"
              onSubmit={event => {
                event.preventDefault();
                const target = impressionTarget;
                const note = impressionText.trim();
                setImpressionsLeft(current => Math.max(0, current - 1));
                setImpressionTarget(null);
                actOnCard(target, 'like', note || 'Hi!');
              }}
            >
              <input
                value={impressionText}
                onChange={event => setImpressionText(event.target.value)}
                placeholder={`Send a message to ${impressionTarget.name}...`}
                maxLength={500}
              />
              <button type="submit" className="impression-send-btn" aria-label="Send">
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
          onChange={next => {
            setPrefs(next);
            writeLocalState(PREFS_STORAGE_KEY, next);
          }}
          onReset={() => {
            setPrefs(DEFAULT_PREFS);
            writeLocalState(PREFS_STORAGE_KEY, DEFAULT_PREFS);
            setExploreFilter(null);
            setFeedMode('foryou');
            setPrefsOpen(false);
          }}
          onClose={() => setPrefsOpen(false)}
        />
      )}

      {hangoutsOpen && (
        <GroupHangoutsSheet
          activeTopic={hangoutTopic}
          onSelectTopic={setHangoutTopic}
          onTryMode={() => {
            setFeedMode('hangouts');
            setActiveTab('swipe');
            setHangoutsOpen(false);
          }}
          onClose={() => setHangoutsOpen(false)}
        />
      )}

      {friendsOpen && (
        <FriendsSheet
          friends={friends}
          onAddFriend={friend => {
            const next = [...friends, friend].slice(0, 3);
            setFriends(next);
            writeLocalState(FRIENDS_STORAGE_KEY, next);
          }}
          onRemoveFriend={id => {
            const next = friends.filter(item => item.id !== id);
            setFriends(next);
            writeLocalState(FRIENDS_STORAGE_KEY, next);
          }}
          onClose={() => setFriendsOpen(false)}
        />
      )}

      {photoPromptOpen && (
        <PhotoPromptSheet
          selectedTitle={extras.photoPromptTitle}
          caption={extras.photoPromptCaption}
          onSave={(title, caption) => {
            const next = { ...extras, photoPromptTitle: title, photoPromptCaption: caption };
            setExtras(next);
            writeLocalState(PROFILE_EXTRAS_KEY, next);
            setPhotoPromptOpen(false);
            setToast(`Saved photo prompt: "${title}"`);
          }}
          onClose={() => setPhotoPromptOpen(false)}
        />
      )}

      {boostOpen && (
        <BoostSheet
          boostActive={boostActive}
          onActivate={() => {
            setBoostActive(true);
            setToast('Free Boost spotlight activated for 30 minutes!');
          }}
          onClose={() => setBoostOpen(false)}
        />
      )}

      {safetyOpen && (
        <div
          className="report-backdrop"
          role="presentation"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setSafetyOpen(false);
          }}
        >
          <section className="report-dialog" role="dialog" aria-modal="true">
            <button type="button" className="report-close" onClick={() => setSafetyOpen(false)} aria-label="Close">
              ×
            </button>
            <span className="eyebrow-line">VELO Safety Center</span>
            <h2>Mutual &amp; Private Conversations</h2>
            <p className="report-lead">
              Only people you mutually match with can message you. Every member profile requires age verification and instant reporting is built in.
            </p>
            <button type="button" className="btn-dark-pill" onClick={() => setSafetyOpen(false)}>
              Got it
            </button>
          </section>
        </div>
      )}

      {editingInterest && (
        <div
          className="report-backdrop"
          role="presentation"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setEditingInterest(null);
          }}
        >
          <section className="report-dialog" role="dialog" aria-modal="true">
            <button type="button" className="report-close" onClick={() => setEditingInterest(null)} aria-label="Close">
              ×
            </button>
            <span className="eyebrow-line">Profile Highlight</span>
            <h2>Edit {editingInterest.label}</h2>
            <form
              onSubmit={e => {
                e.preventDefault();
                const next = { ...extras, [editingInterest.key]: editingInterest.value.trim() };
                setExtras(next);
                writeLocalState(PROFILE_EXTRAS_KEY, next);
                setEditingInterest(null);
              }}
            >
              <input
                value={editingInterest.value}
                onChange={e =>
                  setEditingInterest(curr => (curr ? { ...curr, value: e.target.value } : null))
                }
                placeholder={`Enter ${editingInterest.label.toLowerCase()}...`}
                maxLength={120}
              />
              <div className="report-dialog-foot">
                <span />
                <button type="submit" className="btn-primary">
                  Save Highlight
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
