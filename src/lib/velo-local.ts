'use client';

export type VeloPrefsState = {
  lookingForAudience: string;
  cityFilter: string;
  maxDistance: number;
  distanceOnlyInRange: boolean;
  ageMin: number;
  ageMax: number;
  ageOnlyInRange: boolean;
  minPhotos: number;
  hasBioOnly: boolean;
  sortOrder: string;
  selectedInterests: string[];
  selectedLanguages: string[];
  lookingForGoal: string;
  zodiac: string;
  education: string;
  familyPlans: string;
  communicationStyle: string;
  loveStyle: string;
  pets: string;
  drinking: string;
  smoking: string;
  workout: string;
  socialMedia: string;
  connectSpotify: boolean;
  connectDuolingo: boolean;
};

export type VeloProfileExtras = {
  extraPhotos: string[];
  interests: string[];
  height: string;
  jobTitle: string;
  relationshipGoal: string;
  languages: string[];
  prompt3Title: string;
  prompt3Answer: string;
  photoPromptTitle: string;
  photoPromptCaption: string;
  zodiac: string;
  education: string;
  familyPlans: string;
  communicationStyle: string;
  loveStyle: string;
  pets: string;
  drinking: string;
  smoking: string;
  workout: string;
  socialMedia: string;
  currentlyInto: string;
  movieNight: string;
  watching: string;
  rootingFor: string;
  playing: string;
  listening: string;
  topArtists: string;
  duolingoConnected: boolean;
  duolingoCourse: string;
  spotifyConnected: boolean;
};

export type VeloSettingsState = {
  visibility: 'standard' | 'incognito';
  enableDiscovery: boolean;
  photoVerifiedChat: boolean;
  appearance: 'system' | 'light' | 'dark';
  swipeHaptics: boolean;
  autoplayVideos: 'wifi_mobile' | 'wifi' | 'never';
  username: string;
  activeStatus: boolean;
  recentlyActiveStatus: boolean;
  emailAlerts: boolean;
  pushAlerts: boolean;
  smsAlerts: boolean;
  distanceUnit: 'km' | 'mi';
  blockedContacts: string[];
  phoneNumber: string;
  phoneConnected: boolean;
  boostExpiresAt: string;
};

export type VeloFriend = {
  id: string;
  name: string;
  handle: string;
  vibe: string;
};

export const DEFAULT_PREFS: VeloPrefsState = {
  lookingForAudience: 'Everyone',
  cityFilter: '',
  maxDistance: 50,
  distanceOnlyInRange: true,
  ageMin: 18,
  ageMax: 65,
  ageOnlyInRange: false,
  minPhotos: 1,
  hasBioOnly: false,
  sortOrder: 'recommended',
  selectedInterests: [],
  selectedLanguages: [],
  lookingForGoal: '',
  zodiac: '',
  education: '',
  familyPlans: '',
  communicationStyle: '',
  loveStyle: '',
  pets: '',
  drinking: '',
  smoking: '',
  workout: '',
  socialMedia: '',
  connectSpotify: false,
  connectDuolingo: false,
};

export const DEFAULT_PROFILE_EXTRAS: VeloProfileExtras = {
  extraPhotos: [],
  interests: [],
  height: '',
  jobTitle: '',
  relationshipGoal: 'Long-term partner',
  languages: ['English'],
  prompt3Title: 'Two truths and a lie',
  prompt3Answer: '',
  photoPromptTitle: 'Me 80% of the time',
  photoPromptCaption: '',
  zodiac: 'Scorpio',
  education: 'In College',
  familyPlans: 'Open to kids',
  communicationStyle: 'Big time texter',
  loveStyle: 'Thoughtful gestures',
  pets: 'Dog',
  drinking: 'Socially',
  smoking: 'Non-smoker',
  workout: 'Sometimes',
  socialMedia: 'Passive scroller',
  currentlyInto: 'Analog cameras & espresso',
  movieNight: 'Sci-fi & indie cinema',
  watching: 'Late night documentaries',
  rootingFor: 'Weekend marathoners',
  playing: 'Board games & tennis',
  listening: 'Soul & afro-house',
  topArtists: 'Burna Boy, SZA, Kaytranada',
  duolingoConnected: false,
  duolingoCourse: 'French · 42 day streak',
  spotifyConnected: false,
};

export const DEFAULT_SETTINGS: VeloSettingsState = {
  visibility: 'standard',
  enableDiscovery: true,
  photoVerifiedChat: false,
  appearance: 'system',
  swipeHaptics: true,
  autoplayVideos: 'wifi_mobile',
  username: '',
  activeStatus: true,
  recentlyActiveStatus: true,
  emailAlerts: true,
  pushAlerts: true,
  smsAlerts: false,
  distanceUnit: 'mi',
  blockedContacts: [],
  phoneNumber: '+254 712 000 184',
  phoneConnected: true,
  boostExpiresAt: '',
};

export const PREFS_STORAGE_KEY = 'velo_prefs_state_v1';
export const PROFILE_EXTRAS_KEY = 'velo_profile_extras_v1';
export const SETTINGS_STORAGE_KEY = 'velo_settings_state_v1';
export const FRIENDS_STORAGE_KEY = 'velo_double_date_friends_v1';

export function readLocalState<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as Partial<T>) };
  } catch {
    return fallback;
  }
}

export function readLocalArray<T>(key: string, fallback: T[]): T[] {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

export function writeLocalState<T>(key: string, value: T) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota or private mode
  }
}
