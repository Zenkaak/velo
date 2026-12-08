/**
 * Pure, deterministic safety, haptics, media fingerprinting, and Speed Date schedule helpers.
 */

export type MessageSafetyTip = {
  code: 'crypto' | 'money' | 'offplatform' | 'shortlink';
  title: string;
  body: string;
};

const CRYPTO_RE =
  /(usdt|binance|forex|bitcoin|crypto\s*invest|guaranteed\s*profit|double\s*your\s*money|trading\s*signal|wallet\s*connect)/i;
const MONEY_RE =
  /(send\s*(me\s*)?(fare|money|ksh|kes|cash|mpesa|m-pesa|airtime)|till\s*number|paybill|cashapp|gift\s*card|urgent\s*help.*send)/i;
const OFFPLATFORM_RE = /(whatsapp|wa\.me|telegram|t\.me\/|snapchat|text\s*me\s*on)/i;
const CONTACT_TOKEN_RE = /([+]?[0-9]{7,}|wa\.me|t\.me\/|@[a-z0-9_]{4,})/i;
const SHORTLINK_RE = /(bit\.ly\/|tinyurl\.com\/|rb\.gy\/|cutt\.ly\/|shorturl\.at\/)/i;

/**
 * Inspects an early incoming message (never blocks chat) and returns a gentle safety notice
 * if common romance-scam or off-platform lure patterns appear.
 */
export function inspectIncomingMessageSafety(
  body: string,
  senderMessageCountSoFar: number
): MessageSafetyTip | null {
  const text = (body ?? '').trim();
  if (text.length < 6) return null;

  if (CRYPTO_RE.test(text)) {
    return {
      code: 'crypto',
      title: 'Stay sharp on investment pitches',
      body: 'Never send crypto or join trading platforms promoted by someone you just met online.',
    };
  }
  if (senderMessageCountSoFar <= 3 && MONEY_RE.test(text)) {
    return {
      code: 'money',
      title: 'Protect your money',
      body: 'Avoid sending M-Pesa, fare, airtime, or cash before meeting in person.',
    };
  }
  if (SHORTLINK_RE.test(text)) {
    return {
      code: 'shortlink',
      title: 'Unverified shortened link',
      body: 'Be cautious opening shortened links from new matches.',
    };
  }
  if (senderMessageCountSoFar <= 1 && OFFPLATFORM_RE.test(text) && CONTACT_TOKEN_RE.test(text)) {
    return {
      code: 'offplatform',
      title: 'Keep early chats inside VELO',
      body: 'Staying in VELO chat protects your phone number and keeps block/report tools handy.',
    };
  }
  return null;
}

/**
 * Lightweight, safe haptic pulse for tactile mobile swipes and match celebrations.
 * Honors user preference (`enabled`) and OS reduced-motion setting.
 */
export function triggerHaptic(
  pattern: 'tap' | 'threshold' | 'swipe' | 'match',
  enabled = true
): void {
  if (!enabled || typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (typeof navigator.vibrate !== 'function') return;
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (pattern === 'tap') navigator.vibrate(6);
    else if (pattern === 'threshold') navigator.vibrate(10);
    else if (pattern === 'swipe') navigator.vibrate(15);
    else if (pattern === 'match') navigator.vibrate([18, 42, 28]);
  } catch {
    // Ignore browsers blocking vibration without gesture
  }
}

/**
 * Computes a lowercase hex SHA-256 fingerprint of an image Blob/File in the browser
 * for cross-account stolen-photo detection (raw bytes stay local until upload).
 */
export async function computeBlobSha256(blob: Blob): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const buffer = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

export type SpeedDateDropInfo = {
  isLive: boolean;
  isFeaturedNight: boolean;
  label: string;
  countdown: string;
  nextDropLabel: string;
};

/**
 * Computes live countdown for scheduled Speed Date windows in East Africa Time (UTC+3):
 * Daily evening drop: 8:00–9:30 PM EAT
 * Featured live drops: Thursday & Sunday 8:00–9:00 PM EAT
 */
