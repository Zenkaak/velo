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
  verifiedOnly: boolean;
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
  photoCaptions: Record<string, string>;
  interests: string[];
  height: string;
  jobTitle: string;
  relationshipGoal: string;
  languages: string[];
  prompt3Title: string;
  prompt3Answer: string;
  photoPromptTitle: string;
  photoPromptCaption: string;
  voicePromptTitle: string;
  voiceAudioUrl: string;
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
  isVerified: boolean;
  verifiedAt: string;
  verificationEngine: string;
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
  freeTonightUntil: string;
  freeTonightVibe: string;
  freeTonightWindow: '' | 'tonight' | 'weekend' | 'week';
  membershipTier: 'free' | 'plus' | 'gold' | 'platinum';
  mutedMatchIds: string[];
  autoArchiveSilentChats: boolean;
  autoArchiveHours: 48 | 72 | 168;
  activeCapEnabled: boolean;
  trustedContactName: string;
  trustedContactPhone: string;
  quietHoursEnabled: boolean;
  quietHoursStart: number;
  quietHoursEnd: number;
  speedDateReminder: boolean;
};

export type VeloFriend = {
  id: string;
  name: string;
  handle: string;
  vibe: string;
};

export type RewardMilestoneStatus = {
  key: 'video_verified' | 'story_voice_complete' | 'first_friend_vouch';
  title: string;
  description: string;
  reward_type: 'super_like' | 'boost';
  amount: number;
  eligible: boolean;
  claimed: boolean;
};

export const DEFAULT_PREFS: VeloPrefsState = {
  lookingForAudience: 'Everyone',
  cityFilter: '',
  maxDistance: 50,
  distanceOnlyInRange: true,
  ageMin: 18,
  ageMax: 65,
  ageOnlyInRange: true,
  minPhotos: 1,
  hasBioOnly: false,
  verifiedOnly: false,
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
  photoCaptions: {},
  interests: [],
  height: '',
  jobTitle: '',
  relationshipGoal: 'Long-term partner',
  languages: ['English'],
  prompt3Title: 'Two truths and a lie',
  prompt3Answer: '',
  photoPromptTitle: 'Me 80% of the time',
  photoPromptCaption: '',
  voicePromptTitle: 'A quick voice intro from me',
  voiceAudioUrl: '',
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
  currentlyInto: '',
  movieNight: '',
  watching: '',
  rootingFor: '',
  playing: '',
  listening: '',
  topArtists: '',
  duolingoConnected: false,
  duolingoCourse: '',
  spotifyConnected: false,
  isVerified: false,
  verifiedAt: '',
  verificationEngine: '',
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
  phoneNumber: '',
  phoneConnected: false,
  boostExpiresAt: '',
  freeTonightUntil: '',
  freeTonightVibe: '',
  freeTonightWindow: '',
  membershipTier: 'free',
  mutedMatchIds: [],
  autoArchiveSilentChats: true,
  autoArchiveHours: 72,
  activeCapEnabled: false,
  trustedContactName: '',
  trustedContactPhone: '',
  quietHoursEnabled: true,
  quietHoursStart: 22,
  quietHoursEnd: 7,
  speedDateReminder: false,
};

export const PREFS_STORAGE_KEY = 'velo_prefs_state_v1';
export const PROFILE_EXTRAS_KEY = 'velo_profile_extras_v1';
export const SETTINGS_STORAGE_KEY = 'velo_settings_state_v1';
export const FRIENDS_STORAGE_KEY = 'velo_double_date_friends_v1';
export const PROFILE_CACHE_KEY = 'velo_profile_cache_v1';

