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
  { id: 'verified', dbId: 'verified', title: 'Get Photo Verified', art: 'verified', countKey: 'verified' },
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
      return (person.extra_photos?.length ?? 0) >= 2;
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

export function ExploreCategorySvg({ art }: { art: ExploreArtId }) {
  switch (art) {
    case 'coffee':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <ellipse cx="38" cy="59" rx="26" ry="8" fill="#fb7185" />
          <path d="M53 34h7c4.5 0 8 3.2 8 7.2S64.5 48.5 60 48.5h-7" stroke="#e11d48" strokeWidth="5.5" strokeLinecap="round" />
          <path d="M18 28h38v16c0 9.5-8.2 16-19 16s-19-6.5-19-16V28Z" fill="#e11d48" />
          <ellipse cx="37" cy="28" rx="19" ry="5.5" fill="#fda4af" />
          <ellipse cx="37" cy="28.5" rx="14" ry="3.5" fill="#7f1d1d" />
        </svg>
      );
    case 'datenight':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <ellipse cx="40" cy="65" rx="15" ry="4.5" fill="#f43f5e" />
          <rect x="37.5" y="42" width="5" height="22" rx="2.5" fill="#fb7185" />
          <path d="M19 18h42l-3.5 14c-2 7.8-8.8 13-17.5 13s-15.5-5.2-17.5-13L19 18Z" fill="#f43f5e" />
          <ellipse cx="40" cy="18" rx="21" ry="5.5" fill="#fda4af" />
        </svg>
      );
    case 'longterm':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <path d="M40 40v30" stroke="#16a34a" strokeWidth="5" strokeLinecap="round" />
          <path d="M40 56c-8-1-14-6-15-13 7 1 12 5 15 13Z" fill="#22c55e" />
          <path d="M40 12c8 5 13 11 13 19 0 8-5.5 14-13 14s-13-6-13-14c0-8 5-14 13-19Z" fill="#e11d48" />
          <path d="M32 21c3 4 5 9 5 16" stroke="#fda4af" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );
    case 'commitment':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <circle cx="40" cy="48" r="19" stroke="#f43f5e" strokeWidth="6.5" />
          <polygon points="28,15 52,15 58,24 40,33 22,24" fill="#f472b6" stroke="#db2777" strokeWidth="2" />
        </svg>
      );
    case 'thrill':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <path d="M44 10 20 44h18l-4 26 26-34H42l2-26Z" fill="#f97316" stroke="#ea580c" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      );
    case 'nature':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <path d="M12 62 32 26l14 22 10-14 14 28H12Z" fill="#16a34a" />
          <circle cx="56" cy="22" r="8" fill="#fbbf24" />
        </svg>
      );
    case 'freetonight':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <path d="M50 16a24 24 0 1 0 16 40A20 20 0 0 1 50 16Z" fill="#6366f1" />
          <circle cx="56" cy="24" r="3" fill="#fde047" />
          <circle cx="64" cy="36" r="2" fill="#fde047" />
        </svg>
      );
    case 'shortterm':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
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
    case 'newfriends':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <circle cx="31" cy="32" r="10" fill="#ec4899" />
          <circle cx="50" cy="34" r="9" fill="#8b5cf6" />
          <path d="M16 60c0-8 7-13 15-13s15 5 15 13H16Z" fill="#f472b6" />
          <path d="M38 60c0-7 6-11 13-11s13 4 13 11H38Z" fill="#a78bfa" />
        </svg>
      );
    case 'verified':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <path d="M40 12 52 18l13 2-2 13 8 10-8 10 2 13-13 2-12 6-12-6-13-2 2-13-8-10 8-10-2-13 13-2 12-6Z" fill="#3b82f6" />
          <path d="m28 41 8 8 16-17" stroke="#ffffff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'wantskids':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <circle cx="40" cy="40" r="22" fill="#f59e0b" />
          <circle cx="33" cy="36" r="2.8" fill="#78350f" />
          <circle cx="47" cy="36" r="2.8" fill="#78350f" />
          <path d="M33 46c2 4 12 4 14 0" stroke="#78350f" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );
    case 'travel':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <circle cx="40" cy="40" r="24" fill="#0ea5e9" />
          <path d="M22 36c6-4 14-2 18 3s12 6 18 1" stroke="#bbf7d0" strokeWidth="5" strokeLinecap="round" />
          <path d="M26 52c8-3 18-3 26 2" stroke="#86efac" strokeWidth="5" strokeLinecap="round" />
        </svg>
      );
    case 'binge':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <rect x="14" y="22" width="52" height="36" rx="8" fill="#1e293b" />
          <polygon points="35,32 51,40 35,48" fill="#f43f5e" />
        </svg>
      );
    case 'sporty':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <circle cx="40" cy="40" r="23" fill="#84cc16" />
          <path d="M23 24c7 8 7 24 0 32M57 24c-7 8-7 24 0 32" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );
    case 'creatives':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <path d="M40 16c-14 0-24 10-24 23 0 11 8 18 16 18 3 0 5 2 5 5 0 3 2 5 6 5 11 0 21-10 21-25 0-14-10-26-24-26Z" fill="#f59e0b" />
          <circle cx="30" cy="31" r="4" fill="#ef4444" />
          <circle cx="42" cy="27" r="4" fill="#3b82f6" />
          <circle cx="51" cy="36" r="4" fill="#10b981" />
        </svg>
      );
    case 'foodies':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <circle cx="40" cy="42" r="23" fill="#fb923c" />
          <circle cx="40" cy="42" r="16" fill="#fed7aa" />
          <circle cx="35" cy="38" r="3" fill="#dc2626" />
          <circle cx="46" cy="44" r="3" fill="#16a34a" />
        </svg>
      );
    case 'selfcare':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <path d="M40 18c8 9 11 18 11 26a11 11 0 1 1-22 0c0-8 3-17 11-26Z" fill="#ec4899" />
          <path d="M24 52c4-8 10-12 16-12M56 52c-4-8-10-12-16-12" stroke="#f9a8d4" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );
    case 'gamers':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <rect x="14" y="28" width="52" height="28" rx="14" fill="#7c3aed" />
          <path d="M28 37v10M23 42h10" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="51" cy="38" r="2.8" fill="#fbbf24" />
          <circle cx="57" cy="44" r="2.8" fill="#34d399" />
        </svg>
      );
    case 'animalparents':
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <circle cx="25" cy="30" r="6" fill="#f97316" />
          <circle cx="40" cy="24" r="6" fill="#f97316" />
          <circle cx="55" cy="30" r="6" fill="#f97316" />
          <ellipse cx="40" cy="49" rx="14" ry="12" fill="#ea580c" />
        </svg>
      );
    default:
      return (
        <svg width="74" height="74" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <path d="M40 12c-12 0-22 9.8-22 22 0 16.5 22 33 22 33s22-16.5 22-33c0-12.2-10-22-22-22Z" fill="#2563eb" />
          <circle cx="40" cy="34" r="8" fill="#ffffff" />
        </svg>
      );
  }
}
