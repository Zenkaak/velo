'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import PreferencesSheet from '@/components/PreferencesSheet';
import SettingsView from '@/components/SettingsView';
import LikesFilterModal from '@/components/LikesFilterModal';
import MemberProfileModal, { type MemberProfileModalData } from '@/components/MemberProfileModal';
import ReportDialog from '@/components/ReportDialog';
import {
  BoostSheet,
  FriendsSheet,
  GroupHangoutsSheet,
  PhotoPromptSheet,
  TierPerksSheet,
  type HangoutEventCard,
} from '@/components/SwipeExtrasModals';
import {
  InterestTabsSheet,
  ProfileHighlightPickerSheet,
  type HighlightPickerKey,
  type InterestTabKey,
} from '@/components/InterestTabsSheet';
import {
  EXPLORE_CATEGORIES_LIST,
  ExploreCategorySvg,
  matchesExploreCategoryClient,
  type ExploreArtId,
} from '@/components/ExploreArtwork';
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

type TabKey = 'swipe' | 'explore' | 'likes' | 'chat' | 'profile';
type ExploreCategoryId = string;

type ShowcaseProfile = {
  id: string;
  name: string;
  age: number;
  city: string;
  distanceMiles: number;
  zodiac: string;
  lookingFor: string;
  height: string;
  jobTitle: string;
  listening: string;
  topArtists: string;
  chips: string[];
  lifestyle: string[];
  bio: string;
  images: string[];
  category: ExploreCategoryId;
  activeMinutesAgo: number;
  likedYou?: boolean;
};

const SHOWCASE_PROFILES: ShowcaseProfile[] = [
  {
    id: 'amara',
    name: 'Amara K.',
    age: 26,
    city: 'Westlands',
    distanceMiles: 3,
    zodiac: 'Scorpio ♏',
    lookingFor: 'Long-term partner',
    height: '5’6"',
    jobTitle: 'Art Curator',
    listening: 'Afro-soul & Neo-Soul',
    topArtists: 'Sauti Sol, Tems, Cleo Sol',
    chips: ['Westlands', 'Soul music', 'Art Galleries', 'Travel', 'Yoga'],
    lifestyle: ['Non-smoker', 'Socially', 'Big time texter', 'Masters'],
    bio: 'Contemporary art curator who values warmth, curiosity, and unhurried Sunday mornings over great espresso.',
    images: ['/portraits/lady-1.jpg', '/portraits/lady-2.jpg', '/portraits/lady-3.jpg', '/portraits/lady-7.jpg'],
    category: 'longterm',
    activeMinutesAgo: 4,
    likedYou: true,
  },
  {
    id: 'zuri',
    name: 'Zuri M.',
    age: 25,
    city: 'Kilimani',
    distanceMiles: 5,
    zodiac: 'Leo ♌',
    lookingFor: 'Date Night & romance',
    height: '5’5"',
    jobTitle: 'Product Designer',
    listening: 'Live Jazz & R&B',
    topArtists: 'H.E.R., Jazmine Sullivan, Sade',
    chips: ['Kilimani', 'Foodie', 'Live Jazz', 'Vinyl Records', 'Cinema'],
    lifestyle: ['Dog', 'Often', 'Quality time', 'Non-smoker'],
    bio: 'Vinyl collector and product designer ready to skip small talk and meet at a rooftop bistro.',
    images: ['/portraits/lady-2.jpg', '/portraits/lady-5.jpg', '/portraits/lady-8.jpg', '/portraits/lady-1.jpg'],
    category: 'datenight',
    activeMinutesAgo: 11,
    likedYou: true,
  },
  {
    id: 'nadia',
    name: 'Nadia W.',
    age: 24,
    city: 'Nairobi',
    distanceMiles: 6,
    zodiac: 'Pisces ♓',
    lookingFor: 'Coffee Date & good conversation',
    height: '5’4"',
    jobTitle: 'Editorial Photographer',
    listening: 'Indie & Acoustic',
    topArtists: 'Khruangbin, Leon Bridges, Lianne La Havas',
    chips: ['Nairobi', 'Coffee', 'Photography', 'Pilates', 'Yoga'],
    lifestyle: ['Cat', 'Socially', 'Big time texter', 'Everyday'],
    bio: 'Editorial photographer always scouting sunlit espresso bars, gallery openings, and honest conversation.',
    images: ['/portraits/lady-3.jpg', '/portraits/lady-6.jpg', '/portraits/lady-9.jpg', '/portraits/lady-4.jpg'],
    category: 'coffee',
    activeMinutesAgo: 28,
    likedYou: true,
  },
  {
    id: 'wanjiku',
    name: 'Wanjiku N.',
    age: 28,
    city: 'Karen',
    distanceMiles: 9,
    zodiac: 'Libra ♎',
    lookingFor: 'Serious commitment',
    height: '5’7"',
    jobTitle: 'Architect',
    listening: 'Classic Soul & Vinyl',
    topArtists: 'Alicia Keys, Frank Ocean, Lauryn Hill',
    chips: ['Karen', 'Architecture', 'Hiking', 'Cinema', 'Want children'],
    lifestyle: ['Non-smoker', 'Never', 'Thoughtful gestures', 'Bachelors'],
    bio: 'Architect who loves sunlit spaces, weekend forest hikes, and cooking dinner from scratch.',
    images: ['/portraits/lady-4.jpg', '/portraits/lady-1.jpg', '/portraits/lady-6.jpg', '/portraits/lady-7.jpg'],
    category: 'commitment',
    activeMinutesAgo: 55,
    likedYou: true,
  },
  {
    id: 'makena',
    name: 'Makena O.',
    age: 27,
    city: 'Lavington',
    distanceMiles: 7,
    zodiac: 'Aries ♈',
    lookingFor: 'Short-term fun & spontaneous adventures',
    height: '5’8"',
    jobTitle: 'Brand Strategist',
    listening: 'Amapiano & House',
    topArtists: 'Black Coffee, Uncle Waffles, Wizkid',
    chips: ['Lavington', 'Festivals', 'Travel', 'Foodie', 'Safari'],
    lifestyle: ['Socially', 'Better in person', 'Often', 'Non-smoker'],
    bio: 'Big believer in first-date chemistry over endless texting—say hello if you love live concerts and road trips.',
    images: ['/portraits/lady-5.jpg', '/portraits/lady-2.jpg', '/portraits/lady-9.jpg', '/portraits/lady-3.jpg'],
    category: 'spontaneous',
    activeMinutesAgo: 18,
    likedYou: false,
  },
  {
    id: 'imani',
    name: 'Imani A.',
    age: 26,
    city: 'Kileleshwa',
    distanceMiles: 4,
    zodiac: 'Taurus ♉',
    lookingFor: 'New friends & Nature Lovers',
    height: '5’5"',
    jobTitle: 'Sustainability Lead',
    listening: 'Afro-soul & Neo-Soul',
    topArtists: 'Burna Boy, Nikita Kering, Tems',
    chips: ['Kileleshwa', 'Outdoors', 'Coffee', 'Reading', 'Hiking'],
    lifestyle: ['Dog', 'Often', 'Quality time', 'Everyday'],
    bio: 'Karura morning walks, farmers market flowers, and thoughtful conversation.',
    images: ['/portraits/lady-6.jpg', '/portraits/lady-4.jpg', '/portraits/lady-8.jpg', '/portraits/lady-2.jpg'],
    category: 'outdoors',
    activeMinutesAgo: 190,
    likedYou: true,
  },
  {
    id: 'sasha',
    name: 'Sasha B.',
    age: 25,
    city: 'Westlands',
    distanceMiles: 3,
    zodiac: 'Virgo ♍',
    lookingFor: 'Coffee Date & good conversation',
    height: '5’6"',
    jobTitle: 'Culinary Creative',
    listening: 'Live Jazz & R&B',
    topArtists: 'Cleo Sol, Giveon, Summer Walker',
    chips: ['Westlands', 'Coffee', 'Cooking', 'Live Jazz', 'Board games'],
    lifestyle: ['Socially', 'Quality time', 'Non-smoker', 'Masters'],
    bio: 'Pastry nerd, supper club host & board game champion. Always down for an espresso walk or rooftop trivia.',
    images: ['/portraits/lady-7.jpg', '/portraits/lady-3.jpg', '/portraits/lady-5.jpg', '/portraits/lady-9.jpg'],
    category: 'coffee',
    activeMinutesAgo: 7,
    likedYou: false,
  },
  {
    id: 'tamara',
    name: 'Tamara L.',
    age: 29,
    city: 'Runda',
    distanceMiles: 11,
    zodiac: 'Sagittarius ♐',
    lookingFor: 'Long-term partner',
    height: '5’8"',
    jobTitle: 'Documentary Producer',
    listening: 'Indie & Acoustic',
    topArtists: 'Sade, Norah Jones, Nina Simone',
    chips: ['Runda', 'Cinema', 'Travel', 'Art Galleries', 'Netflix'],
    lifestyle: ['Non-smoker', 'Rarely', 'Words of affirmation', 'Masters'],
    bio: 'Telling stories around East Africa and searching for someone grounded, witty, and open to kids.',
    images: ['/portraits/lady-8.jpg', '/portraits/lady-1.jpg', '/portraits/lady-4.jpg', '/portraits/lady-6.jpg'],
    category: 'longterm',
    activeMinutesAgo: 320,
    likedYou: false,
  },
  {
    id: 'laila',
    name: 'Laila R.',
    age: 24,
    city: 'Nairobi',
    distanceMiles: 14,
    zodiac: 'Gemini ♊',
    lookingFor: 'Date Night & short-term romance',
    height: '5’4"',
    jobTitle: 'Fashion Stylist',
    listening: 'Afro-soul & Neo-Soul',
    topArtists: 'Tems, Ayra Starr, Amaarae',
    chips: ['Mombasa', 'Fashion', 'Beach walks', 'Afro-soul', 'Gaming'],
    lifestyle: ['Socially', 'Big time texter', 'Cat', 'Non-smoker'],
    bio: 'Ocean air, golden hour dinners, Nintendo nights, and music festivals. Bring good energy.',
    images: ['/portraits/lady-9.jpg', '/portraits/lady-5.jpg', '/portraits/lady-7.jpg', '/portraits/lady-2.jpg'],
    category: 'datenight',
    activeMinutesAgo: 15,
    likedYou: true,
  },
];

