export const MEMBERSHIP_PLANS = {
  plus: { '1': 7900, '3': 16900, '7': 29000, '30': 58000, '180': 189600 },
  gold: { '1': 14900, '3': 29900, '7': 48450, '30': 96880, '180': 299760 },
  platinum: { '1': 24900, '3': 49900, '7': 83900, '30': 167900, '180': 479900 },
} as const;

export type MembershipTierKey = keyof typeof MEMBERSHIP_PLANS;
export type MembershipDurationKey = '1' | '3' | '7' | '30' | '180';

export const SUPER_LIKE_AMOUNTS_MINOR: Record<number, number> = {
  3: 130000,
  15: 510000,
  30: 780000,
};

export const BOOST_AMOUNTS_MINOR: Record<number, number> = {
  1: 60000,
  5: 260000,
  10: 520000,
};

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