const VALID_TIERS = new Set<VeloSettingsState['membershipTier']>(['free', 'plus', 'gold', 'platinum']);
const VALID_VISIBILITY = new Set<VeloSettingsState['visibility']>(['standard', 'incognito']);
const VALID_APPEARANCE = new Set<VeloSettingsState['appearance']>(['system', 'light', 'dark']);
const VALID_AUTOPLAY = new Set<VeloSettingsState['autoplayVideos']>(['wifi_mobile', 'wifi', 'never']);
const VALID_DISTANCE_UNITS = new Set<VeloSettingsState['distanceUnit']>(['km', 'mi']);
const VALID_IRL_WINDOWS = new Set<VeloSettingsState['freeTonightWindow']>(['', 'tonight', 'weekend', 'week']);
const VALID_SORT_ORDERS = new Set<string>(['recommended', 'age-youngest', 'age-oldest', 'name']);

export function hasGoldAccess(tier?: VeloSettingsState['membershipTier'] | string | null): boolean {
  return tier === 'gold' || tier === 'platinum';
}

export function audienceToInterestedIn(audience?: string | null): string {
  const lower = (audience ?? '').trim().toLowerCase();
  if (lower === 'women' || lower === 'men' || lower === 'non-binary' || lower === 'everyone') {
    return lower;
  }
  return 'everyone';
}

export function interestedInToAudience(interestedIn?: string[] | string | null): string {
  const raw = Array.isArray(interestedIn) ? interestedIn[0] : interestedIn;
  const lower = (raw ?? '').trim().toLowerCase();
  if (lower === 'women') return 'Women';
  if (lower === 'men') return 'Men';
  if (lower === 'non-binary') return 'Non-binary';
  return 'Everyone';
}

export function hasExplicitAudience(input: unknown): boolean {
  if (!isPlainObject(input) || typeof input.lookingForAudience !== 'string') return false;
  const lower = input.lookingForAudience.trim().toLowerCase();
  return lower === 'women' || lower === 'men' || lower === 'non-binary' || lower === 'everyone';
}

export function normalizeAudienceLabel(value: unknown, fallback = DEFAULT_PREFS.lookingForAudience): string {
  if (typeof value !== 'string') return fallback;
  const lower = value.trim().toLowerCase();
  if (lower === 'women') return 'Women';
  if (lower === 'men') return 'Men';
  if (lower === 'non-binary') return 'Non-binary';
  if (lower === 'everyone') return 'Everyone';
  return fallback;
}

export const UNLIMITED_DISTANCE = 0;
export const MAX_DISTANCE_SLIDER_KM = 500;
export const MAX_DISTANCE_SLIDER_MI = 310;

export function isUnlimitedDistance(maxDistance?: number | null): boolean {
  return typeof maxDistance === 'number' && Number.isFinite(maxDistance) && maxDistance <= 0;
}

export function formatDistanceLimit(maxDistance: number, unit: 'km' | 'mi'): string {
  return isUnlimitedDistance(maxDistance) ? 'No limit' : `${maxDistance} ${unit}`;
}

