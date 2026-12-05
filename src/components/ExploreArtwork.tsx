'use client';

export type ExploreArtId =
  | 'coffee'
  | 'datenight'
  | 'longterm'
  | 'commitment'
  | 'thrill'
  | 'nature'
  | 'freetonight'
  | 'shortterm'
  | 'newfriends'
  | 'verified'
  | 'wantskids'
  | 'travel'
  | 'binge'
  | 'sporty'
  | 'creatives'
  | 'foodies'
  | 'selfcare'
  | 'gamers'
  | 'animalparents'
  | 'city';

export type ExploreCategoryDef = {
  id: string;
  dbId: string;
  title: string;
  art: ExploreArtId;
  countKey?: string;
};

export const EXPLORE_CATEGORIES_LIST: ExploreCategoryDef[] = [
  { id: 'coffee', dbId: 'coffee', title: 'Coffee Date', art: 'coffee', countKey: 'coffee' },
  { id: 'datenight', dbId: 'datenight', title: 'Date Night', art: 'datenight', countKey: 'datenight' },
  { id: 'longterm', dbId: 'longterm', title: 'Long-term partner', art: 'longterm', countKey: 'longterm' },
  { id: 'commitment', dbId: 'commitment', title: 'Serious commitment', art: 'commitment', countKey: 'commitment' },
  { id: 'thrill', dbId: 'thrill', title: 'Thrill Seekers', art: 'thrill', countKey: 'thrill' },
  { id: 'nature', dbId: 'nature', title: 'Nature Lovers', art: 'nature', countKey: 'nature' },
  { id: 'freetonight', dbId: 'freetonight', title: 'Free Tonight', art: 'freetonight', countKey: 'freetonight' },
  { id: 'shortterm', dbId: 'shortterm', title: 'Short-term fun', art: 'shortterm', countKey: 'shortterm' },
  { id: 'newfriends', dbId: 'newfriends', title: 'New friends', art: 'newfriends', countKey: 'newfriends' },
  { id: 'verified', dbId: 'verified', title: 'Video Verified', art: 'verified', countKey: 'verified' },
  { id: 'wantskids', dbId: 'wantskids', title: 'Wants Kids', art: 'wantskids', countKey: 'wantskids' },
  { id: 'travel', dbId: 'travel', title: 'Travel', art: 'travel', countKey: 'travel' },
  { id: 'binge', dbId: 'binge', title: 'Binge Watchers', art: 'binge', countKey: 'binge' },
  { id: 'sporty', dbId: 'sporty', title: 'Sporty', art: 'sporty', countKey: 'sporty' },
  { id: 'creatives', dbId: 'creatives', title: 'Creatives', art: 'creatives', countKey: 'creatives' },
  { id: 'foodies', dbId: 'foodies', title: 'Foodies', art: 'foodies', countKey: 'foodies' },
  { id: 'selfcare', dbId: 'selfcare', title: 'Self Care', art: 'selfcare', countKey: 'selfcare' },
  { id: 'gamers', dbId: 'gamers', title: 'Gamers', art: 'gamers', countKey: 'gamers' },
  { id: 'animalparents', dbId: 'animalparents', title: 'Animal Parents', art: 'animalparents', countKey: 'animalparents' },
];

