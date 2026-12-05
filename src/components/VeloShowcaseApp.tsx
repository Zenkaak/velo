'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import PreferencesSheet from '@/components/PreferencesSheet';
import { VeloLogo, VeloMark } from '@/components/VeloLogo';
import SettingsView from '@/components/SettingsView';
import LikesFilterModal from '@/components/LikesFilterModal';
import MemberProfileModal, { type MemberProfileModalData } from '@/components/MemberProfileModal';
import ReportDialog from '@/components/ReportDialog';
import {
  BoostSheet,
  FriendsSheet,
  GroupHangoutsSheet,
  MyBoostsSheet,
  MySubscriptionSheet,
  PhotoPromptSheet,
  ProfileUpgradeDock,
  SuperLikesSheet,
  TierPerksSheet,
  type HangoutEventCard,
  type VeloTierId,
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
  formatExploreCount,
  matchesExploreCategoryClient,
  type ExploreArtId,
} from '@/components/ExploreArtwork';
import ExplorePeopleGrid, {
  ExploreCategoryHeader,
  ExploreRadarLoader,
  type ExplorePersonCardItem,
} from '@/components/ExplorePeopleGrid';
import {
  DEFAULT_PREFS,
  DEFAULT_PROFILE_EXTRAS,
  DEFAULT_SETTINGS,
  FRIENDS_STORAGE_KEY,
  PREFS_STORAGE_KEY,
  PROFILE_EXTRAS_KEY,
  SETTINGS_STORAGE_KEY,
  maxDistanceToKm,
  normalizePrefs,
  normalizeProfileExtras,
  normalizeSettings,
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
    if (filled) {
      return (
        <svg width={22} height={22} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" fill="currentColor" />
          <polygon points="15.8 8.2 13.7 13.7 8.2 15.8 10.3 10.3 15.8 8.2" fill="#ffffff" />
          <circle cx="12" cy="12" r="1.2" fill="currentColor" />
        </svg>
      );
    }
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="9" />
        <polygon points="15.8 8.2 13.7 13.7 8.2 15.8 10.3 10.3 15.8 8.2" strokeWidth={1.8} />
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
        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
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
  const [verifiedTier, setVerifiedTier] = useState<'free' | 'plus' | 'gold' | 'platinum'>('free');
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
  const [teamVeloMenuOpen, setTeamVeloMenuOpen] = useState(false);
  const [teamVeloDismissed, setTeamVeloDismissed] = useState(false);
  const [tierOpen, setTierOpen] = useState(false);
  const [tierInitial, setTierInitial] = useState<VeloTierId>('gold');
  const [superLikesOpen, setSuperLikesOpen] = useState(false);
  const [myBoostsOpen, setMyBoostsOpen] = useState(false);
  const [subscriptionsOpen, setSubscriptionsOpen] = useState(false);
  const [guestPhotosModalOpen, setGuestPhotosModalOpen] = useState(false);
  const [tierPrompt, setTierPrompt] = useState<string | undefined>(undefined);
  const [exploreRadar, setExploreRadar] = useState(false);
  const radarTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const goldUnlocked = verifiedTier === 'gold' || verifiedTier === 'platinum';
  const passportUnlocked = verifiedTier !== 'free';

  function openGoldPrompt(reason: string) {
    setTierInitial('gold');
    setTierPrompt(reason);
    setTierOpen(true);
  }

  const [hangouts, setHangouts] = useState<HangoutEventCard[]>(INITIAL_HANGOUTS);
  const [joinedHangoutIds, setJoinedHangoutIds] = useState<string[]>([]);

  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setPrefs(normalizePrefs(readLocalState(PREFS_STORAGE_KEY, DEFAULT_PREFS)));
    setExtras(normalizeProfileExtras(readLocalState(PROFILE_EXTRAS_KEY, DEFAULT_PROFILE_EXTRAS)));
    setSettings(normalizeSettings(readLocalState(SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS)));
    void createClient().rpc('get_my_membership_tier').then(({ data, error }) => {
      if (!error) setVerifiedTier(data === 'plus' || data === 'gold' || data === 'platinum' ? data : 'free');
    });
    setFriends(readLocalArray<VeloFriend>(FRIENDS_STORAGE_KEY, []));
    return () => {
      if (radarTimerRef.current) clearTimeout(radarTimerRef.current);
    };
  }, []);

  function openExploreCategory(dbId: string) {
    if (radarTimerRef.current) clearTimeout(radarTimerRef.current);
    setExploreFilter(dbId);
    setDecidedIds([]);
    setFeedMode('foryou');
    setCardSlide(0);
    setActiveTab('swipe');
    setExploreRadar(true);
    radarTimerRef.current = setTimeout(() => setExploreRadar(false), 520);
  }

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

  const [prefsOpen, setPrefsOpen] = useState(false);
  const [hangoutsOpen, setHangoutsOpen] = useState(false);
  const [hangoutTopic, setHangoutTopic] = useState('Trivia Night');
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [photoPromptOpen, setPhotoPromptOpen] = useState(false);
  const [boostOpen, setBoostOpen] = useState(false);
  const boostActive = false;
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [impressionsLeft, setImpressionsLeft] = useState(5);
  const [impressionTarget, setImpressionTarget] = useState<ShowcaseProfile | null>(null);
  const [impressionText, setImpressionText] = useState('');
  const [profileSubView, setProfileSubView] = useState<'main' | 'settings'>('main');
  const [interestSheetTab, setInterestSheetTab] = useState<InterestTabKey | null>(null);
  const [highlightPickerKey, setHighlightPickerKey] = useState<HighlightPickerKey | null>(null);
  const [toast, setToast] = useState('');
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
    axis: 'pending' | 'horizontal' | 'vertical';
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
    };
  }, []);

  useEffect(() => {
    void router;
    void createClient;
  }, [router]);

  const swipePool = useMemo(() => {
    const limitKm = maxDistanceToKm(prefs.maxDistance, settings.distanceUnit);
    let remaining = SHOWCASE_PROFILES.filter(p => !decidedIds.includes(p.id));
    if (passportUnlocked && prefs.cityFilter.trim()) {
      const q = prefs.cityFilter.trim().toLowerCase();
      remaining = remaining.filter(p => p.city.toLowerCase().includes(q));
    }
    if (prefs.distanceOnlyInRange) {
      remaining = remaining.filter(p => p.distanceMiles * 1.60934 <= limitKm);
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
    if (
      prefs.education ||
      prefs.familyPlans ||
      prefs.communicationStyle ||
      prefs.loveStyle ||
      prefs.pets ||
      prefs.drinking ||
      prefs.smoking ||
      prefs.workout ||
      prefs.socialMedia ||
      prefs.selectedLanguages.length > 0
    ) {
      remaining = remaining.filter(p => {
        const ex = toModalData(p).profile_extras;
        if (prefs.education && (ex?.education ?? '').toLowerCase() !== prefs.education.toLowerCase()) return false;
        if (prefs.familyPlans && (ex?.familyPlans ?? '').toLowerCase() !== prefs.familyPlans.toLowerCase()) return false;
        if (prefs.communicationStyle && (ex?.communicationStyle ?? '').toLowerCase() !== prefs.communicationStyle.toLowerCase()) return false;
        if (prefs.loveStyle && (ex?.loveStyle ?? '').toLowerCase() !== prefs.loveStyle.toLowerCase()) return false;
        if (prefs.pets && (ex?.pets ?? '').toLowerCase() !== prefs.pets.toLowerCase()) return false;
        if (prefs.drinking && (ex?.drinking ?? '').toLowerCase() !== prefs.drinking.toLowerCase()) return false;
        if (prefs.smoking && (ex?.smoking ?? '').toLowerCase() !== prefs.smoking.toLowerCase()) return false;
        if (prefs.workout && (ex?.workout ?? '').toLowerCase() !== prefs.workout.toLowerCase()) return false;
        if (prefs.socialMedia && (ex?.socialMedia ?? '').toLowerCase() !== prefs.socialMedia.toLowerCase()) return false;
        if (
          prefs.selectedLanguages.length > 0 &&
          !prefs.selectedLanguages.some(lang =>
            (ex?.languages ?? []).some(l => l.toLowerCase() === lang.toLowerCase())
          )
        ) {
          return false;
        }
        return true;
      });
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
    remaining = [...remaining].sort((a, b) => {
      if (!prefs.distanceOnlyInRange) {
        const dDiff = (a.distanceMiles * 1.60934 > limitKm ? 1 : 0) - (b.distanceMiles * 1.60934 > limitKm ? 1 : 0);
        if (dDiff !== 0) return dDiff;
      }
      if (!prefs.ageOnlyInRange) {
        const aDiff = (a.age < prefs.ageMin || a.age > prefs.ageMax ? 1 : 0) - (b.age < prefs.ageMin || b.age > prefs.ageMax ? 1 : 0);
        if (aDiff !== 0) return aDiff;
      }
      if (prefs.sortOrder === 'age-youngest') return a.age - b.age;
      if (prefs.sortOrder === 'age-oldest') return b.age - a.age;
      if (prefs.sortOrder === 'name') return a.name.localeCompare(b.name);
      return 0;
    });
    return remaining;
  }, [
    decidedIds,
    exploreFilter,
    feedMode,
    passportUnlocked,
    prefs,
    settings.distanceUnit,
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
    if (likesFilter === 'yourtype') {
      const limitKm = maxDistanceToKm(prefs.maxDistance, settings.distanceUnit);
      return base.filter(p => p.distanceMiles * 1.60934 <= limitKm);
    }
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
    if (action === 'super' && !goldUnlocked) {
      setSuperLikesOpen(true);
      return;
    }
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
          ? `Super Like sent to ${person.name}! Join VELO to save your likes.`
          : `Liked ${person.name}.`
      );
    }
  }

  function rewindLast() {
    if (!goldUnlocked) {
      openGoldPrompt(
        'Rewind is included with VELO Gold — on the same package as See Who Likes You and Super Likes.'
      );
      return;
    }
    if (!passHistory.length) return;
    const lastId = passHistory[passHistory.length - 1];
    setPassHistory(prev => prev.slice(0, -1));
    setDecidedIds(prev => prev.filter(id => id !== lastId));
    setToast('Rewound your last pass.');
  }

  function triggerAnimatedSwipe(person: ShowcaseProfile, action: 'like' | 'pass') {
    if (swipeExit) return;
    setIsDragging(false);
    setSwipeExit({ id: person.id, dir: action === 'like' ? 'right' : 'left' });
    swipeExitTimerRef.current = window.setTimeout(() => {
      setSwipeExit(null);
      setDragOffset(0);
      setDragY(0);
      actOnCard(person, action);
    }, 200);
  }

  useEffect(() => {
    if (activeTab !== 'swipe' || feedMode === 'grid' || !topCard || prefsOpen || detailPerson || impressionTarget) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        triggerAnimatedSwipe(topCard, 'pass');
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        triggerAnimatedSwipe(topCard, 'like');
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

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
        g.axis = 'vertical';
        g.pointerId = null;
        return;
      }
      g.axis = 'horizontal';
      setIsDragging(true);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
    }

    if (g.axis === 'horizontal') {
      g.lastX = dx;
      g.lastY = dy * 0.22;
      setDragOffset(dx);
      setDragY(dy * 0.22);
    }
  }

  function onPointerUp(event: React.PointerEvent<HTMLElement>, person: ShowcaseProfile) {
    const g = swipeGestureRef.current;
    if (g.pointerId !== event.pointerId) return;
    const wasHorizontal = g.axis === 'horizontal';
    const tapZone = g.tapZone;
    const dx = g.lastX;
    const elapsed = Math.max(16, performance.now() - g.startTime);
    const velocity = dx / elapsed;

    g.pointerId = null;
    g.axis = 'pending';
    setIsDragging(false);

    if (wasHorizontal) {
      if (dx > 76 || (velocity > 0.42 && dx > 34)) {
        triggerAnimatedSwipe(person, 'like');
      } else if (dx < -76 || (velocity < -0.42 && dx < -34)) {
        triggerAnimatedSwipe(person, 'pass');
      } else {
        setDragOffset(0);
        setDragY(0);
      }
      return;
    }

    if (tapZone) {
      if (tapZone === 'prev') {
        setCardSlide(prev => (prev === 0 ? 0 : prev - 1));
      } else {
        setCardSlide(prev => (prev + 1) % person.images.length);
      }
    }
  }

  const isDarkStage = activeTab === 'swipe' && feedMode !== 'grid' && !exploreFilter;
  const isExploreSheet = activeTab === 'swipe' && Boolean(exploreFilter);
  const isChatInbox = activeTab === 'chat' && !activeChatPerson;
  const darkClass = isDarkStage ? ' is-dark' : '';
  const activeExitDir = topCard && swipeExit?.id === topCard.id ? swipeExit.dir : null;
  const swipeProgress = activeExitDir ? 1 : Math.min(1, Math.abs(dragOffset) / 100);
  const likeStampOpacity = activeExitDir === 'right' ? 1 : dragOffset > 16 ? Math.min(1, (dragOffset - 16) / 68) : 0;
  const passStampOpacity = activeExitDir === 'left' ? 1 : dragOffset < -16 ? Math.min(1, (-dragOffset - 16) / 68) : 0;
  const likesUnlocked = goldUnlocked;
  const distanceLabel = (miles: number) =>
    settings.distanceUnit === 'km' ? `${Math.round(miles * 1.6)} km away` : `${miles} miles away`;
  const chatOccupiedSlots = (pendingLikes.length > 0 ? 1 : 0) + filteredMatchedProfiles.length;
  const chatPlaceholderSlots = chatSearch.trim() ? 0 : Math.max(0, 4 - chatOccupiedSlots);

  return (
    <div
      className={`member-shell${darkClass}${isExploreSheet ? ' is-explore-sheet' : ''}${
        isChatInbox ? ' chat-screen-shell' : ''
      }`}
    >
      <header className={`member-topbar${darkClass}`}>
        <div className="member-topbar-inner">
          <Link className="brand" href="/" aria-label="VELO Home">
            <VeloLogo size="sm" tone={isDarkStage ? 'light' : 'dark'} />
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
                  if (item.key !== 'swipe') {
                    if (radarTimerRef.current) clearTimeout(radarTimerRef.current);
                    setExploreRadar(false);
                    setExploreFilter(null);
                  }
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
        <main
          className={
            feedMode === 'grid'
              ? `page-main${isExploreSheet ? ' exp-sheet-grid-main' : ''}`
              : `swipe-main${isExploreSheet ? ' exp-sheet-main' : ''}`
          }
        >
          {exploreFilter ? (
            <ExploreCategoryHeader
              title={exploreCards.find(c => c.dbId === exploreFilter)?.title ?? 'Explore'}
              art={exploreCards.find(c => c.dbId === exploreFilter)?.art}
              totalCount={swipePool.length}
              activeNowCount={swipePool.filter(p => p.activeMinutesAgo <= 60).length}
              viewMode={feedMode === 'grid' ? 'grid' : 'stack'}
              canRewind={passHistory.length > 0}
              onRewind={rewindLast}
              onBack={() => {
                if (radarTimerRef.current) clearTimeout(radarTimerRef.current);
                setExploreRadar(false);
                setExploreFilter(null);
                setActiveTab('explore');
              }}
              onToggleView={mode => setFeedMode(mode === 'grid' ? 'grid' : 'foryou')}
              onOpenBoost={() => setBoostOpen(true)}
              onOpenPrefs={() => setPrefsOpen(true)}
            />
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

          {isExploreSheet && exploreRadar && feedMode !== 'grid' ? (
            <ExploreRadarLoader avatarUrl={guestPhotos[0]} />
          ) : feedMode === 'grid' ? (
            <ExplorePeopleGrid
              items={swipePool.map((person): ExplorePersonCardItem => ({
                id: person.id,
                name: person.name,
                age: person.age,
                city: person.city,
                photoUrl: person.images[0] ?? null,
                photoCount: person.images.length,
                activeLabel: formatShowcaseActive(person.activeMinutesAgo),
                isActiveNow: person.activeMinutesAgo <= 60,
                distanceLabel:
                  settings.distanceUnit === 'km'
                    ? `${Math.max(1, Math.round(person.distanceMiles * 1.609))} km`
                    : `${person.distanceMiles} mi`,
                distanceKm: person.distanceMiles * 1.609,
                teaser: person.lookingFor || person.jobTitle || person.bio,
                verified: true,
              }))}
              categoryTitle={exploreCards.find(c => c.dbId === exploreFilter)?.title}
              brokenImages={brokenImages}
              onImageError={id => setBrokenImages(curr => ({ ...curr, [id]: true }))}
              onOpenProfile={id => {
                const found = swipePool.find(p => p.id === id);
                if (found) setDetailPerson(found);
              }}
              onPass={id => {
                const found = swipePool.find(p => p.id === id);
                if (found) actOnCard(found, 'pass');
              }}
              onLike={id => {
                const found = swipePool.find(p => p.id === id);
                if (found) actOnCard(found, 'like');
              }}
              onPriorityLike={id => {
                const found = swipePool.find(p => p.id === id);
                if (found) actOnCard(found, 'super');
              }}
              onResetEmpty={() => setDecidedIds([])}
              onBrowseCategories={
                exploreFilter
                  ? () => {
                      if (radarTimerRef.current) clearTimeout(radarTimerRef.current);
                      setExploreRadar(false);
                      setExploreFilter(null);
                      setActiveTab('explore');
                    }
                  : undefined
              }
            />
          ) : topCard ? (
            <div className={`swipe-stage-layout single-column${isExploreSheet ? ' exp-deck-layout' : ''}`}>
              <div className="swipe-deck-column">
                <div className={`swipe-card-stack${isExploreSheet ? ' exp-deck-stack' : ''}`}>
                  {nextCard && (
                    <div
                      className="swipe-card-behind"
                      aria-hidden="true"
                      style={{
                        transform: `scale(${0.955 + swipeProgress * 0.045})`,
                        opacity: 0.55 + swipeProgress * 0.45,
                        transition: isDragging
                          ? 'none'
                          : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms ease',
                      }}
                    >
                      <Image unoptimized width={800} height={1000} src={nextCard.images[0]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 20%' }} />
                    </div>
                  )}

                  <article
                    className={`swipe-card${isExploreSheet ? ' exp-video-card' : ''}${isDragging ? ' is-dragging' : ''}`}
                    key={topCard.id}
                    style={{
                      transform:
                        activeExitDir === 'right'
                          ? 'translate3d(130%, 26px, 0) rotate(18deg)'
                          : activeExitDir === 'left'
                            ? 'translate3d(-130%, 26px, 0) rotate(-18deg)'
                            : `translate3d(${dragOffset}px, ${dragY + Math.abs(dragOffset) * 0.04}px, 0) rotate(${dragOffset * 0.042}deg)`,
                      opacity: activeExitDir ? 0 : 1,
                      transition: isDragging
                        ? 'none'
                        : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms ease',
                      touchAction: 'pan-y',
                    }}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={e => onPointerUp(e, topCard)}
                    onPointerCancel={e => onPointerUp(e, topCard)}
                  >
                    {feedMode === 'doubledate' && nextCard ? (
                      <div className="double-date-split">
                        <div className="double-date-pane">
                          <Image unoptimized width={800} height={1000} src={topCard.images[0]} alt={topCard.name} draggable={false} />
                        </div>
                        <div className="double-date-pane">
                          <Image unoptimized width={800} height={1000} src={nextCard.images[0]} alt={nextCard.name} draggable={false} />
                        </div>
                      </div>
                    ) : (
                      <Image unoptimized width={800} height={1000}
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
                          if (e.detail === 0) setCardSlide(prev => (prev + 1) % topCard.images.length);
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

                    <div className="swipe-card-scrim" />

                    <div className={`swipe-card-bottom${isExploreSheet ? ' is-explore-bottom' : ''}`}>
                      <div className="swipe-card-overlay">
                        {isExploreSheet ? (
                          topCard.activeMinutesAgo <= 60 ? (
                            <div className="exp-card-status-pill">
                              <span className="swipe-active-dot" aria-hidden="true" />
                              <span>Active</span>
                            </div>
                          ) : null
                        ) : feedMode === 'doubledate' && nextCard ? (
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
                            {!isExploreSheet && (
                              <div className="swipe-card-chips">
                                <span className="swipe-card-chip accent">{topCard.city}</span>
                                <span className="swipe-card-chip tabular-nums">{distanceLabel(topCard.distanceMiles)}</span>
                                <span className="swipe-card-chip tabular-nums">📷 {topCard.images.length} photos</span>
                              </div>
                            )}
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

                      {!isExploreSheet && (
                        <div className="swipe-action-dock" aria-label="Profile decisions">
                          <button
                            type="button"
                            className="dock-btn dock-btn-sm dock-btn-rewind"
                            onClick={rewindLast}
                            disabled={goldUnlocked && !passHistory.length}
                            aria-label={goldUnlocked ? 'Rewind last pass' : 'Rewind last pass (VELO Gold)'}
                            title={goldUnlocked ? 'Rewind last pass' : 'Rewind · VELO Gold'}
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
                            aria-label={`Pass on ${topCard.name}`}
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
                            onClick={() => actOnCard(topCard, 'super')}
                            aria-label={goldUnlocked ? `Super Like ${topCard.name}` : `Super Like ${topCard.name} (VELO Gold)`}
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
                            aria-label={`Like ${topCard.name}`}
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
                      )}
                    </div>
                  </article>

                  {isExploreSheet && (
                    <div className="swipe-action-dock light-dock exp-floating-dock" aria-label="Profile decisions">
                      <button
                        type="button"
                        className="dock-btn dock-btn-sm exp-dock-rewind"
                        onClick={rewindLast}
                        disabled={goldUnlocked && !passHistory.length}
                        aria-label={goldUnlocked ? 'Rewind last pass' : 'Rewind last pass (VELO Gold)'}
                        title={goldUnlocked ? 'Rewind last pass' : 'Rewind · VELO Gold'}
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
                        aria-label={`Pass on ${topCard.name}`}
                        title="Pass (Swipe left or ←)"
                        style={passStampOpacity > 0 ? { transform: `scale(${1 + passStampOpacity * 0.14})` } : undefined}
                      >
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                          <path d="M18 6 6 18M6 6l12 12" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className="dock-btn dock-btn-sm exp-dock-super"
                        onClick={() => actOnCard(topCard, 'super')}
                        aria-label={goldUnlocked ? `Super Like ${topCard.name}` : `Super Like ${topCard.name} (VELO Gold)`}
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
                        aria-label={`Like ${topCard.name}`}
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
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="empty-state">
              <h2>Ready for real local matches?</h2>
              <p>Create your free VELO profile to discover verified members near you and chat with mutual matches.</p>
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
            <p className="explore-subtitle">Find people with similar relationship goals</p>
          </div>
          <div className="explore-grid">
            {exploreCards.map(card => (
              <button
                key={card.id}
                type="button"
                className="explore-tile"
                onClick={() => openExploreCategory(card.dbId)}
              >
                <div className="explore-tile-art">
                  <ExploreCardArt id={card.art} />
                </div>
                <div className="explore-tile-foot">
                  <strong>{card.title}</strong>
                  <span className="explore-tile-count tabular-nums">{formatExploreCount(card.count)}</span>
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
                    <Image unoptimized width={800} height={1000}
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
        activeChatPerson ? (
          <main className="page-main page-main-narrow">
            <div className="page-header" style={{ borderBottom: 0, paddingBottom: 4, marginBottom: 12 }}>
              <div>
                <h1>Chat</h1>
              </div>
              <div className="matches-header-actions">
                <button
                  type="button"
                  className="icon-plain-btn chat-header-icon"
                  aria-label="Safety Center"
                  onClick={() => setSafetyOpen(true)}
                >
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 21.5s7.5-3.6 7.5-9.5V5.2L12 2.5 4.5 5.2V12c0 5.9 7.5 9.5 7.5 9.5Z" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="icon-plain-btn chat-header-icon"
                  aria-label="Double Date Friends"
                  onClick={() => setFriendsOpen(true)}
                >
                  <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="9.5" cy="14" r="5.5" />
                    <path d="M7.5 14.8c.5.9 1.2 1.3 2 1.3s1.5-.4 2-1.3" />
                    <circle cx="8" cy="12.7" r="0.55" fill="currentColor" stroke="none" />
                    <circle cx="11" cy="12.7" r="0.55" fill="currentColor" stroke="none" />
                    <path d="M12.2 8.9a5 5 0 1 1 2.7 6.8" />
                    <circle cx="15.3" cy="9.2" r="0.5" fill="currentColor" stroke="none" />
                    <circle cx="17.7" cy="9.7" r="0.5" fill="currentColor" stroke="none" />
                  </svg>
                </button>
              </div>
            </div>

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
                  <Image unoptimized width={800} height={1000} src={activeChatPerson.images[0]} alt={activeChatPerson.name} />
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
          </main>
        ) : (
          <main className="chat-inbox-page">
            <div className="chat-inbox-top">
              <header className="chat-inbox-header">
                <h1>Chat</h1>
                <div className="matches-header-actions">
                  <button
                    type="button"
                    className="icon-plain-btn chat-header-icon"
                    aria-label="Safety Center"
                    onClick={() => setSafetyOpen(true)}
                  >
                    <svg
                      width="21"
                      height="21"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 21.5s7.5-3.6 7.5-9.5V5.2L12 2.5 4.5 5.2V12c0 5.9 7.5 9.5 7.5 9.5Z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="icon-plain-btn chat-header-icon"
                    aria-label="Double Date Friends"
                    onClick={() => setFriendsOpen(true)}
                  >
                    <svg
                      width="23"
                      height="23"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.85"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="9.5" cy="14" r="5.5" />
                      <path d="M7.5 14.8c.5.9 1.2 1.3 2 1.3s1.5-.4 2-1.3" />
                      <circle cx="8" cy="12.7" r="0.55" fill="currentColor" stroke="none" />
                      <circle cx="11" cy="12.7" r="0.55" fill="currentColor" stroke="none" />
                      <path d="M12.2 8.9a5 5 0 1 1 2.7 6.8" />
                      <circle cx="15.3" cy="9.2" r="0.5" fill="currentColor" stroke="none" />
                      <circle cx="17.7" cy="9.7" r="0.5" fill="currentColor" stroke="none" />
                    </svg>
                  </button>
                </div>
              </header>

              <div className="chat-search-pill">
                <span className="chat-search-icon" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.8-3.8" />
                  </svg>
                </span>
                <input
                  type="search"
                  aria-label="Search matches"
                  value={chatSearch}
                  onChange={event => setChatSearch(event.target.value)}
                  placeholder={`Search ${matchedProfiles.length} ${matchedProfiles.length === 1 ? 'Match' : 'Matches'}`}
                />
              </div>

              <section aria-label="New matches" className="chat-new-matches-section">
                <h2 className="chat-section-heading">New Matches</h2>
                <div className="chat-matches-rail">
                  {pendingLikes.length > 0 && (
                    <button
                      type="button"
                      className="chat-match-card"
                      onClick={() => (likesUnlocked ? setActiveTab('likes') : setTierOpen(true))}
                    >
                      <div className={`chat-match-frame is-gold${!likesUnlocked ? ' is-blurred' : ''}`}>
                        <Image unoptimized width={800} height={1000} src={pendingLikes[0]?.images[0] ?? '/portraits/lady-1.jpg'} alt="" />
                      </div>
                      <strong className="tabular-nums">
                        {pendingLikes.length} {pendingLikes.length === 1 ? 'Like' : 'Likes'}
                      </strong>
                    </button>
                  )}

                  {filteredMatchedProfiles.map(person => (
                    <div key={person.id} className="chat-match-card">
                      <button
                        type="button"
                        className="chat-match-frame"
                        onClick={() => setActiveChatId(person.id)}
                        style={{ border: 0, padding: 0, cursor: 'pointer' }}
                      >
                        <Image unoptimized width={800} height={1000} src={person.images[0]} alt={person.name} />
                      </button>
                      <button
                        type="button"
                        className="name-detail-btn"
                        style={{ justifyContent: 'center' }}
                        onClick={() => setDetailPerson(person)}
                      >
                        <strong>{person.name.split(' ')[0]}</strong>
                      </button>
                    </div>
                  ))}

                  {Array.from({ length: chatPlaceholderSlots }).map((_, idx) => (
                    <button
                      key={`slot-${idx}`}
                      type="button"
                      className="chat-match-card is-placeholder"
                      aria-label="Swipe to discover new matches"
                      onClick={() => setActiveTab('swipe')}
                    >
                      <div className="chat-match-frame is-empty" />
                    </button>
                  ))}
                </div>
              </section>
            </div>

            <section className="chat-messages-sheet" aria-label="Messages">
              <h2 className="chat-section-heading chat-sheet-heading">Messages</h2>
              <div className="chat-thread-list">
                {!likesUnlocked && pendingLikes.length > 0 && !chatSearch.trim() && (
                  <button
                    type="button"
                    className="chat-thread-row is-button"
                    onClick={() => setTierOpen(true)}
                  >
                    <span className="chat-thread-avatar-wrap">
                      <span className="chat-thread-avatar is-blurred">
                        <Image unoptimized width={800} height={1000} src={pendingLikes[1]?.images[0] ?? pendingLikes[0]?.images[0] ?? '/portraits/lady-2.jpg'} alt="" />
                      </span>
                      <span className="chat-online-dot" aria-hidden="true" />
                    </span>
                    <div className="chat-thread-body">
                      <div className="chat-thread-title-line">
                        <strong className="chat-thread-name">Someone new</strong>
                        <span className="chat-likes-you-pill">Likes you</span>
                      </div>
                      <p className="chat-thread-preview">
                        Recently active, match now!
                      </p>
                    </div>
                  </button>
                )}

                {filteredMatchedProfiles.map(person => {
                  const msgs = chatHistory[person.id] ?? [];
                  const lastMsg = msgs[msgs.length - 1];
                  const isPersonMuted = settings.mutedMatchIds.includes(person.id);
                  const isPopoverOpen = inboxMenuId === person.id;
                  const firstName = person.name.split(' ')[0] || person.name;
                  return (
                    <article key={person.id} className="chat-thread-row">
                      <button
                        type="button"
                        className="chat-thread-avatar-wrap"
                        style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer' }}
                        onClick={() => setActiveChatId(person.id)}
                        aria-label={`Open chat with ${person.name}`}
                      >
                        <span className="chat-thread-avatar">
                          <Image unoptimized width={800} height={1000} src={person.images[0]} alt={person.name} />
                        </span>
                      </button>

                      <div className="chat-thread-body">
                        <div className="chat-thread-title-line">
                          <button
                            type="button"
                            className="chat-thread-name-btn"
                            onClick={() => setDetailPerson(person)}
                          >
                            {firstName}
                          </button>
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
                          className="chat-thread-preview"
                          style={{ border: 0, background: 'transparent', padding: 0, textAlign: 'left', cursor: 'pointer', width: '100%' }}
                          onClick={() => setActiveChatId(person.id)}
                        >
                          {lastMsg?.fromMe && (
                            <svg
                              className="chat-reply-arrow"
                              width="14"
                              height="14"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.1"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-label="You replied"
                            >
                              <polyline points="9 14 4 9 9 4" />
                              <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
                            </svg>
                          )}
                          <span>{lastMsg ? lastMsg.text : 'Say hello'}</span>
                        </button>
                      </div>

                      <div className="chat-thread-end">
                        <div className="inbox-menu-wrap">
                          <button
                            type="button"
                            className="inbox-menu-btn chat-row-menu-btn"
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
                                      ? `Notifications unmuted for ${firstName}.`
                                      : `${firstName} is muted. You can still message anytime.`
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
                                  setDetailPerson(person);
                                }}
                              >
                                View profile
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
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}

                {!teamVeloDismissed && !chatSearch.trim() && (
                  <div className="chat-thread-row">
                    <button
                      type="button"
                      className="chat-thread-main-btn"
                      onClick={() => setTeamVeloOpen(true)}
                    >
                      <span className="chat-thread-avatar-wrap">
                        <span className="chat-thread-avatar team-velo-avatar-circle">
                          <VeloMark size={24} variant="light" boxed={false} />
                        </span>
                      </span>
                      <div className="chat-thread-body">
                        <div className="chat-thread-title-line">
                          <strong className="chat-thread-name team-velo-name-inline">
                            Team VELO
                            <svg width="16" height="16" viewBox="0 0 24 24" role="img" aria-label="Official verified account" style={{ display: 'inline-block', flexShrink: 0 }}>
                              <path d="M12 1.8 14.9 3.6 18.3 3.4 19.6 6.6 22.3 8.8 21.5 12 22.3 15.2 19.6 17.4 18.3 20.6 14.9 20.4 12 22.2 9.1 20.4 5.7 20.6 4.4 17.4 1.7 15.2 2.5 12 1.7 8.8 4.4 6.6 5.7 3.4 9.1 3.6 12 1.8Z" fill="#141414" />
                              <path d="m8.4 12.2 2.4 2.4 4.9-5" fill="none" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </strong>
                        </div>
                        <p className="chat-thread-preview">
                          Welcome to VELO! Come back here for tips to make sure you have the best possible experience.
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      className="inbox-menu-btn chat-row-menu-btn"
                      onClick={() => setTeamVeloDismissed(true)}
                      aria-label="Hide Team VELO message"
                      title="Hide"
                    >
                      ×
                    </button>
                  </div>
                )}

                {filteredMatchedProfiles.length === 0 && (
                  <div className="chat-empty-inline">
                    <h3>{chatSearch.trim() ? 'No matching chats' : 'Get Swiping'}</h3>
                    <p>
                      {chatSearch.trim()
                        ? 'Try searching another name, city, or keyword.'
                        : 'When you match with people in Swipe, they’ll appear here to chat.'}
                    </p>
                    {!chatSearch.trim() && (
                      <button
                        type="button"
                        className="btn-dark-pill"
                        style={{ maxWidth: 210, marginInline: 'auto' }}
                        onClick={() => setActiveTab('swipe')}
                      >
                        Start Swiping
                      </button>
                    )}
                  </div>
                )}
              </div>
            </section>
          </main>
        )
      ) : (
        <main className={`page-main page-main-narrow${profileSubView === 'main' ? ' has-profile-dock' : ''}`}>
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
                const sanitized = passportUnlocked ? next : { ...next, cityFilter: '' };
                setPrefs(sanitized);
                writeLocalState(PREFS_STORAGE_KEY, sanitized);
              }}
              onSettingsChange={next => {
                const sanitized =
                  !passportUnlocked && next.visibility === 'incognito'
                    ? { ...next, visibility: 'standard' as const }
                    : next;
                setSettings(sanitized);
                writeLocalState(SETTINGS_STORAGE_KEY, sanitized);
              }}
              onLogout={() => router.push('/auth')}
            />
          ) : (
            <>
              <div className="profile-top-bar">
                <div className="profile-identity">
                  <div className="profile-avatar-ring">
                    {guestPhotos[0] ? (
                      <Image unoptimized width={800} height={1000} src={guestPhotos[0]} alt="Member preview" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 20%' }} />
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
                <span className="profile-chip">💬 {extras.languages.length ? extras.languages.join(', ') : 'English'}</span>
              </div>

              <h2 className="profile-section-heading profile-photos-heading">My Photos</h2>
              <section className="profile-photos-card profile-photos-strip-card" aria-label="My Photos">
                <input
                  id="guest-slot1-upload"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={e => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
                      setToast('Choose a JPG, PNG, or WebP photo up to 5 MB.');
                      return;
                    }
                    const url = URL.createObjectURL(file);
                    setGuestPhotos(curr => [url, ...curr.slice(1)]);
                    setToast('Main profile photo updated!');
                  }}
                />
                <input
                  id="guest-extra-upload"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={e => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
                      setToast('Choose a JPG, PNG, or WebP photo up to 5 MB.');
                      return;
                    }
                    const url = URL.createObjectURL(file);
                    setGuestPhotos(curr => [...curr, url].slice(0, 6));
                    setToast('Photo added to your gallery!');
                  }}
                />

                <div className="profile-photos-strip-6">
                  {[0, 1, 2, 3, 4, 5].map(idx => {
                    const src = guestPhotos[idx];
                    const isFirst = idx === 0;
                    const isLast = idx === 5;
                    if (src) {
                      return (
                        <button
                          key={idx}
                          type="button"
                          className={`profile-strip-slot is-filled${isFirst ? ' is-first' : ''}${isLast ? ' is-last' : ''}`}
                          aria-label={isFirst ? 'Edit main profile photo' : `Edit photo ${idx + 1}`}
                          onClick={() => setGuestPhotosModalOpen(true)}
                        >
                          <Image
                            unoptimized
                            fill
                            sizes="140px"
                            src={src}
                            alt={isFirst ? 'Main profile photo' : `Sample photo ${idx + 1}`}
                            style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                          />
                        </button>
                      );
                    }
                    return (
                      <label
                        key={idx}
                        htmlFor={guestPhotos[0] ? 'guest-extra-upload' : 'guest-slot1-upload'}
                        className={`profile-strip-slot is-empty${isFirst ? ' is-first' : ''}${isLast ? ' is-last' : ''}`}
                        aria-label={`Add photo ${idx + 1}`}
                      >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                          <path d="M12 5v14M5 12h14" />
                        </svg>
                      </label>
                    );
                  })}
                </div>

                <div className="profile-photos-strip-foot">
                  <p className="profile-strip-tip">
                    <span className="profile-strip-info-dot" aria-hidden="true">i</span>
                    <span>
                      {guestPhotos.length >= 6
                        ? 'All 6 photos added. Looking great on VELO.'
                        : guestPhotos.length === 0
                          ? 'Let’s add up to 6 photos so people can get to know you.'
                          : `Let’s add ${6 - guestPhotos.length} more photo${6 - guestPhotos.length === 1 ? '' : 's'}, including a photo of you outdoors.`}
                    </span>
                  </p>
                  <button
                    type="button"
                    className="profile-strip-edit-btn"
                    onClick={() => setGuestPhotosModalOpen(true)}
                  >
                    Edit
                  </button>
                </div>
              </section>

              {guestPhotosModalOpen && typeof document !== 'undefined' && createPortal(
                <div
                  className="profile-editor-backdrop"
                  role="presentation"
                  onMouseDown={e => {
                    if (e.target === e.currentTarget) setGuestPhotosModalOpen(false);
                  }}
                >
                  <section
                    className="profile-form-card profile-photos-manager-modal"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Edit My Photos"
                  >
                    <div className="profile-photos-manager-head">
                      <div>
                        <h2>My Photos</h2>
                        <span className="tabular-nums">{guestPhotos.length} of 6 added</span>
                      </div>
                      <button
                        type="button"
                        className="my-boosts-close"
                        onClick={() => setGuestPhotosModalOpen(false)}
                        aria-label="Close photo manager"
                      >
                        ×
                      </button>
                    </div>
                    <div className="profile-photos-grid-6">
                      <div className="profile-photo-frame">
                        <label htmlFor="guest-slot1-upload" className={`profile-photo-label-btn${!guestPhotos[0] ? ' is-empty' : ''}`}>
                          {guestPhotos[0] ? (
                            <>
                              <Image unoptimized fill sizes="180px" src={guestPhotos[0]} alt="Main profile photo" style={{ objectFit: 'cover', objectPosition: 'center 20%' }} />
                              <span className="profile-photo-main-badge">Main</span>
                              <span className="profile-photo-change-pill">Change</span>
                            </>
                          ) : (
                            <strong style={{ fontSize: 12 }}>Add main</strong>
                          )}
                        </label>
                      </div>
                      {[1, 2, 3, 4, 5].map(idx => {
                        const src = guestPhotos[idx];
                        return src ? (
                          <div key={idx} className="profile-photo-frame">
                            <Image unoptimized fill sizes="180px" src={src} alt={`Sample photo ${idx + 1}`} style={{ objectFit: 'cover', objectPosition: 'center 20%' }} />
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
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                              <path d="M12 5v14M5 12h14" />
                            </svg>
                            <strong>Add photo</strong>
                          </label>
                        );
                      })}
                    </div>
                    <div className="profile-photos-manager-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          setGuestPhotosModalOpen(false);
                          setGuestEditOpen(true);
                        }}
                      >
                        Edit bio &amp; details
                      </button>
                      <button
                        type="button"
                        className="btn-dark-pill"
                        onClick={() => setGuestPhotosModalOpen(false)}
                      >
                        Done
                      </button>
                    </div>
                  </section>
                </div>,
                document.body
              )}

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

              <div style={{ height: 14 }} aria-hidden="true" />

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
              <ProfileUpgradeDock
                tier={verifiedTier}
                boostActive={boostActive}
                superLikesCount={0}
                boostsCount={0}
                onOpenBanner={() => {
                  setTierInitial(verifiedTier === 'free' ? 'plus' : verifiedTier);
                  setTierPrompt(undefined);
                  setTierOpen(true);
                }}
                onOpenSuperLikes={() => setSuperLikesOpen(true)}
                onOpenBoosts={() => setMyBoostsOpen(true)}
                onOpenSubscriptions={() => setSubscriptionsOpen(true)}
              />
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
              <Image unoptimized width={800} height={1000} src={impressionTarget.images[0]} alt={impressionTarget.name} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 20%' }} />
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
          passportUnlocked={passportUnlocked}
          onChange={next => {
            const sanitized = passportUnlocked ? next : { ...next, cityFilter: '' };
            setPrefs(sanitized);
            writeLocalState(PREFS_STORAGE_KEY, sanitized);
          }}
          onReset={() => {
            setPrefs(DEFAULT_PREFS);
            writeLocalState(PREFS_STORAGE_KEY, DEFAULT_PREFS);
            setExploreFilter(null);
            setZodiacFilter('All Signs');
            setFeedMode('foryou');
            setPrefsOpen(false);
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

      {superLikesOpen && (
        <SuperLikesSheet
          onOpenGold={() => {
            setSuperLikesOpen(false);
            setTierInitial('gold');
            setTierPrompt(undefined);
            setTierOpen(true);
          }}
          onClose={() => setSuperLikesOpen(false)}
        />
      )}

      {myBoostsOpen && (
        <MyBoostsSheet
          boostsLeft={0}
          primetimeLeft={0}
          boostActive={boostActive}
          onGetMore={() => {
            setMyBoostsOpen(false);
            setBoostOpen(true);
          }}
          onClose={() => setMyBoostsOpen(false)}
        />
      )}

      {boostOpen && (
        <BoostSheet
          boostActive={boostActive}
          avatarUrl={guestPhotos[0] || undefined}
          onOpenGold={() => {
            setBoostOpen(false);
            setTierInitial('gold');
            setTierPrompt(undefined);
            setTierOpen(true);
          }}
          onClose={() => setBoostOpen(false)}
        />
      )}

      {subscriptionsOpen && (
        <MySubscriptionSheet
          currentTier={verifiedTier}
          initialTier={verifiedTier === 'free' ? 'plus' : verifiedTier}
          onSelectTier={selectedTier => {
            setSubscriptionsOpen(false);
            setTierInitial(selectedTier);
            setTierPrompt(undefined);
            setTierOpen(true);
          }}
          onClose={() => setSubscriptionsOpen(false)}
        />
      )}

      {tierOpen && (
        <TierPerksSheet
          initialTier={tierInitial}
          promptReason={tierPrompt}
          onClose={() => {
            setTierOpen(false);
            setTierPrompt(undefined);
          }}
        />
      )}

      {teamVeloOpen && (
        <div className="team-velo-modal-overlay" role="dialog" aria-modal="true" aria-label="Team VELO">
          <div className="team-velo-screen">
            <header className="team-velo-header">
              <button
                type="button"
                className="team-velo-back-btn"
                onClick={() => {
                  setTeamVeloMenuOpen(false);
                  setTeamVeloOpen(false);
                }}
                aria-label="Back to messages"
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="19" y1="12" x2="5" y2="12" />
                  <polyline points="12 19 5 12 12 5" />
                </svg>
              </button>

              <span className="team-velo-avatar-circle is-header" aria-hidden="true">
                <VeloMark size={20} variant="light" boxed={false} />
              </span>

              <div className="team-velo-title-group">
                <h1>Team VELO</h1>
                <svg width="19" height="19" viewBox="0 0 24 24" role="img" aria-label="Official verified account" style={{ display: 'inline-block', flexShrink: 0 }}>
                  <path d="M12 1.8 14.9 3.6 18.3 3.4 19.6 6.6 22.3 8.8 21.5 12 22.3 15.2 19.6 17.4 18.3 20.6 14.9 20.4 12 22.2 9.1 20.4 5.7 20.6 4.4 17.4 1.7 15.2 2.5 12 1.7 8.8 4.4 6.6 5.7 3.4 9.1 3.6 12 1.8Z" fill="#141414" />
                  <path d="m8.4 12.2 2.4 2.4 4.9-5" fill="none" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>

              <div className="team-velo-menu-wrap">
                <button
                  type="button"
                  className="team-velo-dots-btn"
                  aria-label="Conversation options"
                  aria-expanded={teamVeloMenuOpen}
                  onClick={() => setTeamVeloMenuOpen(curr => !curr)}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <circle cx="12" cy="5" r="2" />
                    <circle cx="12" cy="12" r="2" />
                    <circle cx="12" cy="19" r="2" />
                  </svg>
                </button>
                {teamVeloMenuOpen && (
                  <div className="team-velo-dropdown" role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setTeamVeloMenuOpen(false);
                        setTeamVeloOpen(false);
                        setActiveTab('swipe');
                      }}
                    >
                      Start Swiping
                    </button>
                    <Link href="/privacy" role="menuitem" onClick={() => setTeamVeloMenuOpen(false)}>
                      Privacy Policy
                    </Link>
                    <Link href="/terms" role="menuitem" onClick={() => setTeamVeloMenuOpen(false)}>
                      Terms &amp; Conditions
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setTeamVeloMenuOpen(false);
                        setTeamVeloOpen(false);
                      }}
                    >
                      Back to messages
                    </button>
                  </div>
                )}
              </div>
            </header>

            <div className="team-velo-canvas">
              <div className="team-velo-thread-bottom">
                <p className="team-velo-timestamp">
                  <strong>Friday</strong> 2:00PM
                </p>
                <div className="team-velo-msg-row">
                  <span className="team-velo-avatar-circle is-msg" aria-hidden="true">
                    <VeloMark size={16} variant="light" boxed={false} />
                  </span>
                  <div className="team-velo-bubble-wrap">
                    <div className="team-velo-bubble">
                      Welcome to VELO! Come back here for tips to make sure you have the best possible experience. And when in doubt? Swipe Right.
                    </div>
                    <svg className="team-velo-bubble-tail" width="16" height="14" viewBox="0 0 16 14" aria-hidden="true">
                      <path d="M5 0C5 5.5 2.5 9.8 0 12.2c5.4-.4 10.6-2.5 14.5-6.2L5 0Z" fill="#e2e2df" />
                    </svg>
                  </div>
                </div>
              </div>
            </div>
          </div>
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
