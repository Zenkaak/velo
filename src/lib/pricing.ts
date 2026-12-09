export const MEMBERSHIP_PLANS = {
  plus: { '1': 7900, '3': 16900, '7': 29000, '30': 58000, '180': 189600 },
  gold: { '1': 14900, '3': 29900, '7': 48450, '30': 96880, '180': 299760 },
  platinum: { '1': 24900, '3': 49900, '7': 83900, '30': 167900, '180': 479900 },
} as const;

export type MembershipTierKey = keyof typeof MEMBERSHIP_PLANS;
export type MembershipDurationKey = '1' | '3' | '7' | '30' | '180';

// Rebalanced micro-pricing: impulse single actions stay below 24h Gold Pass (KES 149)
export const SUPER_LIKE_AMOUNTS_MINOR: Record<number, number> = {
  1: 6900,
  3: 14900,
  15: 59000,
  30: 99000,
};

export const BOOST_AMOUNTS_MINOR: Record<number, number> = {
  1: 8900,
  5: 34900,
  10: 59900,
};

export const FIRST_IMPRESSION_AMOUNTS_MINOR: Record<number, number> = {
  1: 4900,
  5: 19900,
};

export const CALL_CREDIT_AMOUNTS_MINOR: Record<number, number> = {
  1: 2000,
  5: 6500,
  15: 14900,
};

export const WEEKEND_BUNDLE_AMOUNT_MINOR = 12900;

export type PppTierKey = 'standard' | 'growth' | 'global';

const GLOBAL_TIER_COUNTRIES = new Set([
  'US', 'GB', 'UK', 'CA', 'AU', 'NZ', 'CH', 'NO', 'SE', 'DK', 'FI', 'IE',
  'DE', 'FR', 'NL', 'BE', 'AT', 'LU', 'SG', 'JP', 'AE', 'QA', 'IS', 'IL',
]);

const GROWTH_TIER_COUNTRIES = new Set([
  'ZA', 'BW', 'NA', 'MU', 'BR', 'MX', 'CL', 'UY', 'PL', 'PT', 'ES', 'IT',
  'GR', 'CZ', 'KR', 'TW', 'MY', 'TH', 'SA', 'BH', 'OM', 'TR', 'PA', 'CR',
]);

export function resolveServerPppTier(countryCode?: string | null): {
  tier: PppTierKey;
  multiplier: number;
} {
  const code = String(countryCode || 'KE').trim().toUpperCase();
  if (GLOBAL_TIER_COUNTRIES.has(code)) {
    return { tier: 'global', multiplier: 3.0 };
  }
  if (GROWTH_TIER_COUNTRIES.has(code)) {
    return { tier: 'growth', multiplier: 1.8 };
  }
  return { tier: 'standard', multiplier: 1.0 };
}

export function applyServerPppMinor(baseMinorKes: number, multiplier: number): number {
  if (!Number.isFinite(baseMinorKes) || baseMinorKes <= 0) return baseMinorKes;
  if (multiplier <= 1) return Math.round(baseMinorKes);
  const scaledKes = Math.round((baseMinorKes / 100) * multiplier);
  return Math.max(baseMinorKes, scaledKes * 100);
}

export function isMembershipTier(value: unknown): value is MembershipTierKey {
  return value === 'plus' || value === 'gold' || value === 'platinum';
}

export function isMembershipDuration(value: unknown): value is 1 | 3 | 7 | 30 | 180 {
  return value === 1 || value === 3 || value === 7 || value === 30 || value === 180;
}

export function formatMembershipDurationLabel(days: number): string {
  if (days === 1) return '24h Pass';
  if (days === 3) return 'Weekend Pass';
  if (days === 7) return '1 Week';
  if (days === 30) return '1 Month';
  if (days === 180) return '6 Months';
  return `${days} Days`;
}