export function getNextSpeedDateDrop(now = new Date()): SpeedDateDropInfo {
  const eatOffsetMs = 3 * 60 * 60 * 1000;
  const eatNow = new Date(now.getTime() + eatOffsetMs);
  const dow = eatNow.getUTCDay(); // 0=Sun, 4=Thu
  const hour = eatNow.getUTCHours();
  const minute = eatNow.getUTCMinutes();
  const second = eatNow.getUTCSeconds();
  const minsOfDay = hour * 60 + minute;

  const isFeaturedNight = dow === 0 || dow === 4;
  const startMin = 20 * 60; // 8:00 PM EAT
  const endMin = 21 * 60 + 30; // 9:30 PM EAT

  if (minsOfDay >= startMin && minsOfDay < endMin) {
    const remSec = (endMin - minsOfDay) * 60 - second;
    const h = Math.floor(remSec / 3600);
    const m = Math.floor((remSec % 3600) / 60);
    return {
      isLive: true,
      isFeaturedNight,
      label: isFeaturedNight ? 'Featured Live Drop · Active now' : 'Evening Drop · Active now',
      countdown: h > 0 ? `${h}h ${m}m left` : `${Math.max(1, m)}m left`,
      nextDropLabel: 'Thu & Sun 8:00 PM EAT (Featured)',
    };
  }

  let secsUntil: number;
  let nextIsToday = false;
  if (minsOfDay < startMin) {
    secsUntil = (startMin - minsOfDay) * 60 - second;
    nextIsToday = true;
  } else {
    secsUntil = (24 * 60 - minsOfDay + startMin) * 60 - second;
  }

  const h = Math.floor(secsUntil / 3600);
  const m = Math.floor((secsUntil % 3600) / 60);
  const nextDow = nextIsToday ? dow : (dow + 1) % 7;
  const nextIsFeatured = nextDow === 0 || nextDow === 4;

  return {
    isLive: false,
    isFeaturedNight: nextIsFeatured,
    label: nextIsFeatured
      ? nextIsToday
        ? 'Featured Live Drop tonight · 8:00 PM'
        : 'Featured Live Drop tomorrow · 8:00 PM'
      : nextIsToday
        ? 'Next evening drop · Tonight 8:00 PM'
        : 'Next evening drop · Tomorrow 8:00 PM',
    countdown: `Starts in ${h}h ${m}m`,
    nextDropLabel: 'Thu & Sun 8:00 PM EAT',
  };
}

/**
 * Generates contextual, low-pressure conversation starters tailored to a photo, prompt, or interest
 * so users never stall on "Hey".
 */
export function buildContextualOpeners(params: {
  firstName: string;
  context?: string | null;
  sharedInterest?: string | null;
  city?: string | null;
  promptAnswer?: string | null;
}): string[] {
  const name = params.firstName || 'there';
  const ctx = (params.context ?? '').toLowerCase();
  const interest = params.sharedInterest?.trim();
  const city = params.city?.trim();

  if (ctx.includes('voice')) {
    return [
      `Okay your voice intro definitely stood out — what’s the backstory?`,
      `Love the energy in your voice note, ${name}! How’s your week going?`,
      `Voice intro > texting every time. Quick coffee or call sometime?`,
    ];
  }
  if (ctx.includes('prompt') || params.promptAnswer) {
    return [
      `I need the full story behind that answer 👀`,
      `That prompt just bumped you to the top of my week — tell me more!`,
      `Wait, we actually agree on that. How rare is that on here?`,
    ];
  }
  if (ctx.includes('vouch')) {
    return [
      `Your friend gave you a glowing vouch — does it hold up over coffee?`,
      `Whoever vouched for you deserves a raise. What’s your weekend looking like?`,
      `Friend-approved already! What’s your go-to spot${city ? ` in ${city}` : ''}?`,
    ];
  }
  if (ctx.includes('photo')) {
    return [
      `Great shot — where was this taken?`,
      `This photo has awesome energy. Was it a spontaneous trip or planned?`,
      `Okay you win best photo on my deck today, ${name}.`,
    ];
  }
  return [
    interest
      ? `Fellow ${interest.toLowerCase()} fan here — what’s your latest favorite?`
      : `Best spot${city ? ` in ${city}` : ''} for a first coffee date?`,
    `Two options for this week: great coffee or sunset walk — which wins?`,
    `Your profile actually felt real, ${name}. What’s been the highlight of your week?`,
  ];
}

/**
 * Evaluates whether a recipient is currently inside quiet hours (defaults to 22:00–07:00 EAT).
 */
export function isWithinQuietHours(
  startHour = 22,
  endHour = 7,
  timeZone = 'Africa/Nairobi',
  now = new Date()
): boolean {
  const s = Math.min(23, Math.max(0, Math.round(startHour)));
  const e = Math.min(23, Math.max(0, Math.round(endHour)));
  if (s === e) return false;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const hourVal = Number(parts.find(p => p.type === 'hour')?.value ?? '12');
    if (s > e) {
      return hourVal >= s || hourVal < e;
    }
    return hourVal >= s && hourVal < e;
  } catch {
    return false;
  }
}

export function isSaveDataOrSlowNetwork(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  if (!conn) return false;
  return Boolean(conn.saveData || conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g');
}