export function matchesExploreCategoryClient(
  person: {
    bio?: string | null;
    city?: string | null;
    last_active_at?: string | null;
    interests?: string[] | null;
    extra_photos?: string[] | null;
    is_verified?: boolean | null;
    profile_extras?: {
      relationshipGoal?: string | null;
      familyPlans?: string | null;
      pets?: string | null;
      workout?: string | null;
      currentlyInto?: string | null;
      movieNight?: string | null;
      watching?: string | null;
      playing?: string | null;
      listening?: string | null;
      isVerified?: boolean | null;
      verificationEngine?: string | null;
    } | null;
  },
  dbId: string
) {
  if (!dbId) return true;
  if (dbId.startsWith('city:')) {
    return (person.city ?? '').trim().toLowerCase() === dbId.slice(5).trim().toLowerCase();
  }
  const blob = [
    person.profile_extras?.relationshipGoal,
    person.profile_extras?.currentlyInto,
    person.profile_extras?.familyPlans,
    person.profile_extras?.pets,
    person.profile_extras?.workout,
    person.profile_extras?.movieNight,
    person.profile_extras?.watching,
    person.profile_extras?.playing,
    person.profile_extras?.listening,
    ...(person.interests ?? []),
    person.bio,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  switch (dbId) {
    case 'coffee':
      return /(coffee|café|cafe|espresso|brunch)/.test(blob);
    case 'datenight':
      return /(date night|dinner|wine|cocktail|rooftop|short-term|jazz)/.test(blob);
    case 'longterm':
      return /(long-term|life partner)/.test(blob);
    case 'commitment':
      return /(serious|commitment|marriage|long-term)/.test(blob);
    case 'thrill':
      return /(thrill|adventure|safari|hiking|road trip|skydiv|climb)/.test(blob);
    case 'nature':
      return /(nature|outdoor|hike|hiking|beach|garden|park|camp)/.test(blob);
    case 'freetonight': {
      const sixHrsAgo = Date.now() - 6 * 3600 * 1000;
      const recentlyActive = Boolean(person.last_active_at && new Date(person.last_active_at).getTime() >= sixHrsAgo);
      return recentlyActive || /(free tonight|tonight|spontaneous)/.test(blob);
    }
    case 'shortterm':
    case 'spontaneous':
      return /(short-term|spontaneous|casual|fun)/.test(blob);
    case 'newfriends':
      return /(new friends|friends|community|hangout)/.test(blob);
    case 'verified':
      return Boolean(
        person.is_verified ||
          (person.profile_extras?.isVerified &&
            person.profile_extras?.verificationEngine === 'mediapipe_face_landmarker')
      );
    case 'wantskids':
      return /(want|open)/.test((person.profile_extras?.familyPlans ?? '').toLowerCase());
    case 'travel':
      return /(travel|flight|coast|safari|explore|passport|road)/.test(blob);
    case 'binge':
      return /(movie|cinema|series|netflix|watch|film|documentary|show)/.test(blob);
    case 'sporty':
      return (
        ['everyday', 'often'].includes((person.profile_extras?.workout ?? '').toLowerCase()) ||
        /(fitness|gym|run|yoga|pilates|swim|sport|tennis|cycling)/.test(blob)
      );
    case 'creatives':
      return /(art|design|music|photo|paint|write|creative|fashion|gallery|pottery|architect|curator)/.test(blob);
    case 'foodies':
      return /(food|cook|bake|culinary|restaurant|chef|brunch|sushi|dining)/.test(blob);
    case 'selfcare':
      return /(wellness|yoga|pilates|spa|meditat|journal|read|self care|tea)/.test(blob);
    case 'gamers':
      return /(game|gaming|playstation|xbox|nintendo|chess|board game|fifa|valorant|mario)/.test(blob);
    case 'animalparents': {
      const pets = (person.profile_extras?.pets ?? '').toLowerCase();
      return /(dog|cat|pet|bird)/.test(pets) && !/pet-free/.test(pets);
    }
    default:
      return true;
  }
}

export function formatExploreCount(count: number | string | null | undefined): string {
  if (typeof count === 'string') return count;
  const n = Number(count ?? 0);
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1000) {
    const k = n / 1000;
    return k >= 10 || Math.abs(k - Math.round(k)) < 0.05 ? `${Math.round(k)}K` : `${k.toFixed(1)}K`;
  }
  return String(n);
}