const INITIAL_HANGOUTS: HangoutEventCard[] = [
  {
    id: 'h1',
    title: 'Sunset Rooftop Trivia',
    topic: 'Trivia Night',
    city: 'Westlands',
    starts_at: new Date(Date.now() + 28 * 3600 * 1000).toISOString(),
    details: 'Mixed teams of 4 at rooftop terrace. Come solo or bring a friend!',
  },
  {
    id: 'h2',
    title: 'Espresso & Art Gallery Walk',
    topic: 'Coffee & Gallery',
    city: 'Kilimani',
    starts_at: new Date(Date.now() + 52 * 3600 * 1000).toISOString(),
    details: 'Iced lattes followed by a curated contemporary exhibit.',
  },
  {
    id: 'h3',
    title: 'Live Neo-Soul Vinyl Night',
    topic: 'Live Music',
    city: 'Lavington',
    starts_at: new Date(Date.now() + 74 * 3600 * 1000).toISOString(),
    details: 'Acoustic set + classic vinyl records.',
  },
];

const ZODIAC_FILTERS = ['All Signs', 'Scorpio', 'Leo', 'Pisces', 'Libra', 'Aries', 'Taurus', 'Virgo', 'Sagittarius', 'Gemini'];

function toModalData(person: ShowcaseProfile): MemberProfileModalData {
  const activeIso = new Date(Date.now() - person.activeMinutesAgo * 60000).toISOString();
  const petTag = person.lifestyle.find(v => /dog|cat|bird/i.test(v)) ?? '';
  const workoutTag = person.lifestyle.find(v => /everyday|often/i.test(v)) ?? '';
  const familyTag = person.chips.some(c => /want children/i.test(c)) || /open to kids/i.test(person.bio) ? 'Want children' : '';
  return {
    id: person.id,
    display_name: person.name,
    age: person.age,
    gender: 'woman',
    interested_in: ['men'],
    city: person.city,
    bio: person.bio,
    avatar_url: person.images[0],
    extra_photos: person.images.slice(1),
    interests: person.chips,
    last_active_at: activeIso,
    distance_km: Math.round(person.distanceMiles * 1.6),
    profile_extras: {
      height: person.height,
      jobTitle: person.jobTitle,
      relationshipGoal: person.lookingFor,
      zodiac: person.zodiac,
      listening: person.listening,
      topArtists: person.topArtists,
      languages: ['English', 'Swahili'],
      education: person.lifestyle[3] ?? 'Bachelors',
      communicationStyle: person.lifestyle[2] ?? 'Better in person',
      drinking: person.lifestyle[1] ?? 'Socially',
      smoking: person.lifestyle[0] ?? 'Non-smoker',
      pets: petTag,
      workout: workoutTag,
      familyPlans: familyTag,
    },
  };
}