export function maxDistanceToKm(maxDistance: number, unit: 'km' | 'mi'): number {
  if (isUnlimitedDistance(maxDistance)) return Number.POSITIVE_INFINITY;
  const safe = Number.isFinite(maxDistance) ? Math.max(1, maxDistance) : 50;
  return unit === 'km' ? safe : safe * 1.60934;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function toStringArray(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function toUniqueTrimmedStringArray(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function toStringValue(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function toBooleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function toNumberValue(value: unknown, fallback: number, min: number, max: number): number {
  if (value === null || value === undefined || typeof value === 'boolean') return fallback;
  if (typeof value === 'string' && value.trim().length === 0) return fallback;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function isSafeImageUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return /^(\/[^/]|https?:\/\/|blob:|data:image\/)/i.test(trimmed);
}

export function safeRandomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`;
}

export function normalizePrefs(input: unknown): VeloPrefsState {
  const src = isPlainObject(input) ? input : {};
  const ageMin = Math.round(toNumberValue(src.ageMin, DEFAULT_PREFS.ageMin, 18, 99));
  const ageMax = Math.max(ageMin, Math.round(toNumberValue(src.ageMax, DEFAULT_PREFS.ageMax, 18, 100)));
  const hasExplicitDistance =
    (typeof src.maxDistance === 'number' && Number.isFinite(src.maxDistance)) ||
    (typeof src.maxDistance === 'string' && src.maxDistance.trim().length > 0);
  const parsedDistance = hasExplicitDistance ? Number(src.maxDistance) : Number.NaN;
  const maxDistance =
    Number.isFinite(parsedDistance) && parsedDistance <= 0
      ? UNLIMITED_DISTANCE
      : Math.round(toNumberValue(src.maxDistance, DEFAULT_PREFS.maxDistance, 1, 25000));
  const rawSort = typeof src.sortOrder === 'string' ? src.sortOrder.trim().toLowerCase() : '';
  const sortOrder = VALID_SORT_ORDERS.has(rawSort) ? rawSort : DEFAULT_PREFS.sortOrder;
  return {
    lookingForAudience: normalizeAudienceLabel(src.lookingForAudience, DEFAULT_PREFS.lookingForAudience),
    cityFilter: toStringValue(src.cityFilter, DEFAULT_PREFS.cityFilter).trim(),
    maxDistance,
    distanceOnlyInRange: toBooleanValue(src.distanceOnlyInRange, DEFAULT_PREFS.distanceOnlyInRange),
    ageMin,
    ageMax,
    ageOnlyInRange: toBooleanValue(src.ageOnlyInRange, DEFAULT_PREFS.ageOnlyInRange),
    minPhotos: Math.round(toNumberValue(src.minPhotos, DEFAULT_PREFS.minPhotos, 1, 6)),
    hasBioOnly: toBooleanValue(src.hasBioOnly, DEFAULT_PREFS.hasBioOnly),
    verifiedOnly: toBooleanValue(src.verifiedOnly, DEFAULT_PREFS.verifiedOnly),
    sortOrder,
    selectedInterests: toUniqueTrimmedStringArray(src.selectedInterests, DEFAULT_PREFS.selectedInterests),
    selectedLanguages: toUniqueTrimmedStringArray(src.selectedLanguages, DEFAULT_PREFS.selectedLanguages),
    lookingForGoal: toStringValue(src.lookingForGoal, DEFAULT_PREFS.lookingForGoal).trim(),
    zodiac: toStringValue(src.zodiac, DEFAULT_PREFS.zodiac).trim(),
    education: toStringValue(src.education, DEFAULT_PREFS.education).trim(),
    familyPlans: toStringValue(src.familyPlans, DEFAULT_PREFS.familyPlans).trim(),
    communicationStyle: toStringValue(src.communicationStyle, DEFAULT_PREFS.communicationStyle).trim(),
    loveStyle: toStringValue(src.loveStyle, DEFAULT_PREFS.loveStyle).trim(),
    pets: toStringValue(src.pets, DEFAULT_PREFS.pets).trim(),
    drinking: toStringValue(src.drinking, DEFAULT_PREFS.drinking).trim(),
    smoking: toStringValue(src.smoking, DEFAULT_PREFS.smoking).trim(),
    workout: toStringValue(src.workout, DEFAULT_PREFS.workout).trim(),
    socialMedia: toStringValue(src.socialMedia, DEFAULT_PREFS.socialMedia).trim(),
    connectSpotify: toBooleanValue(src.connectSpotify, DEFAULT_PREFS.connectSpotify),
    connectDuolingo: toBooleanValue(src.connectDuolingo, DEFAULT_PREFS.connectDuolingo),
  };
}

export function normalizeProfileExtras(input: unknown): VeloProfileExtras {
  const src = isPlainObject(input) ? input : {};
  const rawLanguages = toStringArray(src.languages, DEFAULT_PROFILE_EXTRAS.languages);
  const rawCaptions = isPlainObject(src.photoCaptions) ? src.photoCaptions : {};
  const photoCaptions: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawCaptions)) {
    if (typeof v === 'string' && v.trim() && isSafeImageUrl(k)) {
      photoCaptions[k] = v.trim().slice(0, 120);
    }
  }
  return {
    extraPhotos: toStringArray(src.extraPhotos, DEFAULT_PROFILE_EXTRAS.extraPhotos).filter(isSafeImageUrl),
    photoCaptions,
    interests: toStringArray(src.interests, DEFAULT_PROFILE_EXTRAS.interests),
    height: toStringValue(src.height, DEFAULT_PROFILE_EXTRAS.height),
    jobTitle: toStringValue(src.jobTitle, DEFAULT_PROFILE_EXTRAS.jobTitle),
    relationshipGoal: toStringValue(src.relationshipGoal, DEFAULT_PROFILE_EXTRAS.relationshipGoal) || DEFAULT_PROFILE_EXTRAS.relationshipGoal,
    languages: rawLanguages.length ? rawLanguages : [...DEFAULT_PROFILE_EXTRAS.languages],
    prompt3Title: toStringValue(src.prompt3Title, DEFAULT_PROFILE_EXTRAS.prompt3Title) || DEFAULT_PROFILE_EXTRAS.prompt3Title,
    prompt3Answer: toStringValue(src.prompt3Answer, DEFAULT_PROFILE_EXTRAS.prompt3Answer),
    photoPromptTitle: toStringValue(src.photoPromptTitle, DEFAULT_PROFILE_EXTRAS.photoPromptTitle) || DEFAULT_PROFILE_EXTRAS.photoPromptTitle,
    photoPromptCaption: toStringValue(src.photoPromptCaption, DEFAULT_PROFILE_EXTRAS.photoPromptCaption),
    voicePromptTitle: toStringValue(src.voicePromptTitle, DEFAULT_PROFILE_EXTRAS.voicePromptTitle) || DEFAULT_PROFILE_EXTRAS.voicePromptTitle,
    voiceAudioUrl: typeof src.voiceAudioUrl === 'string' && /^(https?:\/\/|blob:)/i.test(src.voiceAudioUrl.trim()) ? src.voiceAudioUrl.trim() : '',
    zodiac: toStringValue(src.zodiac, DEFAULT_PROFILE_EXTRAS.zodiac),
    education: toStringValue(src.education, DEFAULT_PROFILE_EXTRAS.education),
    familyPlans: toStringValue(src.familyPlans, DEFAULT_PROFILE_EXTRAS.familyPlans),
    communicationStyle: toStringValue(src.communicationStyle, DEFAULT_PROFILE_EXTRAS.communicationStyle),
    loveStyle: toStringValue(src.loveStyle, DEFAULT_PROFILE_EXTRAS.loveStyle),
    pets: toStringValue(src.pets, DEFAULT_PROFILE_EXTRAS.pets),
    drinking: toStringValue(src.drinking, DEFAULT_PROFILE_EXTRAS.drinking),
    smoking: toStringValue(src.smoking, DEFAULT_PROFILE_EXTRAS.smoking),
    workout: toStringValue(src.workout, DEFAULT_PROFILE_EXTRAS.workout),
    socialMedia: toStringValue(src.socialMedia, DEFAULT_PROFILE_EXTRAS.socialMedia),
    currentlyInto: toStringValue(src.currentlyInto, DEFAULT_PROFILE_EXTRAS.currentlyInto),
    movieNight: toStringValue(src.movieNight, DEFAULT_PROFILE_EXTRAS.movieNight),
    watching: toStringValue(src.watching, DEFAULT_PROFILE_EXTRAS.watching),
    rootingFor: toStringValue(src.rootingFor, DEFAULT_PROFILE_EXTRAS.rootingFor),
    playing: toStringValue(src.playing, DEFAULT_PROFILE_EXTRAS.playing),
    listening: toStringValue(src.listening, DEFAULT_PROFILE_EXTRAS.listening),
    topArtists: toStringValue(src.topArtists, DEFAULT_PROFILE_EXTRAS.topArtists),
    duolingoConnected: toBooleanValue(src.duolingoConnected, DEFAULT_PROFILE_EXTRAS.duolingoConnected),
    duolingoCourse: toStringValue(src.duolingoCourse, DEFAULT_PROFILE_EXTRAS.duolingoCourse),
    spotifyConnected: toBooleanValue(src.spotifyConnected, DEFAULT_PROFILE_EXTRAS.spotifyConnected),
    isVerified: toBooleanValue(src.isVerified, DEFAULT_PROFILE_EXTRAS.isVerified),
    verifiedAt: toStringValue(src.verifiedAt, DEFAULT_PROFILE_EXTRAS.verifiedAt),
    verificationEngine: toStringValue(src.verificationEngine, DEFAULT_PROFILE_EXTRAS.verificationEngine),
  };
}

export function normalizeSettings(input: unknown): VeloSettingsState {
  const src = isPlainObject(input) ? input : {};
  const tier = typeof src.membershipTier === 'string' && VALID_TIERS.has(src.membershipTier as VeloSettingsState['membershipTier'])
    ? (src.membershipTier as VeloSettingsState['membershipTier'])
    : DEFAULT_SETTINGS.membershipTier;
  const visibility = typeof src.visibility === 'string' && VALID_VISIBILITY.has(src.visibility as VeloSettingsState['visibility'])
    ? (src.visibility as VeloSettingsState['visibility'])
    : DEFAULT_SETTINGS.visibility;
  const appearance = typeof src.appearance === 'string' && VALID_APPEARANCE.has(src.appearance as VeloSettingsState['appearance'])
    ? (src.appearance as VeloSettingsState['appearance'])
    : DEFAULT_SETTINGS.appearance;
  const autoplayVideos = typeof src.autoplayVideos === 'string' && VALID_AUTOPLAY.has(src.autoplayVideos as VeloSettingsState['autoplayVideos'])
    ? (src.autoplayVideos as VeloSettingsState['autoplayVideos'])
    : DEFAULT_SETTINGS.autoplayVideos;
  const distanceUnit = typeof src.distanceUnit === 'string' && VALID_DISTANCE_UNITS.has(src.distanceUnit as VeloSettingsState['distanceUnit'])
    ? (src.distanceUnit as VeloSettingsState['distanceUnit'])
    : DEFAULT_SETTINGS.distanceUnit;
  return {
    visibility,
    enableDiscovery: toBooleanValue(src.enableDiscovery, DEFAULT_SETTINGS.enableDiscovery),
    photoVerifiedChat: toBooleanValue(src.photoVerifiedChat, DEFAULT_SETTINGS.photoVerifiedChat),
    appearance,
    swipeHaptics: toBooleanValue(src.swipeHaptics, DEFAULT_SETTINGS.swipeHaptics),
    autoplayVideos,
    username: toStringValue(src.username, DEFAULT_SETTINGS.username),
    activeStatus: toBooleanValue(src.activeStatus, DEFAULT_SETTINGS.activeStatus),
    recentlyActiveStatus: toBooleanValue(src.recentlyActiveStatus, DEFAULT_SETTINGS.recentlyActiveStatus),
    emailAlerts: toBooleanValue(src.emailAlerts, DEFAULT_SETTINGS.emailAlerts),
    pushAlerts: toBooleanValue(src.pushAlerts, DEFAULT_SETTINGS.pushAlerts),
    smsAlerts: toBooleanValue(src.smsAlerts, DEFAULT_SETTINGS.smsAlerts),
    distanceUnit,
    blockedContacts: toStringArray(src.blockedContacts, DEFAULT_SETTINGS.blockedContacts),
    phoneNumber: toStringValue(src.phoneNumber, DEFAULT_SETTINGS.phoneNumber),
    phoneConnected: toBooleanValue(src.phoneConnected, DEFAULT_SETTINGS.phoneConnected),
    boostExpiresAt: toStringValue(src.boostExpiresAt, DEFAULT_SETTINGS.boostExpiresAt),
    freeTonightUntil: toStringValue(src.freeTonightUntil, DEFAULT_SETTINGS.freeTonightUntil),
    freeTonightVibe: toStringValue(src.freeTonightVibe, DEFAULT_SETTINGS.freeTonightVibe),
    freeTonightWindow:
      typeof src.freeTonightWindow === 'string' &&
      VALID_IRL_WINDOWS.has(src.freeTonightWindow as VeloSettingsState['freeTonightWindow'])
        ? (src.freeTonightWindow as VeloSettingsState['freeTonightWindow'])
        : DEFAULT_SETTINGS.freeTonightWindow,
    membershipTier: tier,
    mutedMatchIds: toStringArray(src.mutedMatchIds, DEFAULT_SETTINGS.mutedMatchIds),
    autoArchiveSilentChats: toBooleanValue(src.autoArchiveSilentChats, DEFAULT_SETTINGS.autoArchiveSilentChats),
    autoArchiveHours: src.autoArchiveHours === 168 ? 168 : src.autoArchiveHours === 48 ? 48 : 72,
    activeCapEnabled: toBooleanValue(src.activeCapEnabled, DEFAULT_SETTINGS.activeCapEnabled),
    trustedContactName: toStringValue(src.trustedContactName, DEFAULT_SETTINGS.trustedContactName).slice(0, 60),
    trustedContactPhone: toStringValue(src.trustedContactPhone, DEFAULT_SETTINGS.trustedContactPhone).slice(0, 32),
    quietHoursEnabled: toBooleanValue(src.quietHoursEnabled, DEFAULT_SETTINGS.quietHoursEnabled),
    quietHoursStart:
      typeof src.quietHoursStart === 'number' && Number.isFinite(src.quietHoursStart)
        ? Math.min(23, Math.max(0, Math.round(src.quietHoursStart)))
        : DEFAULT_SETTINGS.quietHoursStart,
    quietHoursEnd:
      typeof src.quietHoursEnd === 'number' && Number.isFinite(src.quietHoursEnd)
        ? Math.min(23, Math.max(0, Math.round(src.quietHoursEnd)))
        : DEFAULT_SETTINGS.quietHoursEnd,
    speedDateReminder: toBooleanValue(src.speedDateReminder, DEFAULT_SETTINGS.speedDateReminder),
  };
}

const cacheClearListeners = new Set<() => void>();

export function registerVeloCacheClearer(fn: () => void): () => void {
  cacheClearListeners.add(fn);
  return () => {
    cacheClearListeners.delete(fn);
  };
}

export function clearVeloLocalCaches() {
  for (const clear of cacheClearListeners) {
    try {
      clear();
    } catch {
      // Ignore cache listener errors
    }
  }
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PROFILE_CACHE_KEY);
    window.localStorage.removeItem(PREFS_STORAGE_KEY);
    window.localStorage.removeItem(PROFILE_EXTRAS_KEY);
    window.localStorage.removeItem(SETTINGS_STORAGE_KEY);
    window.localStorage.removeItem(FRIENDS_STORAGE_KEY);
    window.sessionStorage.removeItem('velo_geo_synced_v1');
  } catch {
    // Ignore storage access errors in private browsing
  }
}

export function readLocalState<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return fallback;
    if (key === PREFS_STORAGE_KEY) return normalizePrefs(parsed) as unknown as T;
    if (key === PROFILE_EXTRAS_KEY) return normalizeProfileExtras(parsed) as unknown as T;
    if (key === SETTINGS_STORAGE_KEY) return normalizeSettings(parsed) as unknown as T;
    const merged: Record<string, unknown> = { ...(fallback as Record<string, unknown>) };
    for (const [k, v] of Object.entries(parsed)) {
      if (v !== null && v !== undefined) merged[k] = v;
    }
    return merged as T;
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
