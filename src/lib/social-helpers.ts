export function sanitizePhoneDigits(phone?: string | null): string {
  return (phone ?? '').replace(/[^\d]/g, '');
}

export function buildWhatsAppShareUrl(text: string, phone?: string | null): string {
  const digits = sanitizePhoneDigits(phone);
  const encoded = encodeURIComponent(text);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildSmsShareUrl(text: string, phone?: string | null): string {
  const cleanedPhone = (phone ?? '').replace(/[^\d+]/g, '');
  const encoded = encodeURIComponent(text);
  return cleanedPhone ? `sms:${cleanedPhone}?body=${encoded}` : `sms:?body=${encoded}`;
}

export function generateQuietThreadIcebreaker(input: {
  firstName: string;
  city?: string | null;
  interests?: string[] | null;
  relationshipGoal?: string | null;
  freeTonightVibe?: string | null;
  lastMessageBody?: string | null;
}): string {
  const name = input.firstName.trim() || 'there';
  const vibe = (input.freeTonightVibe ?? '').trim();
  if (vibe) {
    return `Hey ${name} — saw you're free for ${vibe.toLowerCase()}. Want to lock in a quick coffee or walk instead of endless texting?`;
  }
  const interests = (input.interests ?? []).filter(Boolean);
  if (interests.length > 0) {
    const pick = interests[0];
    return `Hey ${name}, picking this back up properly — still into ${pick.toLowerCase()}? If you're free for 45 mins this week I'd love to grab coffee and hear about it.`;
  }
  if (input.city) {
    return `Hey ${name}, life gets busy — want to trade small talk for a 45-minute coffee spot in ${input.city} this week?`;
  }
  return `Hey ${name}, picking our thread back up — free for a quick coffee or 3-minute voice catch-up this week?`;
}

export function isSpeedDatePeakHour(now: Date = new Date()): {
  active: boolean;
  label: string;
} {
  const hour = now.getHours();
  const day = now.getDay();
  const isEveningPeak = hour >= 20 && hour < 22;
  const isWeekendPrime = (day === 0 || day === 5 || day === 6) && hour >= 18 && hour < 23;
  if (isEveningPeak || isWeekendPrime) {
    return {
      active: true,
      label: 'Peak Window Live · 8–10 PM',
    };
  }
  return {
    active: false,
    label: 'Peak nightly 8–10 PM · Open early for opt-in',
  };
}

export const IRL_WINDOW_PRESETS = [
  {
    id: 'coffee-sat',
    window: 'weekend' as const,
    label: 'Coffee · Sat afternoon',
    vibe: 'Coffee · Sat afternoon',
  },
  {
    id: 'tonight-drinks',
    window: 'tonight' as const,
    label: 'Drinks tonight',
    vibe: 'Drinks tonight after 7 PM',
  },
  {
    id: 'gallery-walk',
    window: 'weekend' as const,
    label: 'Art walk · Weekend',
    vibe: 'Art gallery & espresso walk',
  },
  {
    id: 'week-dinner',
    window: 'week' as const,
    label: 'Dinner this week',
    vibe: 'Midweek dinner spot',
  },
];

export const SPEED_DATE_TOPICS = [
  'Coffee & spontaneous banter',
  'Favorite weekend spot in town',
  'Music, travel & non-negotiables',
  'First-date green flags',
];