function formatShowcaseActive(mins: number) {
  if (mins <= 15) return 'Active now';
  if (mins < 60) return `Active ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `Active ${hrs}h ago`;
}

function VerifiedIcon({ size = 20 }: { size?: number }) {
  return (
    <span className="swipe-verified" aria-label="Verified profile">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2l2.4 2.1 3.1-.4.9 3 2.7 1.6-.6 3.1 1.6 2.7-2.1 2.4.4 3.1-3 .9-1.6 2.7-3.1-.6-2.7 1.6-2.4-2.1-3.1.4-.9-3-2.7-1.6.6-3.1L2 12l2.1-2.4-.4-3.1 3-.9 1.6-2.7 3.1.6L12 2zm-1.1 13.4l5.2-5.2-1.4-1.4-3.8 3.8-1.8-1.8-1.4 1.4 3.2 3.2z" />
      </svg>
    </span>
  );
}

function ExploreCardArt({ id }: { id: ExploreArtId }) {
  return <ExploreCategorySvg art={id} />;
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
    'foryou' | 'doubledate' | 'hangouts' | 'music' | 'astrology' | 'active' | 'grid'
  >('foryou');
  const [zodiacFilter, setZodiacFilter] = useState('All Signs');
  const [exploreFilter, setExploreFilter] = useState<ExploreCategoryId | null>(null);
  const [decidedIds, setDecidedIds] = useState<string[]>([]);
  const [passHistory, setPassHistory] = useState<string[]>([]);
  const [matchedIds, setMatchedIds] = useState<string[]>(['amara']);
  const [likesFilter, setLikesFilter] = useState<'yourtype' | 'all' | 'recent' | 'distance' | 'online'>('all');
  const [cardSlide, setCardSlide] = useState(0);
  const [detailPerson, setDetailPerson] = useState<ShowcaseProfile | null>(null);

  const [prefs, setPrefs] = useState<VeloPrefsState>(DEFAULT_PREFS);
  const [extras, setExtras] = useState<VeloProfileExtras>(DEFAULT_PROFILE_EXTRAS);
  const [settings, setSettings] = useState<VeloSettingsState>(DEFAULT_SETTINGS);
  const [friends, setFriends] = useState<VeloFriend[]>([]);
  const [chatSearch, setChatSearch] = useState('');
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [chatHistory, setChatHistory] = useState<Record<string, Array<{ fromMe: boolean; text: string; time: string }>>>({
    amara: [{ fromMe: false, text: 'Hey! Spotted your gallery picks—what have you been enjoying lately?', time: 'Just now' }],
  });
  const [chatDraft, setChatDraft] = useState('');

  // Guest local profile fields for immediate Edit Profile modal
  const [guestName, setGuestName] = useState('Guest Member');
  const [guestAge, setGuestAge] = useState(26);
  const [guestCity, setGuestCity] = useState('Nairobi');
  const [guestBio, setGuestBio] = useState('Coffee lover, live music fan, and always curious to meet kind people.');
  const [guestPhotos, setGuestPhotos] = useState<string[]>([
    '/portraits/lady-1.jpg',
    '/portraits/lady-2.jpg',
    '/portraits/lady-3.jpg',
  ]);
  const [guestEditOpen, setGuestEditOpen] = useState(false);
  const [likesFilterOpen, setLikesFilterOpen] = useState(false);
  const [likesFilterActive, setLikesFilterActive] = useState(false);
  const [likesPrefs, setLikesPrefs] = useState<VeloPrefsState>(DEFAULT_PREFS);
  const [gifTrayOpen, setGifTrayOpen] = useState(false);
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [inboxMenuId, setInboxMenuId] = useState<string | null>(null);
  const [reportingChatPerson, setReportingChatPerson] = useState<ShowcaseProfile | null>(null);
  const [blockingChatPerson, setBlockingChatPerson] = useState<ShowcaseProfile | null>(null);
  const [teamVeloOpen, setTeamVeloOpen] = useState(false);
  const [tierOpen, setTierOpen] = useState(false);

  const [hangouts, setHangouts] = useState<HangoutEventCard[]>(INITIAL_HANGOUTS);
  const [joinedHangoutIds, setJoinedHangoutIds] = useState<string[]>([]);

  useEffect(() => {
    setPrefs(readLocalState(PREFS_STORAGE_KEY, DEFAULT_PREFS));
    setExtras(readLocalState(PROFILE_EXTRAS_KEY, DEFAULT_PROFILE_EXTRAS));
    setSettings(readLocalState(SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS));
    setFriends(readLocalArray<VeloFriend>(FRIENDS_STORAGE_KEY, []));
  }, []);

  useEffect(() => {
    if (!guestEditOpen) return;
    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setGuestEditOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevHtml;
    };
  }, [guestEditOpen]);

  useEffect(() => {
    setChatMenuOpen(false);
  }, [activeChatId]);

  useEffect(() => {
    if (!chatMenuOpen && !inboxMenuId) return;
    function handlePointerDown(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest('.inbox-menu-wrap')) {
        setChatMenuOpen(false);
        setInboxMenuId(null);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setChatMenuOpen(false);
        setInboxMenuId(null);
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [chatMenuOpen, inboxMenuId]);

  useEffect(() => {
    setChatMenuOpen(false);
  }, [activeChatId]);

  useEffect(() => {
    if (!chatMenuOpen && !inboxMenuId) return;
    function handlePointerDown(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest('.inbox-menu-wrap')) {
        setChatMenuOpen(false);
        setInboxMenuId(null);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setChatMenuOpen(false);
        setInboxMenuId(null);
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [chatMenuOpen, inboxMenuId]);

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
  const [interestSheetTab, setInterestSheetTab] = useState<InterestTabKey | null>(null);
  const [highlightPickerKey, setHighlightPickerKey] = useState<HighlightPickerKey | null>(null);
  const [toast, setToast] = useState('');
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const pointerStartX = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    try {
      void createClient()
        .auth.getSession()
        .then(({ data: { session } }) => {
          if (active && session?.user) {
            router.replace('/discover');
          }
        })
        .catch(() => undefined);
    } catch {
      // Backend env vars not configured yet; showcase continues in preview mode
    }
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
    if (feedMode === 'music') {
      remaining = remaining.filter(p => Boolean(p.listening || p.topArtists));
    }
    if (feedMode === 'astrology') {
      remaining = remaining.filter(
        p => zodiacFilter === 'All Signs' || p.zodiac.toLowerCase().includes(zodiacFilter.toLowerCase())
      );
    }
    if (feedMode === 'active') {
      remaining = [...remaining]
        .filter(p => p.activeMinutesAgo <= 120)
        .sort((a, b) => a.activeMinutesAgo - b.activeMinutesAgo);
    }
    if (exploreFilter) {
      remaining = remaining.filter(p => matchesExploreCategoryClient(toModalData(p), exploreFilter));
    }
    if (prefs.minPhotos > 1) {
      remaining = remaining.filter(p => p.images.length >= prefs.minPhotos);
    }
    if (prefs.sortOrder === 'age-youngest') remaining = [...remaining].sort((a, b) => a.age - b.age);
    if (prefs.sortOrder === 'age-oldest') remaining = [...remaining].sort((a, b) => b.age - a.age);
    if (prefs.sortOrder === 'name') remaining = [...remaining].sort((a, b) => a.name.localeCompare(b.name));
    return remaining;
  }, [
    decidedIds,
    exploreFilter,
    feedMode,
    prefs.ageMax,
    prefs.ageMin,
    prefs.ageOnlyInRange,
    prefs.cityFilter,
    prefs.distanceOnlyInRange,
    prefs.hasBioOnly,
    prefs.lookingForGoal,
    prefs.maxDistance,
    prefs.minPhotos,
    prefs.selectedInterests,
    prefs.sortOrder,
    prefs.zodiac,
    zodiacFilter,
  ]);

  const topCard = swipePool[0] ?? null;
  const nextCard = swipePool[1] ?? null;

  const exploreCards = useMemo(() => {
    const items: Array<{ id: string; dbId: string; title: string; art: ExploreArtId; count: number }> =
      EXPLORE_CATEGORIES_LIST.map(cat => ({
        id: cat.id,
        dbId: cat.dbId,
        title: cat.title,
        art: cat.art,
        count: SHOWCASE_PROFILES.filter(p => matchesExploreCategoryClient(toModalData(p), cat.dbId)).length,
      }));
    items.push({
      id: 'city-nairobi',
      dbId: 'city:nairobi',
      title: 'Nairobi',
      art: 'city',
      count: SHOWCASE_PROFILES.filter(p => matchesExploreCategoryClient(toModalData(p), 'city:nairobi')).length,
    });
    return items;
  }, []);

  const pendingLikes = useMemo(() => {
    let base = SHOWCASE_PROFILES.filter(
      p => p.likedYou && !matchedIds.includes(p.id) && !decidedIds.includes(p.id)
    );
    if (likesFilterActive) {
      base = base.filter(p => {
        const md = toModalData(p);
        const distVal = settings.distanceUnit === 'km' ? Math.round(p.distanceMiles * 1.6) : p.distanceMiles;
        if (distVal > likesPrefs.maxDistance) return false;
        if (p.age < likesPrefs.ageMin || p.age > likesPrefs.ageMax) return false;
        if (p.images.length < likesPrefs.minPhotos) return false;
        if (likesPrefs.hasBioOnly && !p.bio.trim()) return false;
        if (likesPrefs.lookingForGoal && !p.lookingFor.toLowerCase().includes(likesPrefs.lookingForGoal.toLowerCase())) return false;
        if (likesPrefs.zodiac && !p.zodiac.toLowerCase().includes(likesPrefs.zodiac.toLowerCase())) return false;
        if (likesPrefs.education && md.profile_extras?.education !== likesPrefs.education) return false;
        if (likesPrefs.pets && md.profile_extras?.pets !== likesPrefs.pets) return false;
        if (
          likesPrefs.selectedInterests.length > 0 &&
          !likesPrefs.selectedInterests.some(i => p.chips.some(c => c.toLowerCase().includes(i.toLowerCase())))
        ) return false;
        return true;
      });
    }
    if (likesFilter === 'yourtype') return base.filter(p => p.distanceMiles <= prefs.maxDistance);
    if (likesFilter === 'recent') return [...base].sort((a, b) => a.activeMinutesAgo - b.activeMinutesAgo);
    if (likesFilter === 'distance') return [...base].sort((a, b) => a.distanceMiles - b.distanceMiles);
    if (likesFilter === 'online') return [...base].sort((a, b) => a.activeMinutesAgo - b.activeMinutesAgo);
    return base;
  }, [decidedIds, likesFilter, likesFilterActive, likesPrefs, matchedIds, prefs.maxDistance, settings.distanceUnit]);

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

  const activeChatPerson = useMemo(
    () => matchedProfiles.find(p => p.id === activeChatId) ?? null,
    [activeChatId, matchedProfiles]
  );

  function actOnCard(person: ShowcaseProfile, action: 'like' | 'pass' | 'super', opener?: string) {
    setDragOffset(0);
    setCardSlide(0);
    setDecidedIds(prev => (prev.includes(person.id) ? prev : [...prev, person.id]));
    setDetailPerson(curr => (curr?.id === person.id ? null : curr));
    if (action === 'pass') {
      setPassHistory(prev => [...prev, person.id]);
      setToast('');
    } else if (person.likedYou) {
      setMatchedIds(prev => (prev.includes(person.id) ? prev : [...prev, person.id]));
      if (opener) {
        setChatHistory(prev => ({
          ...prev,
          [person.id]: [...(prev[person.id] ?? []), { fromMe: true, text: opener, time: 'Just now' }],
        }));
      }
      setToast(`It’s a match with ${person.name}! Open the Chat tab to say hello.`);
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

  const isDarkStage = activeTab === 'swipe' && feedMode !== 'grid' && !exploreFilter;
  const darkClass = isDarkStage ? ' is-dark' : '';
  const swipeStamp = dragOffset > 40 ? 'like' : dragOffset < -40 ? 'pass' : null;
  const likesUnlocked = settings.membershipTier === 'gold' || settings.membershipTier === 'platinum';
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
        <main className={feedMode === 'grid' ? 'page-main' : 'swipe-main'}>
          {exploreFilter ? (
            <div className="explore-category-people-head">
              <button
                type="button"
                className="explore-deck-close"
                onClick={() => {
                  setExploreFilter(null);
                  setActiveTab('explore');
                }}
              >
                <span aria-hidden="true">←</span>
                <span>
                  {exploreCards.find(c => c.dbId === exploreFilter)?.title ?? 'Explore'} · {swipePool.length} {swipePool.length === 1 ? 'person' : 'people'}
                </span>
              </button>
              <div className="swipe-topbar-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: 34, padding: '5px 12px', fontSize: 12 }}
                  onClick={() => setFeedMode(feedMode === 'grid' ? 'foryou' : 'grid')}
                >
                  {feedMode === 'grid' ? 'Swipe stack' : 'People grid'}
                </button>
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
                {(
                  [
                    { id: 'foryou', label: 'For You' },
                    { id: 'doubledate', label: 'Double Date' },
                    { id: 'hangouts', label: 'Group Hangouts' },
                    { id: 'music', label: 'Music' },
                    { id: 'astrology', label: 'Astrology' },
                    { id: 'active', label: 'Active Now', dot: true },
                    { id: 'grid', label: `Grid · ${swipePool.length}` },
                  ] as const
                ).map(item => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={feedMode === item.id}
                    className={`swipe-mode-pill${feedMode === item.id ? ' active' : ''}`}
                    onClick={() => setFeedMode(item.id)}
                  >
                    {'dot' in item && item.dot && <span className="swipe-pill-dot" aria-hidden="true" />}
                    {item.label}
                  </button>
                ))}
              </div>
              {isDarkStage && (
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
              )}
            </div>
          )}

          {feedMode === 'astrology' && !exploreFilter && (
            <div className="mode-context-bar" role="group" aria-label="Filter by zodiac sign">
              {ZODIAC_FILTERS.map(sign => (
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

          {feedMode === 'doubledate' && !exploreFilter && (
            <div className="mode-context-bar" role="group" aria-label="Double Date crew">
              <button type="button" className="mode-context-pill active" onClick={() => setFriendsOpen(true)}>
                🥂 Your Crew ({friends.length}/3) · Manage
              </button>
              {friends.map(f => (
                <span key={f.id} className="mode-context-pill">
                  {f.name} · {f.vibe}
                </span>
              ))}
            </div>
          )}

          {feedMode === 'hangouts' && !exploreFilter && (
            <div className="mode-context-bar" role="group" aria-label="Group Hangouts">
              <button type="button" className="mode-context-pill active" onClick={() => setHangoutsOpen(true)}>
                + Host / View All ({hangouts.length})
              </button>
              {hangouts.map(ev => (
                <button key={ev.id} type="button" className="mode-context-pill" onClick={() => setHangoutsOpen(true)}>
                  {ev.title} · {ev.city} {joinedHangoutIds.includes(ev.id) ? '✓' : ''}
                </button>
              ))}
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

          {feedMode === 'grid' ? (
            swipePool.length > 0 ? (
              <div className="member-grid">
                {swipePool.map(person => (
                  <article
                    className="member-card"
                    key={person.id}
                    tabIndex={0}
                    role="button"
                    aria-label={`Open ${person.name}'s profile`}
                    onClick={event => {
                      if ((event.target as HTMLElement).closest('button, a')) return;
                      setDetailPerson(person);
                    }}
                    onKeyDown={event => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setDetailPerson(person);
                      }
                    }}
                  >
                    <div className="member-photo" style={{ cursor: 'pointer' }} onClick={() => setDetailPerson(person)}>
                      <img src={person.images[0]} alt={`${person.name}, ${person.age}`} loading="lazy" decoding="async" />
                    </div>
                    <div className="member-body">
                      <div className="member-card-head">
                        <h2 className="tabular-nums">
                          <button type="button" className="name-detail-btn" onClick={() => setDetailPerson(person)}>
                            {person.name}, {person.age}
                          </button>
                        </h2>
                        <div className="member-meta-line">
                          <span>{person.city}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{formatShowcaseActive(person.activeMinutesAgo)}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{person.images.length} photos</span>
                        </div>
                      </div>
                      <p className="member-bio">{person.bio}</p>
                      <div className="member-actions">
                        <div className="member-actions-left">
                          <button type="button" className="btn-secondary" onClick={() => actOnCard(person, 'pass')}>
                            Pass
                          </button>
                          <button type="button" className="btn-text-action" onClick={() => setDetailPerson(person)}>
                            View profile
                          </button>
                        </div>
                        <button type="button" className="btn-primary" onClick={() => actOnCard(person, 'like')}>
                          Like ♥
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <h2>No matches in this filter</h2>
                <button type="button" className="btn-secondary" onClick={() => setDecidedIds([])}>
                  Reset stack
                </button>
              </div>
            )
          ) : topCard ? (
            <div className="swipe-stage-layout single-column">
              <div className="swipe-deck-column">
                <div className="swipe-card-stack">
                  {nextCard && (
                    <div className="swipe-card-behind" aria-hidden="true">
                      <img src={nextCard.images[0]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 20%' }} />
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
                          <img src={topCard.images[0]} alt={topCard.name} draggable={false} />
                        </div>
                        <div className="double-date-pane">
                          <img src={nextCard.images[0]} alt={nextCard.name} draggable={false} />
                        </div>
                      </div>
                    ) : (
                      <img
                        src={topCard.images[cardSlide % topCard.images.length]}
                        alt={`${topCard.name}, ${topCard.age}`}
                        draggable={false}
                      />
                    )}

                    <div className="swipe-card-bars" aria-hidden="true">
                      {topCard.images.map((url, idx) => (
                        <span key={url} className={cardSlide % topCard.images.length === idx ? 'active' : ''} />
                      ))}
                    </div>

                    <div className="swipe-card-tap-zones" aria-label="Cycle profile photos">
                      <button
                        type="button"
                        aria-label="Previous photo"
                        onClick={() => setCardSlide(prev => (prev === 0 ? 0 : prev - 1))}
                      />
                      <button
                        type="button"
                        aria-label="Next photo"
                        onClick={() => setCardSlide(prev => (prev + 1) % topCard.images.length)}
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
                            🎵 {topCard.listening} · {topCard.topArtists.split(',')[0]}
                          </span>
                        ) : (
                          <div className="swipe-status-pill">
                            <span className="swipe-active-dot" aria-hidden="true" />
                            <span>{formatShowcaseActive(topCard.activeMinutesAgo)}</span>
                          </div>
                        )}

                        <div className="swipe-name-row">
                          <div className="swipe-name-title">
                            {feedMode === 'doubledate' && nextCard ? (
                              <h2 className="tabular-nums" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                                <button type="button" className="name-detail-btn" onClick={() => setDetailPerson(topCard)}>
                                  {topCard.name.split(' ')[0]} {topCard.age}
                                </button>
                                <span>&amp;</span>
                                <button type="button" className="name-detail-btn" onClick={() => setDetailPerson(nextCard)}>
                                  {nextCard.name.split(' ')[0]} {nextCard.age}
                                </button>
                              </h2>
                            ) : (
                              <button
                                type="button"
                                className="name-detail-btn"
                                onClick={() => setDetailPerson(topCard)}
                              >
                                <h2 className="tabular-nums">
                                  {topCard.name} {topCard.age}
                                </h2>
                              </button>
                            )}
                            <VerifiedIcon />
                          </div>
                          <button
                            type="button"
                            className="swipe-info-btn"
                            aria-label={`View full profile for ${topCard.name}`}
                            onClick={() => setDetailPerson(topCard)}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6">
                              <path d="M12 19V5M5 12l7-7 7 7" />
                            </svg>
                          </button>
                        </div>

                        {feedMode === 'doubledate' && nextCard ? (
                          <>
                            <div className="double-date-quote">
                              “{topCard.name.split(' ')[0]} &amp; {nextCard.name.split(' ')[0]} are down for rooftop drinks &amp; trivia night in {topCard.city}.”
                            </div>
                            <div className="swipe-card-chips">
                              <span className="swipe-card-chip accent">{topCard.city}</span>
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
                              <p className="swipe-section-value">{topCard.lookingFor}</p>
                            </div>
                            <div className="swipe-card-chips">
                              <span className="swipe-card-chip accent">{topCard.city}</span>
                              <span className="swipe-card-chip tabular-nums">{distanceLabel(topCard.distanceMiles)}</span>
                              <span className="swipe-card-chip tabular-nums">📷 {topCard.images.length} photos</span>
                            </div>
                          </>
                        ) : cardSlide % 3 === 1 ? (
                          <>
                            <div className="swipe-section-block">
                              <span className="swipe-section-kicker">Basics &amp; Lifestyle</span>
                            </div>
                            <div className="swipe-card-chips">
                              <span className="swipe-card-chip accent">{topCard.jobTitle}</span>
                              <span className="swipe-card-chip">{topCard.zodiac}</span>
                              {topCard.lifestyle.slice(0, 3).map(item => (
                                <span key={item} className="swipe-card-chip">
                                  {item}
                                </span>
                              ))}
                            </div>
                          </>
                        ) : (
                          <div className="swipe-details-sheet" style={{ marginTop: 8 }}>
                            <p>{topCard.bio}</p>
                            <div className="swipe-details-actions">
                              <button type="button" onClick={() => setDetailPerson(topCard)}>
                                Open full profile &amp; photos ↗
                              </button>
                            </div>
                          </div>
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
            </div>
          ) : (
            <div className="empty-state">
              <h2>Ready for real local matches?</h2>
              <p>Create your free VELO profile to discover verified members near you with zero paywalls.</p>
              <div className="card-action-row" style={{ justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setDecidedIds([]);
                    setZodiacFilter('All Signs');
                    setExploreFilter(null);
                    setFeedMode('foryou');
                  }}
                >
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
            {exploreCards.map(card => (
              <button
                key={card.id}
                type="button"
                className="explore-tile"
                onClick={() => {
                  setExploreFilter(card.dbId);
                  setDecidedIds([]);
                  setFeedMode('grid');
                  setActiveTab('swipe');
                }}
              >
                <div className="explore-tile-art">
                  <ExploreCardArt id={card.art} />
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
            <button
              type="button"
              className={`likes-filter-btn${likesFilterActive ? ' active' : ''}`}
              onClick={() => setLikesFilterOpen(true)}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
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
                  <article
                    key={person.id}
                    className={`likes-portrait-card${!likesUnlocked ? ' is-blurred' : ''}`}
                    style={!likesUnlocked ? { cursor: 'pointer' } : undefined}
                    onClick={!likesUnlocked ? () => setTierOpen(true) : undefined}
                  >
                    <img
                      src={person.images[0]}
                      alt={likesUnlocked ? `${person.name}, ${person.age}` : 'Blurred admirer portrait'}
                      loading="lazy"
                      decoding="async"
                      style={{ cursor: 'pointer' }}
                      onClick={() => (likesUnlocked ? setDetailPerson(person) : setTierOpen(true))}
                    />
                    <div className="likes-portrait-scrim" style={{ pointerEvents: 'none' }} />
                    <div className="likes-portrait-overlay">
                      <div className="swipe-status-pill" style={{ marginBottom: 6 }}>
                        <span className="swipe-active-dot" aria-hidden="true" />
                        <span>{formatShowcaseActive(person.activeMinutesAgo)}</span>
                      </div>
                      {likesUnlocked ? (
                        <>
                          <button type="button" className="name-detail-btn" onClick={() => setDetailPerson(person)}>
                            <strong className="tabular-nums">
                              {person.name}, {person.age}
                            </strong>
                          </button>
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
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="name-detail-btn"
                            onClick={() => setTierOpen(true)}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                          >
                            <span className="likes-skeleton-name" aria-hidden="true" />
                            <strong className="tabular-nums" style={{ display: 'inline' }}>
                              {person.age}
                            </strong>
                          </button>
                          <span>🔍 {person.lookingFor}</span>
                        </>
                      )}
                    </div>
                  </article>
                ))}
              </div>
              {!likesUnlocked && (
                <div className="likes-upgrade-sticky">
                  <button type="button" onClick={() => setTierOpen(true)}>
                    See All Your Likes Now
                  </button>
                </div>
              )}
              <div style={{ marginTop: 18 }}>
                <Link className="btn-dark-pill" href="/auth">
                  Sign In to See All Live Likes
                </Link>
              </div>
            </>
          ) : (
            <div className="empty-state">
              <h2>You matched with everyone here</h2>
              <p>Sign up free to meet 300+ verified members and see everyone who likes your profile.</p>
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

          {activeChatPerson ? (
            <div className="chat-shell">
              <div className="chat-header">
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
                  onClick={() => setActiveChatId(null)}
                >
                  ‹ All
                </button>
                <button
                  type="button"
                  className="chat-avatar"
                  style={{ border: 0, padding: 0, cursor: 'pointer' }}
                  onClick={() => setDetailPerson(activeChatPerson)}
                >
                  <img src={activeChatPerson.images[0]} alt={activeChatPerson.name} />
                </button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h1>
                    <button type="button" className="name-detail-btn" onClick={() => setDetailPerson(activeChatPerson)}>
                      {activeChatPerson.name}, {activeChatPerson.age}
                    </button>
                  </h1>
                  <p>{activeChatPerson.city} · Tap name for full profile</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto', flexShrink: 0 }}>
                  {settings.mutedMatchIds.includes(activeChatPerson.id) && (
                    <span
                      className="velo-free-badge"
                      style={{ fontSize: 11, padding: '3px 8px', background: '#f3f4f6', color: '#4b5563' }}
                    >
                      Muted
                    </span>
                  )}
                  <div className="inbox-menu-wrap">
                    <button
                      type="button"
                      className="inbox-menu-btn"
                      aria-label={`Chat actions for ${activeChatPerson.name}`}
                      aria-expanded={chatMenuOpen}
                      onClick={() => setChatMenuOpen(open => !open)}
                    >
                      ⋯
                    </button>
                    {chatMenuOpen && (
                      <div className="inbox-popover" role="menu" aria-label="Chat safety options">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            const isMuted = settings.mutedMatchIds.includes(activeChatPerson.id);
                            const nextIds = isMuted
                              ? settings.mutedMatchIds.filter(id => id !== activeChatPerson.id)
                              : [...settings.mutedMatchIds, activeChatPerson.id];
                            const nextSettings = { ...settings, mutedMatchIds: nextIds };
                            setSettings(nextSettings);
                            writeLocalState(SETTINGS_STORAGE_KEY, nextSettings);
                            setChatMenuOpen(false);
                            setToast(
                              isMuted
                                ? `Notifications unmuted for ${activeChatPerson.name.split(' ')[0]}.`
                                : `${activeChatPerson.name.split(' ')[0]} is muted. You can still message anytime.`
                            );
                          }}
                        >
                          {settings.mutedMatchIds.includes(activeChatPerson.id) ? 'Unmute' : 'Mute'}
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setChatMenuOpen(false);
                            setBlockingChatPerson(activeChatPerson);
                          }}
                        >
                          Block
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setChatMenuOpen(false);
                            setReportingChatPerson(activeChatPerson);
                          }}
                        >
                          Report
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div className="chat-messages">
                <div className="chat-matched-banner">
                  You matched with {activeChatPerson.name.split(' ')[0]} · Preview chat
                </div>
                {(chatHistory[activeChatPerson.id] ?? []).length ? (
                  (chatHistory[activeChatPerson.id] ?? []).map((msg, idx) => (
                    <div key={idx} className={msg.fromMe ? 'chat-row own' : 'chat-row'}>
                      <div className="chat-bubble">
                        <p>{msg.text}</p>
                        <time className="tabular-nums">{msg.time}</time>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="chat-empty">
                    <h2>Say hello to {activeChatPerson.name.split(' ')[0]}.</h2>
                    <p>Tap GIF for an instant opener or create an account to chat live with real members.</p>
                  </div>
                )}
              </div>
              {gifTrayOpen && (
                <div className="chat-gif-tray" aria-label="Quick Openers and GIF Reactions">
                  {[
                    { label: '☕ Coffee walk?', sub: 'Casual first meet', text: '☕ Coffee walk this week? I know a sunny spot.' },
                    { label: '✨ Instant vibe', sub: 'Warm hello', text: '✨ Hey! Instant good energy from your profile.' },
                    { label: '🥂 Weekend drinks?', sub: 'Date night', text: '🥂 Down for rooftop drinks or dinner this weekend?' },
                    { label: '🎵 Top track', sub: 'Music opener', text: '🎵 Send me the track you have on repeat!' },
                  ].map(item => (
                    <button
                      key={item.label}
                      type="button"
                      className="chat-gif-tile"
                      onClick={() => {
                        setChatHistory(prev => ({
                          ...prev,
                          [activeChatPerson.id]: [
                            ...(prev[activeChatPerson.id] ?? []),
                            { fromMe: true, text: item.text, time: 'Just now' },
                          ],
                        }));
                        setGifTrayOpen(false);
                      }}
                    >
                      <strong>{item.label}</strong>
                      <span>{item.sub}</span>
                    </button>
                  ))}
                </div>
              )}
              <form
                className="chat-composer"
                onSubmit={e => {
                  e.preventDefault();
                  const text = chatDraft.trim();
                  if (!text) return;
                  setChatHistory(prev => ({
                    ...prev,
                    [activeChatPerson.id]: [
                      ...(prev[activeChatPerson.id] ?? []),
                      { fromMe: true, text, time: 'Just now' },
                    ],
                  }));
                  setChatDraft('');
                }}
              >
                <button
                  type="button"
                  className={`chat-gif-btn${gifTrayOpen ? ' active' : ''}`}
                  aria-label="Open GIF and Quick Openers"
                  onClick={() => setGifTrayOpen(open => !open)}
                >
                  GIF
                </button>
                <textarea
                  rows={1}
                  value={chatDraft}
                  onChange={e => setChatDraft(e.target.value)}
                  placeholder={`Message ${activeChatPerson.name}...`}
                />
                <button className="btn-primary" type="submit" disabled={!chatDraft.trim()}>
                  Send ↗
                </button>
              </form>
            </div>
          ) : (
            <>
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
                    onClick={() => (likesUnlocked ? setActiveTab('likes') : setTierOpen(true))}
                    className="new-match-tile"
                    style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer' }}
                  >
                    <div
                      className={`new-match-avatar${!likesUnlocked ? ' is-blurred' : ''}`}
                      style={{
                        position: 'relative',
                        background: 'linear-gradient(145deg, #fde68a 0%, #f59e0b 100%)',
                        color: '#7c2d12',
                      }}
                    >
                      {!likesUnlocked && <img src={pendingLikes[0]?.images[0] ?? '/portraits/lady-1.jpg'} alt="" />}
                      <span
                        style={{
                          position: !likesUnlocked ? 'absolute' : 'static',
                          inset: 0,
                          display: 'grid',
                          placeItems: 'center',
                          background: !likesUnlocked ? 'rgba(245, 158, 11, 0.25)' : 'transparent',
                        }}
                      >
                        <svg width="28" height="28" viewBox="0 0 24 24" fill={likesUnlocked ? '#d97706' : '#f59e0b'} aria-hidden="true">
                          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                        </svg>
                      </span>
                    </div>
                    <strong className="tabular-nums">{pendingLikes.length} Likes</strong>
                  </button>

                  {filteredMatchedProfiles.map(person => (
                    <div key={person.id} className="new-match-tile">
                      <button
                        type="button"
                        className="new-match-avatar"
                        style={{ border: 0, padding: 0, cursor: 'pointer', position: 'relative' }}
                        onClick={() => setActiveChatId(person.id)}
                      >
                        <img src={person.images[0]} alt={person.name} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 20%' }} />
                      </button>
                      <button type="button" className="name-detail-btn" onClick={() => setDetailPerson(person)}>
                        <strong>{person.name.split(' ')[0]}</strong>
                      </button>
                    </div>
                  ))}
                </div>
              </section>

              <section aria-label="Messages" style={{ marginTop: 14 }}>
                <p className="matches-section-label tabular-nums">
                  Messages · {filteredMatchedProfiles.length}
                </p>
                {!likesUnlocked && pendingLikes.length > 0 && !chatSearch.trim() && (
                  <button
                    type="button"
                    className="team-velo-row"
                    style={{
                      width: '100%',
                      maxWidth: '100%',
                      minWidth: 0,
                      overflow: 'hidden',
                      textAlign: 'left',
                      cursor: 'pointer',
                      borderColor: '#fde68a',
                    }}
                    onClick={() => setTierOpen(true)}
                  >
                    <span className="inbox-avatar" style={{ border: '2px solid #f59e0b', padding: 2, background: '#fef3c7' }}>
                      <img
                        src={pendingLikes[0]?.images[0] ?? '/portraits/lady-1.jpg'}
                        alt=""
                        style={{ filter: 'blur(6px)', borderRadius: '50%' }}
                      />
                    </span>
                    <div className="inbox-copy">
                      <div className="inbox-title-row">
                        <span
                          style={{ width: 92, height: 14, borderRadius: 999, background: '#e5e7eb', display: 'inline-block' }}
                          aria-hidden="true"
                        />
                        <span className="likes-you-badge">Likes you</span>
                      </div>
                      <span className="inbox-snippet" style={{ display: 'block' }}>
                        {pendingLikes.length} {pendingLikes.length === 1 ? 'person' : 'people'} recently active, match now!
                      </span>
                    </div>
                  </button>
                )}
                {!chatSearch.trim() && (
                  <div className="team-velo-row">
                    <button
                      type="button"
                      onClick={() => setTeamVeloOpen(true)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        flex: 1,
                        minWidth: 0,
                        maxWidth: '100%',
                        overflow: 'hidden',
                        border: 0,
                        background: 'transparent',
                        padding: 0,
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      <span
                        className="inbox-avatar"
                        style={{
                          background: 'linear-gradient(135deg, #ff4458 0%, #d61f5a 100%)',
                          color: '#ffffff',
                          fontWeight: 800,
                          fontSize: 18,
                        }}
                      >
                        V
                      </span>
                      <div className="inbox-copy">
                        <div className="inbox-title-row">
                          <h2 style={{ fontSize: 15, margin: 0 }}>Team VELO</h2>
                          <span className="velo-free-badge" style={{ fontSize: 10, padding: '2px 7px' }}>
                            Tips
                          </span>
                        </div>
                        <span className="inbox-snippet" style={{ display: 'block' }}>
                          Welcome to VELO! Tap for 3 ways to turn matches into real dates.
                        </span>
                      </div>
                    </button>
                  </div>
                )}
                {filteredMatchedProfiles.length > 0 ? (
                  <div className="inbox-list">
                    {filteredMatchedProfiles.map(person => {
                      const msgs = chatHistory[person.id] ?? [];
                      const lastMsg = msgs[msgs.length - 1];
                      const isPersonMuted = settings.mutedMatchIds.includes(person.id);
                      const isPopoverOpen = inboxMenuId === person.id;
                      return (
                        <article key={person.id} className="inbox-row">
                          <div className="inbox-main-link">
                            <button
                              type="button"
                              className="inbox-avatar"
                              style={{ border: 0, padding: 0, cursor: 'pointer' }}
                              onClick={() => setActiveChatId(person.id)}
                            >
                              <img src={person.images[0]} alt={person.name} />
                            </button>
                            <div className="inbox-copy">
                              <div className="inbox-title-row">
                                <h2 className="tabular-nums">
                                  <button type="button" className="name-detail-btn" onClick={() => setDetailPerson(person)}>
                                    {person.name}, {person.age}
                                  </button>
                                </h2>
                                <span className="inbox-city">{person.city}</span>
                                {isPersonMuted && (
                                  <span
                                    className="velo-free-badge"
                                    style={{ fontSize: 10, padding: '1px 6px', background: '#f3f4f6', color: '#4b5563' }}
                                  >
                                    Muted
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                className="inbox-snippet"
                                style={{ border: 0, background: 'transparent', padding: 0, textAlign: 'left', cursor: 'pointer', width: '100%' }}
                                onClick={() => setActiveChatId(person.id)}
                              >
                                {lastMsg ? (lastMsg.fromMe ? `You: ${lastMsg.text}` : lastMsg.text) : 'Tap to say hello'}
                              </button>
                            </div>
                          </div>
                          <div className="inbox-right">
                            <button
                              type="button"
                              className="btn-secondary"
                              style={{ minHeight: 34, padding: '4px 12px', fontSize: 12 }}
                              onClick={() => setActiveChatId(person.id)}
                            >
                              Chat
                            </button>
                            <div className="inbox-menu-wrap">
                              <button
                                type="button"
                                className="inbox-menu-btn"
                                aria-label={`Conversation options for ${person.name}`}
                                aria-expanded={isPopoverOpen}
                                onClick={() => setInboxMenuId(curr => (curr === person.id ? null : person.id))}
                              >
                                ⋯
                              </button>
                              {isPopoverOpen && (
                                <div className="inbox-popover" role="menu" aria-label="Conversation options">
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      const nextIds = isPersonMuted
                                        ? settings.mutedMatchIds.filter(id => id !== person.id)
                                        : [...settings.mutedMatchIds, person.id];
                                      const nextSettings = { ...settings, mutedMatchIds: nextIds };
                                      setSettings(nextSettings);
                                      writeLocalState(SETTINGS_STORAGE_KEY, nextSettings);
                                      setInboxMenuId(null);
                                      setToast(
                                        isPersonMuted
                                          ? `Notifications unmuted for ${person.name.split(' ')[0]}.`
                                          : `${person.name.split(' ')[0]} is muted. You can still message anytime.`
                                      );
                                    }}
                                  >
                                    {isPersonMuted ? 'Unmute' : 'Mute'}
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setInboxMenuId(null);
                                      setBlockingChatPerson(person);
                                    }}
                                  >
                                    Block
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setInboxMenuId(null);
                                      setReportingChatPerson(person);
                                    }}
                                  >
                                    Report
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="empty-state" style={{ border: 0, background: 'transparent', paddingBlock: 24 }}>
                    <h2 style={{ fontSize: 22 }}>Get Swiping</h2>
                    <p>When you match with people in Swipe, they’ll appear here to chat.</p>
                    <button type="button" className="btn-dark-pill" style={{ maxWidth: 220, marginInline: 'auto' }} onClick={() => setActiveTab('swipe')}>
                      Start Swiping
                    </button>
                  </div>
                )}
              </section>
            </>
          )}
        </main>
      ) : (
        <main className="page-main page-main-narrow">
          {profileSubView === 'settings' ? (
            <SettingsView
              userEmail="member@velo.app"
              city={guestCity}
              interestedInLabel={prefs.lookingForAudience}
              prefs={prefs}
              settings={settings}
              isGuest
              onBack={() => setProfileSubView('main')}
              onEditProfile={() => {
                setProfileSubView('main');
                setGuestEditOpen(true);
              }}
              onOpenMode={mode => {
                setProfileSubView('main');
                setActiveTab('swipe');
                setFeedMode(mode);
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
                    {guestPhotos[0] ? (
                      <img src={guestPhotos[0]} alt="Member preview" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 20%' }} />
                    ) : (
                      <span>{guestName.slice(0, 1).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="profile-name-cluster">
                    <div className="profile-name-line">
                      <h1>{guestName}, {guestAge}</h1>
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
                    aria-label="Double Date Friends"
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
                <button type="button" className="profile-chip" style={{ cursor: 'pointer' }} onClick={() => setGuestEditOpen(true)}>
                  📍 {guestCity}
                </button>
                <button
                  type="button"
                  className="profile-chip"
                  style={{ cursor: 'pointer' }}
                  onClick={() => setHighlightPickerKey('height')}
                >
                  📏 {extras.height || 'Height +'}
                </button>
                <button
                  type="button"
                  className="profile-chip"
                  style={{ cursor: 'pointer' }}
                  onClick={() => setHighlightPickerKey('jobTitle')}
                >
                  💼 {extras.jobTitle || 'Add role +'}
                </button>
                <button
                  type="button"
                  className="profile-chip"
                  style={{ cursor: 'pointer' }}
                  onClick={() => setHighlightPickerKey('relationshipGoal')}
                >
                  ✨ {extras.relationshipGoal}
                </button>
                <span className="profile-chip">💬 English, Swahili</span>
              </div>

              <section className="profile-photos-card" aria-label="My Photos">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <h2 style={{ margin: 0 }}>My Photos</h2>
                  <span className="tabular-nums" style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-muted)' }}>
                    {guestPhotos.length}/6
                  </span>
                </div>
                <input
                  id="guest-slot1-upload"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const url = URL.createObjectURL(file);
                    setGuestPhotos(curr => [url, ...curr.slice(1)]);
                    setToast('Main profile photo updated!');
                    e.target.value = '';
                  }}
                />
                <input
                  id="guest-extra-upload"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const url = URL.createObjectURL(file);
                    setGuestPhotos(curr => [...curr, url].slice(0, 6));
                    setToast('Photo added to your gallery!');
                    e.target.value = '';
                  }}
                />
                <div className="profile-photos-grid-6">
                  <div className="profile-photo-frame">
                    <label htmlFor="guest-slot1-upload" className={`profile-photo-label-btn${!guestPhotos[0] ? ' is-empty' : ''}`}>
                      {guestPhotos[0] ? (
                        <>
                          <img src={guestPhotos[0]} alt="Main profile photo" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 20%' }} />
                          <span className="profile-photo-main-badge">Main</span>
                          <span className="profile-photo-change-pill">Change</span>
                        </>
                      ) : (
                        <>
                          <span style={{ fontSize: 20 }}>📷</span>
                          <span style={{ fontSize: 12, fontWeight: 700 }}>Add main photo</span>
                        </>
                      )}
                    </label>
                  </div>
                  {[1, 2, 3, 4, 5].map(idx => {
                    const src = guestPhotos[idx];
                    return src ? (
                      <div key={idx} className="profile-photo-frame">
                        <img src={src} alt={`Sample photo ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 20%' }} />
                        <button
                          type="button"
                          className="profile-photo-remove"
                          aria-label={`Remove photo ${idx + 1}`}
                          onClick={() => setGuestPhotos(curr => curr.filter((_, i) => i !== idx))}
                        >
                          ×
                        </button>
                      </div>
                    ) : (
                      <label key={idx} htmlFor="guest-extra-upload" className="profile-photo-upload-tile" style={{ cursor: 'pointer' }}>
                        <span style={{ fontSize: 18 }} aria-hidden="true">+</span>
                        <span>Add photo</span>
                      </label>
                    );
                  })}
                </div>
                <div className="profile-photos-foot">
                  <p>Get up to 2x more Likes with 6 pics.</p>
                  <button
                    type="button"
                    className="btn-dark-pill"
                    style={{ width: 'auto', minHeight: 36, padding: '7px 18px' }}
                    onClick={() => setGuestEditOpen(true)}
                  >
                    Edit
                  </button>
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
                <button type="button" className="prompt-square-card" onClick={() => setGuestEditOpen(true)}>
                  <div>
                    <small>About me</small>
                    <p>{guestBio}</p>
                  </div>
                  <span className="prompt-pencil-btn" aria-hidden="true">✎</span>
                </button>
                <button type="button" className="prompt-square-card" onClick={() => setPhotoPromptOpen(true)}>
                  <div>
                    <small>{extras.photoPromptTitle}</small>
                    <p>{extras.photoPromptCaption || 'Coffee in hand, camera ready for weekend art walks.'}</p>
                  </div>
                  <span className="prompt-pencil-btn" aria-hidden="true">✎</span>
                </button>
                <button
                  type="button"
                  className="prompt-square-card"
                  onClick={() => setHighlightPickerKey('prompt3Answer')}
                >
                  <div>
                    <small>{extras.prompt3Title}</small>
                    <p>{extras.prompt3Answer || 'Select a prompt & write your answer.'}</p>
                  </div>
                  <span className="prompt-pencil-btn" aria-hidden="true">✎</span>
                </button>
              </section>

              <button
                type="button"
                className="velo-free-banner"
                style={{ width: '100%', textAlign: 'left', border: 0, cursor: 'pointer' }}
                onClick={() => setTierOpen(true)}
              >
                <div>
                  <span className="velo-free-banner-tag">
                    {settings.membershipTier !== 'free'
                      ? `VELO ${settings.membershipTier.toUpperCase()} · ACTIVE`
                      : 'VELO GOLD · UNLOCK LIKES'}
                  </span>
                  <p>See who likes you, free rewinds, Priority Likes, and Boosts.</p>
                </div>
                <span className="velo-free-badge">View Plans ›</span>
              </button>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <h2 className="profile-section-heading" style={{ margin: 0 }}>My Interests</h2>
                <button
                  type="button"
                  className="btn-dark-pill"
                  style={{ width: 34, height: 34, minHeight: 34, padding: 0, borderRadius: '50%' }}
                  aria-label="Add an interest"
                  onClick={() => setInterestSheetTab('interests')}
                >
                  +
                </button>
              </div>
              {extras.interests.length > 0 && (
                <div className="pref-chips-wrap" style={{ margin: '12px 0' }} aria-label="Saved interests">
                  {extras.interests.map(interest => (
                    <span key={interest} className="pref-chip">
                      {interest}
                      <button
                        type="button"
                        aria-label={`Remove ${interest}`}
                        onClick={() => {
                          const next = { ...extras, interests: extras.interests.filter(item => item !== interest) };
                          setExtras(next);
                          writeLocalState(PROFILE_EXTRAS_KEY, next);
                        }}
                        style={{ border: 0, background: 'transparent', marginLeft: 6, cursor: 'pointer', color: 'inherit' }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="interests-grid" style={{ marginTop: 10 }}>
                {(
                  [
                    { key: 'currentlyInto', label: 'Currently Into', icon: '⚡' },
                    { key: 'movieNight', label: 'Movie night', icon: '🎬' },
                    { key: 'watching', label: 'Watching', icon: '📺' },
                    { key: 'rootingFor', label: 'Rooting for', icon: '🏆' },
                    { key: 'playing', label: 'Playing', icon: '🎮' },
                    { key: 'listening', label: 'Listening', icon: '🎧' },
                  ] as Array<{ key: InterestTabKey; label: string; icon: string }>
                ).map(item => (
                  <button
                    key={item.key}
                    type="button"
                    className="interest-tile"
                    onClick={() => setInterestSheetTab(item.key)}
                  >
                    <div className="interest-tile-top">
                      <span className="interest-tile-kicker">
                        {item.icon} {item.label}
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>+</span>
                    </div>
                    <p className="interest-tile-val">{String(extras[item.key] ?? '') || 'Tap to add'}</p>
                  </button>
                ))}
              </div>

              <div className="settings-menu-card" style={{ marginBottom: 16 }}>
                <button
                  type="button"
                  className="settings-menu-row"
                  style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
                  onClick={() => setHighlightPickerKey('topArtists')}
                >
                  <div>
                    <strong>🎧 Top artists</strong>
                    <span>{extras.topArtists || 'Add favorite artists'}</span>
                  </div>
                  <span className="velo-free-badge">
                    {extras.topArtists ? 'Edit' : 'Connect'}
                  </span>
                </button>
                <button
                  type="button"
                  className="settings-menu-row"
                  style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
                  onClick={() => setHighlightPickerKey('duolingoCourse')}
                >
                  <div>
                    <strong>🦉 Connect Duolingo</strong>
                    <span>{extras.duolingoCourse || 'Add Courses & Streak'}</span>
                  </div>
                  <span className="velo-free-badge">
                    {extras.duolingoCourse ? 'Edit' : 'Add Courses'}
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

      {detailPerson && (
        <MemberProfileModal
          member={toModalData(detailPerson)}
          distanceUnit={settings.distanceUnit}
          onClose={() => setDetailPerson(null)}
          onLike={() => actOnCard(detailPerson, 'like')}
          onPriorityLike={() => actOnCard(detailPerson, 'super')}
          onPass={() => actOnCard(detailPerson, 'pass')}
          onFirstImpression={() => {
            const target = detailPerson;
            setDetailPerson(null);
            setImpressionTarget(target);
            setImpressionText('');
          }}
        />
      )}

      {guestEditOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="profile-editor-backdrop"
          role="presentation"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setGuestEditOpen(false);
          }}
        >
          <section className="profile-form-card profile-editor-modal" role="dialog" aria-modal="true" aria-label="Edit preview profile">
            <button type="button" className="report-close" onClick={() => setGuestEditOpen(false)} aria-label="Close">
              ×
            </button>
            <span className="eyebrow-line">Profile Details</span>
            <h2 style={{ margin: '6px 0 14px' }}>Edit your profile</h2>
            <form
              className="profile-form-grid"
              onSubmit={e => {
                e.preventDefault();
                setGuestEditOpen(false);
                setToast('Preview profile updated! Sign up free to save permanently.');
              }}
            >
              <div className="field-group">
                <label htmlFor="guest-name">Display name</label>
                <input id="guest-name" value={guestName} onChange={e => setGuestName(e.target.value)} maxLength={60} required />
              </div>
              <div className="field-group">
                <label htmlFor="guest-age">Age</label>
                <input
                  id="guest-age"
                  type="number"
                  min={18}
                  max={120}
                  value={guestAge}
                  onChange={e => setGuestAge(Number(e.target.value) || 26)}
                  required
                />
              </div>
              <div className="field-group profile-form-full">
                <label htmlFor="guest-city">City</label>
                <input id="guest-city" value={guestCity} onChange={e => setGuestCity(e.target.value)} maxLength={80} required />
              </div>
              <div className="field-group profile-form-full">
                <label htmlFor="guest-bio">About me</label>
                <textarea id="guest-bio" rows={3} value={guestBio} onChange={e => setGuestBio(e.target.value)} maxLength={500} required />
              </div>
              <div className="profile-form-full card-action-row" style={{ marginTop: 4 }}>
                <button type="submit" className="btn-primary">
                  Save changes
                </button>
                <Link href="/auth" className="btn-secondary">
                  Create real account ↗
                </Link>
              </div>
            </form>
          </section>
        </div>,
        document.body
      )}

      {impressionTarget && (
        <div className="impression-backdrop" role="dialog" aria-modal="true" aria-label="First Impression">
          <div className="impression-inner">
            <div className="impression-top">
              <div>
                <span className="impression-count-pill tabular-nums">
                  ✈ {impressionsLeft} First Impressions left
                </span>
                <p className="impression-title" style={{ marginTop: 8 }}>
                  Send {impressionTarget.name} an opener to stand out.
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
              <img src={impressionTarget.images[0]} alt={impressionTarget.name} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 20%' }} />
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
          currentCity={guestCity}
          distanceUnit={settings.distanceUnit}
          onChange={next => {
            setPrefs(next);
            writeLocalState(PREFS_STORAGE_KEY, next);
          }}
          onReset={() => {
            setPrefs(DEFAULT_PREFS);
            writeLocalState(PREFS_STORAGE_KEY, DEFAULT_PREFS);
            setExploreFilter(null);
            setZodiacFilter('All Signs');
            setFeedMode('foryou');
            setPrefsOpen(false);
          }}
          onUpgradeTier={tier => {
            const nextSettings = { ...settings, membershipTier: tier };
            setSettings(nextSettings);
            writeLocalState(SETTINGS_STORAGE_KEY, nextSettings);
            setToast(`VELO ${tier.charAt(0).toUpperCase() + tier.slice(1)} unlocked!`);
          }}
          onClose={() => setPrefsOpen(false)}
        />
      )}

      {likesFilterOpen && (
        <LikesFilterModal
          prefs={likesPrefs}
          discoveryPrefs={prefs}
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

      {hangoutsOpen && (
        <GroupHangoutsSheet
          activeTopic={hangoutTopic}
          events={hangouts}
          joinedEventIds={joinedHangoutIds}
          onCreateEvent={async event => {
            const newId = `h-${Date.now()}`;
            setHangouts(curr => [...curr, { id: newId, ...event }]);
            setJoinedHangoutIds(curr => [...curr, newId]);
          }}
          onJoinEvent={async eventId => {
            setJoinedHangoutIds(curr => (curr.includes(eventId) ? curr : [...curr, eventId]));
          }}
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
          onActivate={(mode = 'boost', durationMinutes = 30) => {
            setBoostActive(true);
            const label = mode === 'super' ? 'Super Boost' : mode === 'primetime' ? 'Primetime Boost' : 'Boost';
            setToast(`${label} spotlight activated for ${durationMinutes >= 60 ? `${durationMinutes / 60} hours` : `${durationMinutes} minutes`}!`);
          }}
          onOpenGold={() => {
            setBoostOpen(false);
            setTierOpen(true);
          }}
          onClose={() => setBoostOpen(false)}
        />
      )}

      {tierOpen && (
        <TierPerksSheet
          initialTier="gold"
          onConfirm={tier => {
            const nextSettings = { ...settings, membershipTier: tier };
            setSettings(nextSettings);
            writeLocalState(SETTINGS_STORAGE_KEY, nextSettings);
            setToast(`VELO ${tier.charAt(0).toUpperCase() + tier.slice(1)} unlocked!`);
          }}
          onClose={() => setTierOpen(false)}
        />
      )}

      {teamVeloOpen && (
        <div
          className="report-backdrop"
          role="presentation"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setTeamVeloOpen(false);
          }}
        >
          <section className="report-dialog" role="dialog" aria-modal="true" aria-label="Team VELO Tips">
            <button type="button" className="report-close" onClick={() => setTeamVeloOpen(false)} aria-label="Close">
              ×
            </button>
            <span className="eyebrow-line">Team VELO</span>
            <h2>Make your next match count</h2>
            <p className="report-lead">Great conversations start with genuine curiosity and clear intentions.</p>
            <div className="settings-menu-card" style={{ marginBottom: 16 }}>
              <div className="settings-menu-row">
                <div>
                  <strong>1. Lead with something specific</strong>
                  <span>Mention a photo prompt, favorite artist, or coffee spot from their card.</span>
                </div>
              </div>
              <div className="settings-menu-row">
                <div>
                  <strong>2. Send a First Impression</strong>
                  <span>Adding an opener note boosts reply rates up to 5x.</span>
                </div>
              </div>
              <div className="settings-menu-row">
                <div>
                  <strong>3. Join Free Today</strong>
                  <span>Create a free VELO account to meet verified local profiles.</span>
                </div>
              </div>
            </div>
            <button type="button" className="btn-dark-pill" onClick={() => setTeamVeloOpen(false)}>
              Got it
            </button>
          </section>
        </div>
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

      {interestSheetTab && (
        <InterestTabsSheet
          initialTab={interestSheetTab}
          extras={extras}
          onSaveExtras={next => {
            setExtras(next);
            writeLocalState(PROFILE_EXTRAS_KEY, next);
          }}
          onClose={() => setInterestSheetTab(null)}
        />
      )}

      {highlightPickerKey && (
        <ProfileHighlightPickerSheet
          fieldKey={highlightPickerKey}
          currentValue={String(extras[highlightPickerKey] ?? '')}
          onSelectValue={value => {
            const patch: Partial<VeloProfileExtras> = { [highlightPickerKey]: value };
            if (highlightPickerKey === 'topArtists') patch.spotifyConnected = Boolean(value);
            if (highlightPickerKey === 'duolingoCourse') patch.duolingoConnected = Boolean(value);
            const next = { ...extras, ...patch };
            setExtras(next);
            writeLocalState(PROFILE_EXTRAS_KEY, next);
          }}
          onClose={() => setHighlightPickerKey(null)}
        />
      )}

      {reportingChatPerson && (
        <ReportDialog
          personName={reportingChatPerson.name}
          onClose={() => setReportingChatPerson(null)}
          onSubmit={async () => {
            setReportingChatPerson(null);
            setToast('Your report has been submitted for review.');
          }}
        />
      )}

      {blockingChatPerson && (
        <div
          className="report-backdrop"
          role="presentation"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setBlockingChatPerson(null);
          }}
        >
          <section className="report-dialog" role="dialog" aria-modal="true" aria-labelledby="showcase-block-title">
            <button
              className="report-close"
              type="button"
              onClick={() => setBlockingChatPerson(null)}
              aria-label="Close block confirmation"
            >
              ×
            </button>
            <span className="eyebrow-line">Trust &amp; Safety</span>
            <h2 id="showcase-block-title">Block {blockingChatPerson.name}?</h2>
            <p className="report-lead">
              This will remove your match and hide {blockingChatPerson.name.split(' ')[0]} from your chats and feed.
            </p>
            <div className="report-dialog-foot">
              <span />
              <div className="report-dialog-buttons">
                <button type="button" className="btn-secondary" onClick={() => setBlockingChatPerson(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    const target = blockingChatPerson;
                    setDecidedIds(prev => (prev.includes(target.id) ? prev : [...prev, target.id]));
                    setMatchedIds(prev => prev.filter(id => id !== target.id));
                    if (activeChatId === target.id) setActiveChatId(null);
                    setBlockingChatPerson(null);
                    setToast(`${target.name.split(' ')[0]} has been blocked and removed from matches.`);
                  }}
                >
                  Block member
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
