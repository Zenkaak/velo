export const MEMBERSHIP_PLANS = {
  plus: { '7': 29000, '30': 58000, '180': 189600 },
  gold: { '7': 48450, '30': 96880, '180': 299760 },
  platinum: { '7': 83900, '30': 167900, '180': 479900 },
} as const;

export type MembershipTierKey = keyof typeof MEMBERSHIP_PLANS;
export type MembershipDurationKey = '7' | '30' | '180';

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

export function isMembershipDuration(value: unknown): value is 7 | 30 | 180 {
  return value === 7 || value === 30 || value === 180;
}