export function ExploreCategorySvg({ art }: { art: ExploreArtId }) {
  switch (art) {
    case 'coffee':
      return (
        <svg width="104" height="104" viewBox="0 0 100 100" fill="none" aria-hidden="true">
          <defs>
            <radialGradient id="vg-coffee-saucer" cx="42%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#ff7aa2" />
              <stop offset="55%" stopColor="#e11d48" />
              <stop offset="100%" stopColor="#9f1239" />
            </radialGradient>
            <linearGradient id="vg-coffee-cup" x1="18" y1="26" x2="72" y2="74" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ff4d79" />
              <stop offset="50%" stopColor="#e11d48" />
              <stop offset="100%" stopColor="#881337" />
            </linearGradient>
            <linearGradient id="vg-coffee-rim" x1="20" y1="27" x2="70" y2="41" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffc2d4" />
              <stop offset="100%" stopColor="#fb7185" />
            </linearGradient>
            <radialGradient id="vg-coffee-liq" cx="46%" cy="42%" r="60%">
              <stop offset="0%" stopColor="#b91c1c" />
              <stop offset="65%" stopColor="#6b0f1a" />
              <stop offset="100%" stopColor="#3f0612" />
            </radialGradient>
          </defs>
          <ellipse cx="47" cy="80" rx="34" ry="8" fill="#e11d48" fillOpacity="0.14" />
          <ellipse cx="46" cy="70" rx="34" ry="12" fill="url(#vg-coffee-saucer)" />
          <ellipse cx="46" cy="67" rx="30" ry="8.5" fill="#fda4af" fillOpacity="0.35" />
          <path d="M67 40h10c6 0 10.5 4.2 10.5 9.8S83 60 76.5 60H67" stroke="#be123c" strokeWidth="7.5" strokeLinecap="round" />
          <path d="M68 39h8.5c4.5 0 7.5 2.8 8 6.5" stroke="#fda4af" strokeWidth="2.4" strokeLinecap="round" strokeOpacity="0.7" />
          <path d="M21 34h50v19c0 12.8-10.8 21-25 21S21 65.8 21 53V34Z" fill="url(#vg-coffee-cup)" />
          <path d="M27 42v12c0 6 4 11 9.5 13.5" stroke="#ffffff" strokeWidth="3.8" strokeLinecap="round" strokeOpacity="0.42" />
          <ellipse cx="46" cy="34" rx="25" ry="9" fill="url(#vg-coffee-rim)" />
          <ellipse cx="46" cy="34.5" rx="20" ry="6" fill="url(#vg-coffee-liq)" />
          <ellipse cx="38" cy="33" rx="6" ry="1.8" fill="#ffffff" fillOpacity="0.28" />
        </svg>
      );
    case 'datenight':
      return (
        <svg width="104" height="104" viewBox="0 0 100 100" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="vg-coupe-bowl" x1="20" y1="20" x2="78" y2="58" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ff9a52" />
              <stop offset="48%" stopColor="#ff2e7a" />
              <stop offset="100%" stopColor="#d946ef" />
            </linearGradient>
            <linearGradient id="vg-coupe-stem" x1="46" y1="54" x2="56" y2="82" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#f472b6" />
              <stop offset="100%" stopColor="#ec4899" />
            </linearGradient>
            <radialGradient id="vg-coupe-base" cx="42%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#fbcfe8" />
              <stop offset="55%" stopColor="#f43f8e" />
              <stop offset="100%" stopColor="#be185d" />
            </radialGradient>
          </defs>
          <ellipse cx="50" cy="87" rx="22" ry="6" fill="#ec4899" fillOpacity="0.18" />
          <g transform="rotate(-7 50 50)">
            <ellipse cx="50" cy="80" rx="20" ry="7.5" fill="url(#vg-coupe-base)" />
            <ellipse cx="47" cy="78" rx="13" ry="3.5" fill="#ffffff" fillOpacity="0.3" />
            <rect x="46.5" y="53" width="7" height="26" rx="3.5" fill="url(#vg-coupe-stem)" />
            <rect x="48" y="55" width="2" height="21" rx="1" fill="#ffffff" fillOpacity="0.45" />
            <path d="M21 24h58l-3.2 14.5C72.8 49.5 63.2 57 50 57s-22.8-7.5-25.8-18.5L21 24Z" fill="url(#vg-coupe-bowl)" fillOpacity="0.92" />
            <path d="M26 30c2 9.5 8 17 15.5 20.5" stroke="#ffffff" strokeWidth="3.8" strokeLinecap="round" strokeOpacity="0.48" />
            <ellipse cx="50" cy="24" rx="29" ry="9" fill="#ffe4b5" fillOpacity="0.72" stroke="#f9a8d4" strokeWidth="2" />
            <ellipse cx="50" cy="25.5" rx="23" ry="5.5" fill="#fb7185" fillOpacity="0.6" />
          </g>
        </svg>
      );
    case 'longterm':
      return (
        <svg width="104" height="104" viewBox="0 0 100 100" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="vg-tulip-petal" x1="36" y1="12" x2="72" y2="54" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ff6b8b" />
              <stop offset="50%" stopColor="#e11d48" />
              <stop offset="100%" stopColor="#881337" />
            </linearGradient>
            <linearGradient id="vg-tulip-leaf" x1="28" y1="54" x2="54" y2="86" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4ade80" />
              <stop offset="100%" stopColor="#15803d" />
            </linearGradient>
          </defs>
          <ellipse cx="44" cy="89" rx="18" ry="4.5" fill="#16a34a" fillOpacity="0.14" />
          <g transform="rotate(14 50 52)">
            <path d="M50 47c-1 14-1 27 0 40" stroke="#15803d" strokeWidth="5.2" strokeLinecap="round" />
            <path d="M48.5 50v30" stroke="#86efac" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.65" />
            <path d="M49 71c-12-3-19-12-19-23 10 3 16 11 19 23Z" fill="url(#vg-tulip-leaf)" />
            <path d="M50 11c9.5 6 16.5 14 16.5 23.5S59.5 51 50 51s-16.5-7-16.5-16.5S40.5 17 50 11Z" fill="url(#vg-tulip-petal)" />
            <path d="M36.5 22c3.2 5.2 5.5 12 4.8 22.5-5.5-2.5-8.5-7.5-8.5-13.5 0-3.8 1.4-6.8 3.7-9Z" fill="#ff4d79" />
            <path d="M63.5 22c-3.2 5.2-5.5 12-4.8 22.5 5.5-2.5 8.5-7.5 8.5-13.5 0-3.8-1.4-6.8-3.7-9Z" fill="#be123c" />
            <path d="M43.5 20.5c2 5 2.5 11.5 1.8 20.5" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" strokeOpacity="0.52" />
          </g>
        </svg>
      );
    case 'commitment':
      return (
        <svg width="104" height="104" viewBox="0 0 100 100" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="vg-gem-top" x1="24" y1="16" x2="80" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fbcfe8" />
              <stop offset="40%" stopColor="#f472b6" />
              <stop offset="100%" stopColor="#db2777" />
            </linearGradient>
            <linearGradient id="vg-gem-band" x1="26" y1="48" x2="72" y2="86" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#f9a8d4" />
              <stop offset="60%" stopColor="#ec4899" />
              <stop offset="100%" stopColor="#be185d" />
            </linearGradient>
          </defs>
          <ellipse cx="48" cy="87" rx="22" ry="5.5" fill="#ec4899" fillOpacity="0.18" />
          <g transform="rotate(11 50 52)">
            <circle cx="48" cy="64" r="18.5" stroke="url(#vg-gem-band)" strokeWidth="8.5" />
            <path d="M32 58a17 17 0 0 1 11-11" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" strokeOpacity="0.55" />
            <polygon points="31,15 65,15 80,31 48,54 16,31" fill="url(#vg-gem-top)" />
            <polygon points="31,15 48,15 40,31 16,31" fill="#fdf2f8" fillOpacity="0.62" />
            <polygon points="48,15 65,15 80,31 56,31" fill="#e879f9" fillOpacity="0.55" />
            <polygon points="40,31 56,31 48,54" fill="#db2777" fillOpacity="0.72" />
            <polygon points="16,31 40,31 48,54" fill="#f472b6" fillOpacity="0.88" />
            <polygon points="56,31 80,31 48,54" fill="#be185d" fillOpacity="0.82" />
          </g>
        </svg>
      );
    case 'thrill':
      return (
        <svg width="104" height="104" viewBox="0 0 100 100" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="vg-die-front" x1="18" y1="22" x2="72" y2="82" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ff9a52" />
              <stop offset="55%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#dc2626" />
            </linearGradient>
            <linearGradient id="vg-die-side" x1="60" y1="20" x2="86" y2="74" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fdba74" />
              <stop offset="100%" stopColor="#ea580c" />
            </linearGradient>
          </defs>
          <ellipse cx="50" cy="87" rx="28" ry="6" fill="#f97316" fillOpacity="0.2" />
          <g transform="rotate(-11 50 50)">
            <rect x="20" y="21" width="54" height="54" rx="14" fill="url(#vg-die-front)" />
            <path d="M62 21h10c7.5 0 12 4.5 12 12v30c0 7.5-4.5 12-12 12H62c6.5-2 10-7 10-14V35c0-7-3.5-12-10-14Z" fill="url(#vg-die-side)" fillOpacity="0.85" />
            <path d="M29 27h28" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" strokeOpacity="0.46" />
            <path d="M35 37c1-1.3 3-1.1 3.7.3.7 1.3.1 2.9-1 3.9L35 43.8l-2.7-2.6c-1.1-1-1.7-2.6-1-3.9.7-1.4 2.7-1.6 3.7-.3Z" fill="#fff7ed" />
            <path d="M57 37c1-1.3 3-1.1 3.7.3.7 1.3.1 2.9-1 3.9L57 43.8l-2.7-2.6c-1.1-1-1.7-2.6-1-3.9.7-1.4 2.7-1.6 3.7-.3Z" fill="#fff7ed" />
            <path d="M46 49c1-1.3 3-1.1 3.7.3.7 1.3.1 2.9-1 3.9L46 55.8l-2.7-2.6c-1.1-1-1.7-2.6-1-3.9.7-1.4 2.7-1.6 3.7-.3Z" fill="#fff7ed" />
            <path d="M35 60c1-1.3 3-1.1 3.7.3.7 1.3.1 2.9-1 3.9L35 66.8l-2.7-2.6c-1.1-1-1.7-2.6-1-3.9.7-1.4 2.7-1.6 3.7-.3Z" fill="#fff7ed" />
            <path d="M57 60c1-1.3 3-1.1 3.7.3.7 1.3.1 2.9-1 3.9L57 66.8l-2.7-2.6c-1.1-1-1.7-2.6-1-3.9.7-1.4 2.7-1.6 3.7-.3Z" fill="#fff7ed" />
          </g>
        </svg>
      );
    case 'nature':
      return (
        <svg width="104" height="104" viewBox="0 0 100 100" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="vg-leaf-l" x1="16" y1="24" x2="54" y2="54" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6ee7b7" />
              <stop offset="60%" stopColor="#10b981" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
            <linearGradient id="vg-leaf-r" x1="50" y1="24" x2="86" y2="50" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#a7f3d0" />
              <stop offset="55%" stopColor="#14b8a6" />
              <stop offset="100%" stopColor="#0f766e" />
            </linearGradient>
          </defs>
          <ellipse cx="48" cy="87" rx="18" ry="4.5" fill="#10b981" fillOpacity="0.16" />
          <path d="M50 42c-2 15-4 28-6 41" stroke="#059669" strokeWidth="5.5" strokeLinecap="round" />
          <path d="M50 43C48 25 32 17 17 26c1 17 15 26 33 17Z" fill="url(#vg-leaf-l)" />
          <path d="M24 29c8 2 16 6 22 12" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" strokeOpacity="0.55" />
          <path d="M50 43c3-16 19-24 34-15-2 17-16 25-34 15Z" fill="url(#vg-leaf-r)" />
          <path d="M77 31c-8 2-15 6-22 11" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" strokeOpacity="0.55" />
        </svg>
      );
    case 'freetonight':
      return (
        <svg width="96" height="96" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="vg-moon" x1="20" y1="14" x2="64" y2="66" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#a5b4fc" />
              <stop offset="55%" stopColor="#6366f1" />
              <stop offset="100%" stopColor="#3730a3" />
            </linearGradient>
          </defs>
          <path d="M50 15a25 25 0 1 0 17 42A21 21 0 0 1 50 15Z" fill="url(#vg-moon)" />
          <circle cx="57" cy="23" r="3.4" fill="#fde047" />
          <circle cx="65" cy="36" r="2.2" fill="#fef08a" />
        </svg>
      );
    case 'shortterm':
      return (
        <svg width="96" height="96" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="vg-spark" x1="20" y1="14" x2="62" y2="66" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fb7185" />
              <stop offset="55%" stopColor="#e11d48" />
              <stop offset="100%" stopColor="#9f1239" />
            </linearGradient>
          </defs>
          <path d="M40 10c3 16 14 27 30 30-16 3-27 14-30 30-3-16-14-27-30-30 16-3 27-14 30-30Z" fill="url(#vg-spark)" />
          <path d="M40 20c1.5 10 8 16.5 18 18" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" strokeOpacity="0.45" />
        </svg>
      );
    case 'newfriends':
      return (
        <svg width="96" height="96" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <circle cx="31" cy="31" r="10.5" fill="#f472b6" />
          <circle cx="50" cy="33" r="9.5" fill="#a78bfa" />
          <path d="M15 61c0-9 7.5-14 16-14s16 5 16 14H15Z" fill="#ec4899" />
          <path d="M38 61c0-7.5 6-12 13.5-12S65 53.5 65 61H38Z" fill="#8b5cf6" />
        </svg>
      );
    case 'verified':
      return (
        <svg width="96" height="96" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="vg-ver" x1="16" y1="14" x2="66" y2="66" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#60a5fa" />
              <stop offset="100%" stopColor="#1d4ed8" />
            </linearGradient>
          </defs>
          <path d="M40 11 52 17l13 2-2 13 8 10-8 10 2 13-13 2-12 6-12-6-13-2 2-13-8-10 8-10-2-13 13-2 12-6Z" fill="url(#vg-ver)" />
          <path d="m28 41 8 8 16-17" stroke="#ffffff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'wantskids':
      return (
        <svg width="96" height="96" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <circle cx="40" cy="40" r="23" fill="#fbbf24" />
          <circle cx="33" cy="36" r="2.8" fill="#78350f" />
          <circle cx="47" cy="36" r="2.8" fill="#78350f" />
          <path d="M32 46c2.5 4.5 13.5 4.5 16 0" stroke="#78350f" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );
    case 'travel':
      return (
        <svg width="96" height="96" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <defs>
            <radialGradient id="vg-globe" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0284c7" />
            </radialGradient>
          </defs>
          <circle cx="40" cy="40" r="24" fill="url(#vg-globe)" />
          <path d="M21 35c6-4 14-2 18 3s12 6 19 1" stroke="#bbf7d0" strokeWidth="5.5" strokeLinecap="round" />
          <path d="M26 52c8-3 18-3 26 2" stroke="#86efac" strokeWidth="5.5" strokeLinecap="round" />
        </svg>
      );
    case 'binge':
      return (
        <svg width="96" height="96" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <rect x="13" y="21" width="54" height="38" rx="11" fill="#18181b" />
          <polygon points="34,31 52,40 34,49" fill="#ff3b5c" />
        </svg>
      );
    case 'sporty':
      return (
        <svg width="96" height="96" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <circle cx="40" cy="40" r="23" fill="#84cc16" />
          <path d="M23 24c7 8 7 24 0 32M57 24c-7 8-7 24 0 32" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );
    case 'creatives':
      return (
        <svg width="96" height="96" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <path d="M40 15c-14 0-25 10-25 24 0 11 8 18 16 18 3 0 5 2 5 5 0 3 2 5 6 5 11 0 22-10 22-26 0-14-10-26-24-26Z" fill="#fbbf24" />
          <circle cx="30" cy="31" r="4.2" fill="#e11d48" />
          <circle cx="42" cy="26" r="4.2" fill="#2563eb" />
          <circle cx="51" cy="36" r="4.2" fill="#10b981" />
        </svg>
      );
    case 'foodies':
      return (
        <svg width="96" height="96" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <circle cx="40" cy="41" r="24" fill="#fb923c" />
          <circle cx="40" cy="41" r="16.5" fill="#ffedd5" />
          <circle cx="35" cy="37" r="3.4" fill="#dc2626" />
          <circle cx="46" cy="44" r="3.4" fill="#16a34a" />
        </svg>
      );
    case 'selfcare':
      return (
        <svg width="96" height="96" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <path d="M40 17c8.5 9.5 12 18.5 12 27a12 12 0 1 1-24 0c0-8.5 3.5-17.5 12-27Z" fill="#ec4899" />
          <path d="M23 52c4.5-8 10.5-12 17-12M57 52c-4.5-8-10.5-12-17-12" stroke="#f9a8d4" strokeWidth="4.2" strokeLinecap="round" />
        </svg>
      );
    case 'gamers':
      return (
        <svg width="96" height="96" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <rect x="13" y="27" width="54" height="29" rx="14.5" fill="#7c3aed" />
          <path d="M28 36v11M22.5 41.5h11" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="51" cy="37.5" r="3" fill="#fbbf24" />
          <circle cx="57.5" cy="44" r="3" fill="#34d399" />
        </svg>
      );
    case 'animalparents':
      return (
        <svg width="96" height="96" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <circle cx="24" cy="29" r="6.2" fill="#f97316" />
          <circle cx="40" cy="23" r="6.2" fill="#f97316" />
          <circle cx="56" cy="29" r="6.2" fill="#f97316" />
          <ellipse cx="40" cy="49" rx="14.5" ry="12.5" fill="#ea580c" />
        </svg>
      );
    default:
      return (
        <svg width="96" height="96" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <path d="M40 12c-12 0-22 9.8-22 22 0 16.5 22 33 22 33s22-16.5 22-33c0-12.2-10-22-22-22Z" fill="#2563eb" />
          <circle cx="40" cy="34" r="8" fill="#ffffff" />
        </svg>
      );
  }
}
