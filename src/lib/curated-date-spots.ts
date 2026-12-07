export type DateSpotActivity = 'Coffee' | 'Drinks' | 'Dinner' | 'Walk' | 'Gallery' | 'Activity';

export type CuratedDateSpot = {
  id: string;
  name: string;
  neighborhood: string;
  activity: DateSpotActivity;
  vibe: string;
  priceTier: '$' | '$$' | '$$$';
  suggestedNote: string;
};

const SPOTS_BY_CITY: Record<string, CuratedDateSpot[]> = {
  nairobi: [
    {
      id: 'nbo-spring-valley',
      name: 'Spring Valley Coffee',
      neighborhood: 'Westlands',
      activity: 'Coffee',
      vibe: 'Sunlit patio · easy conversation',
      priceTier: '$',
      suggestedNote: 'Low-key coffee on the courtyard terrace?',
    },
    {
      id: 'nbo-botanica',
      name: 'Botanica Kitchen & Bar',
      neighborhood: 'Westlands',
      activity: 'Drinks',
      vibe: 'Lush garden · relaxed cocktails',
      priceTier: '$$',
      suggestedNote: 'Golden hour drinks under the trees?',
    },
    {
      id: 'nbo-circle-art',
      name: 'Circle Art Gallery',
      neighborhood: 'Kilimani',
      activity: 'Gallery',
      vibe: 'Curated East African art · thoughtful pace',
      priceTier: '$',
      suggestedNote: 'Walk the exhibition and grab espresso nearby?',
    },
    {
      id: 'nbo-karura',
      name: 'Karura Forest · River Café',
      neighborhood: 'Karura',
      activity: 'Walk',
      vibe: 'Forest trail walk · fresh-air meetup',
      priceTier: '$',
      suggestedNote: 'Morning forest loop followed by brunch?',
    },
    {
      id: 'nbo-hero',
      name: 'Hero Lounge',
      neighborhood: 'Gigiri',
      activity: 'Dinner',
      vibe: 'Warm lighting · standout tasting plates',
      priceTier: '$$$',
      suggestedNote: 'Early dinner and vinyl music?',
    },
    {
      id: 'nbo-bazaar-vinyl',
      name: 'Santuri Vinyl Listening Room',
      neighborhood: 'Lavington',
      activity: 'Activity',
      vibe: 'Hi-fi listening · zero shouting',
      priceTier: '$$',
      suggestedNote: 'Listening session and drinks this week?',
    },
  ],
  mombasa: [
    {
      id: 'mba-tamarind',
      name: 'Tamarind Dhow Terrace',
      neighborhood: 'Nyali',
      activity: 'Drinks',
      vibe: 'Creek breeze · sunset views',
      priceTier: '$$$',
      suggestedNote: 'Catch sunset over the creek?',
    },
    {
      id: 'mba-jahazi',
      name: 'Jahazi Coffee House',
      neighborhood: 'Old Town',
      activity: 'Coffee',
      vibe: 'Swahili courtyard · spiced coffee',
      priceTier: '$',
      suggestedNote: 'Afternoon espresso and Old Town stroll?',
    },
    {
      id: 'mba-nyali-promenade',
      name: 'Nyali Beach Boardwalk',
      neighborhood: 'Nyali',
      activity: 'Walk',
      vibe: 'Ocean air · unhurried golden-hour walk',
      priceTier: '$',
      suggestedNote: 'Sunset beach walk around 5:30 PM?',
    },
    {
      id: 'mba-forodhani',
      name: 'Forodhani Terrace',
      neighborhood: 'Waterfront',
      activity: 'Dinner',
      vibe: 'Coastal plates · breezy sea view',
      priceTier: '$$',
      suggestedNote: 'Coastal dinner by the water?',
    },
  ],
  kisumu: [
    {
      id: 'ksm-dunga-hill',
      name: 'Dunga Hill Camp',
      neighborhood: 'Dunga',
      activity: 'Drinks',
      vibe: 'Lakeside sunset · live acoustic energy',
      priceTier: '$$',
      suggestedNote: 'Lakefront sunset and acoustic set?',
    },
    {
      id: 'ksm-java-milimani',
      name: 'Milimani Garden Café',
      neighborhood: 'Milimani',
      activity: 'Coffee',
      vibe: 'Quiet garden · easy first-date vibe',
      priceTier: '$',
      suggestedNote: 'Morning coffee on the patio?',
    },
    {
      id: 'ksm-impala-walk',
      name: 'Impala Sanctuary Shoreline',
      neighborhood: 'Lakeside',
      activity: 'Walk',
      vibe: 'Shaded trails · lake breeze',
      priceTier: '$',
      suggestedNote: 'Late afternoon lakeside walk?',
    },
  ],
  'cape town': [
    {
      id: 'cpt-truth',
      name: 'Truth Coffee Roasting',
      neighborhood: 'CBD',
      activity: 'Coffee',
      vibe: 'Steampunk interior · unmistakable character',
      priceTier: '$',
      suggestedNote: 'Flat whites and easy banter?',
    },
    {
      id: 'cpt-tjing',
      name: 'Tjing Tjing Rooftop',
      neighborhood: 'City Bowl',
      activity: 'Drinks',
      vibe: 'Intimate attic bar · indie soundtrack',
      priceTier: '$$',
      suggestedNote: 'Rooftop cocktail before dinner?',
    },
    {
      id: 'cpt-zeitz',
      name: 'Zeitz MOCAA & Silo Terrace',
      neighborhood: 'V&A Waterfront',
      activity: 'Gallery',
      vibe: 'Architectural wonder · contemporary art',
      priceTier: '$$',
      suggestedNote: 'Explore two floors of art and grab coffee?',
    },
    {
      id: 'cpt-sea-point',
      name: 'Sea Point Promenade',
      neighborhood: 'Sea Point',
      activity: 'Walk',
      vibe: 'Ocean walk · gelato stop',
      priceTier: '$',
      suggestedNote: 'Golden hour walk along the promenade?',
    },
  ],
  london: [
    {
      id: 'ldn-monmouth',
      name: 'Monmouth Coffee & Courtyard',
      neighborhood: 'Bermondsey / Soho',
      activity: 'Coffee',
      vibe: 'Classic neighborhood roaster · lively',
      priceTier: '$',
      suggestedNote: 'Quick espresso and wander nearby?',
    },
    {
      id: 'ldn-bar-termini',
      name: 'Bar Termini',
      neighborhood: 'Soho',
      activity: 'Drinks',
      vibe: 'Tiny candlelit room · negronis',
      priceTier: '$$',
      suggestedNote: 'One round of aperitivo drinks?',
    },
    {
      id: 'ldn-tate',
      name: 'Tate Modern · Southbank Walk',
      neighborhood: 'Bankside',
      activity: 'Gallery',
      vibe: 'Free art + riverside stroll',
      priceTier: '$',
      suggestedNote: 'See one exhibition and walk by the Thames?',
    },
    {
      id: 'ldn-dishoom',
      name: 'Dishoom Shoreditch',
      neighborhood: 'Shoreditch',
      activity: 'Dinner',
      vibe: 'Warm veranda · small plates built for sharing',
      priceTier: '$$',
      suggestedNote: 'Black daal and chai this week?',
    },
  ],
  lagos: [
    {
      id: 'los-orleans',
      name: 'Orleans Rooftop Terrace',
      neighborhood: 'Victoria Island',
      activity: 'Drinks',
      vibe: 'Breezy terrace · skyline music',
      priceTier: '$$',
      suggestedNote: 'After-work sunset drinks in VI?',
    },
    {
      id: 'los-nike-art',
      name: 'Nike Art Gallery & Coffee',
      neighborhood: 'Lekki',
      activity: 'Gallery',
      vibe: 'Color-filled gallery · instant icebreakers',
      priceTier: '$',
      suggestedNote: 'Walk the gallery floors and grab coffee nearby?',
    },
    {
      id: 'los-cactus',
      name: 'Lagoon Terrace Café',
      neighborhood: 'Victoria Island',
      activity: 'Coffee',
      vibe: 'Waterfront pastries · bright daytime energy',
      priceTier: '$',
      suggestedNote: 'Late morning coffee by the lagoon?',
    },
  ],
  'new york': [
    {
      id: 'nyc-la-cabra',
      name: 'La Cabra Bakery & Café',
      neighborhood: 'East Village',
      activity: 'Coffee',
      vibe: 'Cardamom buns · warm Nordic minimalism',
      priceTier: '$',
      suggestedNote: 'Coffee and cardamom bun + Tompkins walk?',
    },
    {
      id: 'nyc-dante',
      name: 'Dante West Village',
      neighborhood: 'West Village',
      activity: 'Drinks',
      vibe: 'Corner sidewalk tables · aperitivo hour',
      priceTier: '$$',
      suggestedNote: 'Golden hour spritz on MacDougal?',
    },
    {
      id: 'nyc-high-line',
      name: 'Chelsea Galleries & High Line',
      neighborhood: 'Chelsea',
      activity: 'Gallery',
      vibe: 'Sculpture walk · easy pacing',
      priceTier: '$',
      suggestedNote: 'Gallery-hop for an hour and grab tea?',
    },
  ],
  default: [
    {
      id: 'gen-sunlit-coffee',
      name: 'Neighborhood Courtyard Café',
      neighborhood: 'City Center',
      activity: 'Coffee',
      vibe: '45-min first coffee · zero pressure',
      priceTier: '$',
      suggestedNote: 'Easy 45-minute coffee so we can meet in person?',
    },
    {
      id: 'gen-golden-drinks',
      name: 'Golden Hour Rooftop Lounge',
      neighborhood: 'Uptown',
      activity: 'Drinks',
      vibe: 'Warm ambient lighting · good playlist',
      priceTier: '$$',
      suggestedNote: 'One drink around 6:30 PM this week?',
    },
    {
      id: 'gen-art-walk',
      name: 'Local Art Gallery & Espresso',
      neighborhood: 'Arts District',
      activity: 'Gallery',
      vibe: 'Built-in conversation starters',
      priceTier: '$',
      suggestedNote: 'Stroll a local exhibition and talk over espresso?',
    },
    {
      id: 'gen-park-walk',
      name: 'Botanical Park Walk',
      neighborhood: 'Greenbelt',
      activity: 'Walk',
      vibe: 'Daytime stroll · fresh air',
      priceTier: '$',
      suggestedNote: 'Saturday morning walk and smoothies?',
    },
    {
      id: 'gen-bistro-dinner',
      name: 'Tapas & Listening Bistro',
      neighborhood: 'Midtown',
      activity: 'Dinner',
      vibe: 'Shared plates · cozy booth',
      priceTier: '$$$',
      suggestedNote: 'Small plates and live vinyl this Friday?',
    },
  ],
};

export function getCuratedSpotsForCity(city?: string | null): {
  cityLabel: string;
  spots: CuratedDateSpot[];
} {
  const raw = (city ?? '').trim();
  const normalized = raw.toLowerCase();
  if (normalized) {
    for (const key of Object.keys(SPOTS_BY_CITY)) {
      if (key !== 'default' && normalized.includes(key)) {
        return { cityLabel: raw, spots: SPOTS_BY_CITY[key] };
      }
    }
  }
  return {
    cityLabel: raw || 'Your City',
    spots: SPOTS_BY_CITY.default,
  };
}
