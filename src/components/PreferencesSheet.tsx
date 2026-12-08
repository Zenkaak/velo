'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import amaraPortrait from '@/assets/images/member_amara_portrait_1796375633273.jpg';
import ethanPortrait from '@/assets/images/member_ethan_portrait_1796375633938.jpg';
import zuriPortrait from '@/assets/images/member_zuri_portrait_1796375634573.jpg';
import type { VeloTierId } from '@/components/SwipeExtrasModals';

const LocationPassportSheet = dynamic(
  () => import('@/components/SwipeExtrasModals').then(m => m.LocationPassportSheet),
  { ssr: false }
);
const TierPerksSheet = dynamic(
  () => import('@/components/SwipeExtrasModals').then(m => m.TierPerksSheet),
  { ssr: false }
);
import { VeloInlineSpinner } from '@/components/VeloLoader';
import { VeloMark } from '@/components/VeloLogo';
import {
  MAX_DISTANCE_SLIDER_KM,
  MAX_DISTANCE_SLIDER_MI,
  UNLIMITED_DISTANCE,
  isUnlimitedDistance,
  type VeloPrefsState,
} from '@/lib/velo-local';

type Props = {
  prefs: VeloPrefsState;
  currentCity?: string;
  distanceUnit?: 'km' | 'mi';
  saving?: boolean;
  saveError?: string;
  hydrated?: boolean;
  hasLocation?: boolean;
  passportUnlocked?: boolean;
  onRetryLoad?: () => Promise<void> | void;
  onUpdateLocation?: () => Promise<void> | void;
  onChange: (next: VeloPrefsState) => void;
  onReset: () => Promise<void> | void;
  onClose: () => Promise<void> | void;
};

const BASICS_PICKERS: Array<{
  key: keyof VeloPrefsState;
  label: string;
  options: string[];
  multi?: boolean;
}> = [
  {
    key: 'selectedInterests',
    label: 'Interests',
    multi: true,
    options: ['Coffee', 'Travel', 'Foodie', 'Soul music', 'Art Galleries', 'Live Jazz', 'Fitness', 'Cinema'],
  },
  {
    key: 'lookingForGoal',
    label: 'Looking for',
    options: ['Long-term partner', 'Long-term, open to short', 'Short-term, open to long', 'New friends', 'Still figuring it out'],
  },
  {
    key: 'selectedLanguages',
    label: 'Add languages',
    multi: true,
    options: ['English', 'Swahili', 'French', 'Spanish', 'Arabic', 'German'],
  },
  {
    key: 'zodiac',
    label: 'Zodiac',
    options: ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'],
  },
  {
    key: 'education',
    label: 'Education',
    options: ['Bachelors', 'In College', 'Masters', 'PhD', 'Trade School'],
  },
  {
    key: 'familyPlans',
    label: 'Family Plans',
    options: ['Want children', 'Open to kids', 'Not sure yet', 'Not for me'],
  },
];

const LIFESTYLE_PICKERS: Array<{
  key: keyof VeloPrefsState;
  label: string;
  options: string[];
}> = [
  { key: 'communicationStyle', label: 'Communication Style', options: ['Big time texter', 'Phone caller', 'Better in person', 'Video chatter'] },
  { key: 'loveStyle', label: 'Love Style', options: ['Thoughtful gestures', 'Quality time', 'Words of affirmation', 'Touch'] },
  { key: 'pets', label: 'Pets', options: ['Dog', 'Cat', 'Bird', 'Love pets', 'Pet-free'] },
  { key: 'drinking', label: 'Drinking', options: ['Socially', 'On weekends', 'Never', 'Sober curious'] },
  { key: 'smoking', label: 'Smoking', options: ['Non-smoker', 'Social smoker', 'Trying to quit'] },
  { key: 'workout', label: 'Workout', options: ['Everyday', 'Often', 'Sometimes', 'Never'] },
  { key: 'socialMedia', label: 'Social Media', options: ['Passive scroller', 'Active', 'Off the grid'] },
];

function PrefChipIcon({ name }: { name: string }) {
  const common = {
    width: 15,
    height: 15,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.85,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (name) {
    case 'Interests':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
          <circle cx="17.25" cy="7.25" r="3.25" />
          <polygon points="7.25 13.5 11 20 3.5 20" />
          <rect x="14" y="13.8" width="6.5" height="6.5" rx="1.5" />
        </svg>
      );
    case 'Looking for':
      return (
        <svg {...common}>
          <path d="M2.5 12s3.5-5.5 9.5-5.5S21.5 12 21.5 12s-3.5 5.5-9.5 5.5S2.5 12 2.5 12Z" />
          <circle cx="12" cy="12" r="2.6" />
        </svg>
      );
    case 'Add languages':
      return (
        <svg {...common}>
          <path d="m4 6 6 10M4 16l6-10M2 10h10M14 18l3.5-9 3.5 9M15 15.5h5" />
        </svg>
      );
    case 'Zodiac':
      return (
        <svg {...common}>
          <path d="M15.5 18.5A7 7 0 0 1 9 6.2a7 7 0 1 0 9.8 9.8 6.9 6.9 0 0 1-3.3 2.5Z" />
        </svg>
      );
    case 'Education':
      return (
        <svg {...common}>
          <path d="m3 9.5 9-4 9 4-9 4-9-4Z" />
          <path d="M6.5 11.2v4.3c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5v-4.3" />
        </svg>
      );
    case 'Family Plans':
      return (
        <svg {...common}>
          <circle cx="9" cy="18" r="1.5" />
          <circle cx="17" cy="18" r="1.5" />
          <path d="M5 7h2l1.6 7h9.4l1.5-5H8" />
        </svg>
      );
    case 'Bio':
      return (
        <svg {...common}>
          <path d="m14.5 5.5 4 4L8 20H4v-4L14.5 5.5Z" />
        </svg>
      );
    case 'Number of Photos':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <circle cx="8.5" cy="10" r="1.5" />
          <path d="m21 16-5-5-6 6" />
        </svg>
      );
    case 'Communication Style':
    case 'Love Style':
      return (
        <svg {...common}>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 3.5V16H6.5A2.5 2.5 0 0 1 4 13.5v-8Z" />
          <path d="M12 12.2s-3-1.8-3-3.7a1.7 1.7 0 0 1 3-.9 1.7 1.7 0 0 1 3 .9c0 1.9-3 3.7-3 3.7Z" />
        </svg>
      );
    case 'Pets':
      return (
        <svg {...common}>
          <circle cx="6.5" cy="9.5" r="1.4" />
          <circle cx="10.2" cy="6.8" r="1.4" />
          <circle cx="14.2" cy="6.8" r="1.4" />
          <circle cx="17.8" cy="9.5" r="1.4" />
          <path d="M8.5 16.5c0-2 1.6-3.5 3.5-3.5s3.5 1.5 3.5 3.5c0 1.3-1.1 2-3.5 2s-3.5-.7-3.5-2Z" />
        </svg>
      );
    case 'Drinking':
      return (
        <svg {...common}>
          <path d="M8 3h8l-1 6.5a3 3 0 0 1-6 0L8 3Z" />
          <path d="M12 12.5V20M9 20h6" />
        </svg>
      );
    case 'Smoking':
      return (
        <svg {...common}>
          <rect x="3" y="14" width="14" height="3.2" rx="1" />
          <path d="M19 14v3.2M15 9.5c0-1.5 1.5-2 1.5-3.5" />
        </svg>
      );
    case 'Workout':
      return (
        <svg {...common}>
          <path d="M6.5 7v10M17.5 7v10M4 9v6M20 9v6M6.5 12h11" />
        </svg>
      );
    case 'Verified':
      return (
        <svg {...common}>
          <path d="M12 3 4.5 6.2v5.3c0 4.6 3.2 8.7 7.5 9.8 4.3-1.1 7.5-5.2 7.5-9.8V6.2L12 3Z" />
          <path d="m9 12.2 2 2 4-4.2" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3.5" />
          <path d="M15.5 12v1.2a2.2 2.2 0 0 0 4.4 0V12a8 8 0 1 0-3.2 6.4" />
        </svg>
      );
  }
}

export default function PreferencesSheet({
  prefs,
  currentCity = '',
  distanceUnit = 'mi',
  saving = false,
  saveError = '',
  hydrated = true,
  hasLocation = true,
  passportUnlocked = false,
  onRetryLoad,
  onUpdateLocation,
  onChange,
  onReset,
  onClose,
}: Props) {
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<'good' | 'bad' | null>(null);
  const [feedbackDismissed, setFeedbackDismissed] = useState(false);
  const [showTierSheet, setShowTierSheet] = useState(false);
  const [tierInitial, setTierInitial] = useState<VeloTierId>('gold');
  const [tierReason, setTierReason] = useState<string | undefined>(undefined);
  const [showLocationSheet, setShowLocationSheet] = useState(false);
  const [locating, setLocating] = useState(false);
  const [closing, setClosing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const activeBasicsPicker = BASICS_PICKERS.find(item => item.label === activeChip);
  const activeLifestylePicker = LIFESTYLE_PICKERS.find(item => item.label === activeChip);
  const showSavingSpinner = saving || closing || resetting;

  function emitChange(next: VeloPrefsState) {
    if (!hydrated || closing || resetting) return;
    onChange(next);
  }

  async function handleClose() {
    if (closing || resetting) return;
    setClosing(true);
    try {
      await Promise.resolve(onClose());
    } finally {
      setClosing(false);
    }
  }

  async function handleReset() {
    if (!hydrated || closing || resetting) return;
    setResetting(true);
    try {
      await Promise.resolve(onReset());
    } finally {
      setResetting(false);
    }
  }

  function toggleMulti(key: 'selectedInterests' | 'selectedLanguages', value: string) {
    const current = prefs[key];
    const next = current.includes(value) ? current.filter(v => v !== value) : [...current, value];
    emitChange({ ...prefs, [key]: next });
  }

  function toggleSingle(key: keyof VeloPrefsState, value: string) {
    const current = prefs[key];
    emitChange({ ...prefs, [key]: current === value ? '' : value });
  }

  return (
    <div className="prefs-sheet-backdrop" role="dialog" aria-modal="true" aria-label="My Preferences">
      <div className="prefs-sheet-topbar">
        <button
          type="button"
          className="prefs-back-btn"
          disabled={closing || resetting}
          onClick={() => void handleClose()}
          aria-label="Back"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          <span>My Preferences</span>
        </button>
        <button
          type="button"
          className="btn-text-action"
          style={{ fontWeight: 600, fontSize: 14, color: 'var(--ink)' }}
          disabled={closing || resetting}
          onClick={() => void handleClose()}
          aria-label="Done and close preferences"
        >
          {showSavingSpinner ? <VeloInlineSpinner size={13} label="Saving…" /> : 'Done'}
        </button>
      </div>

      <div className="prefs-sheet-body">
        {saveError && (
          <p className="banner-error" role="alert" style={{ margin: 0 }}>
            {saveError}
          </p>
        )}

        {!hydrated && (
          <div
            className="pref-card"
            role="status"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
          >
            <span style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
              {retrying ? 'Loading your saved preferences…' : 'Syncing your saved preferences from your account…'}
            </span>
            {onRetryLoad && (
              <button
                type="button"
                className="pref-chip"
                disabled={retrying}
                style={{ minHeight: 30, padding: '4px 12px', fontSize: 12 }}
                onClick={() => {
                  setRetrying(true);
                  void Promise.resolve(onRetryLoad()).finally(() => setRetrying(false));
                }}
              >
                {retrying ? <VeloInlineSpinner size={12} label="Retrying…" /> : 'Retry'}
              </button>
            )}
          </div>
        )}

        {/* Natural-language inline filter sentence */}
        <div className="prefs-sentence-card">
          Looking for{' '}
          <select
            className="prefs-inline-pill"
            value={prefs.lookingForAudience}
            disabled={!hydrated}
            onChange={e => emitChange({ ...prefs, lookingForAudience: e.target.value })}
            aria-label="Looking for audience"
          >
            <option value="Everyone">Everyone ›</option>
            <option value="Women">Women ›</option>
            <option value="Men">Men ›</option>
            <option value="Non-binary">Non-binary ›</option>
          </select>{' '}
          in{' '}
          <button
            type="button"
            className="prefs-inline-pill"
            onClick={() => setShowLocationSheet(true)}
          >
            <span>{(passportUnlocked ? prefs.cityFilter : '') || currentCity || 'Nearby'}</span>
            <span aria-hidden="true">›</span>
          </button>{' '}
          ages{' '}
          <span className="prefs-inline-pill tabular-nums">
            <span>{prefs.ageMin} - {prefs.ageMax}</span>
            <span aria-hidden="true">›</span>
          </span>{' '}
          {isUnlimitedDistance(prefs.maxDistance) ? (
            <>
              anywhere{' '}
              <span className="prefs-inline-pill">
                <span>worldwide</span>
              </span>
            </>
          ) : (
            <>
              who are within{' '}
              <span className="prefs-inline-pill tabular-nums">
                <span>{prefs.maxDistance} {distanceUnit}</span>
                <span aria-hidden="true">›</span>
              </span>
            </>
          )}
        </div>

        {/* Sliders Row */}
        <div className="pref-card" style={{ display: 'grid', gap: 14 }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, marginBottom: 8, gap: 10 }}>
              <strong>Maximum Distance</strong>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span className="tabular-nums" style={{ fontWeight: 700, color: '#e11d48' }}>
                  {isUnlimitedDistance(prefs.maxDistance)
                    ? 'No limit (Worldwide)'
                    : `${prefs.maxDistance} ${distanceUnit}`}
                </span>
                <button
                  type="button"
                  className={`pref-chip${isUnlimitedDistance(prefs.maxDistance) ? ' selected' : ''}`}
                  style={{ minHeight: 28, padding: '3px 10px', fontSize: 12 }}
                  disabled={!hydrated}
                  onClick={() => {
                    const currentlyUnlimited = isUnlimitedDistance(prefs.maxDistance);
                    emitChange({
                      ...prefs,
                      maxDistance: currentlyUnlimited ? 50 : UNLIMITED_DISTANCE,
                      distanceOnlyInRange: currentlyUnlimited ? true : false,
                    });
                  }}
                >
                  {isUnlimitedDistance(prefs.maxDistance) ? 'Unlimited ✓' : 'No limit'}
                </button>
              </div>
            </div>
            <input
              type="range"
              min={5}
              max={distanceUnit === 'mi' ? MAX_DISTANCE_SLIDER_MI : MAX_DISTANCE_SLIDER_KM}
              value={
                isUnlimitedDistance(prefs.maxDistance)
                  ? distanceUnit === 'mi'
                    ? MAX_DISTANCE_SLIDER_MI
                    : MAX_DISTANCE_SLIDER_KM
                  : Math.min(
                      distanceUnit === 'mi' ? MAX_DISTANCE_SLIDER_MI : MAX_DISTANCE_SLIDER_KM,
                      Math.max(5, prefs.maxDistance)
                    )
              }
              disabled={!hydrated}
              className="velo-range"
              onChange={e => emitChange({ ...prefs, maxDistance: Number(e.target.value) })}
              aria-label="Maximum distance"
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, gap: 10 }}>
              <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                {isUnlimitedDistance(prefs.maxDistance)
                  ? 'Worldwide — no upper distance limit applied'
                  : prefs.distanceOnlyInRange
                    ? `Only suggest people within ${prefs.maxDistance} ${distanceUnit}`
                    : `Prioritize within ${prefs.maxDistance} ${distanceUnit}, expand if stack runs out`}
              </span>
              <button
                type="button"
                role="switch"
                aria-label="Show people further away if I run out of profiles"
                aria-checked={isUnlimitedDistance(prefs.maxDistance) || !prefs.distanceOnlyInRange}
                disabled={!hydrated || isUnlimitedDistance(prefs.maxDistance)}
                className={`velo-switch${isUnlimitedDistance(prefs.maxDistance) || !prefs.distanceOnlyInRange ? ' on' : ''}`}
                onClick={() => emitChange({ ...prefs, distanceOnlyInRange: !prefs.distanceOnlyInRange })}
              />
            </div>
            {onUpdateLocation && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, gap: 10 }}>
                <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  {hasLocation ? 'GPS distance active on your account' : 'Enable GPS so distance range matches accurately'}
                </span>
                <button
                  type="button"
                  className="pref-chip"
                  disabled={locating}
                  style={{ minHeight: 30, padding: '4px 11px', fontSize: 12 }}
                  onClick={() => {
                    setLocating(true);
                    void Promise.resolve(onUpdateLocation()).finally(() => setLocating(false));
                  }}
                >
                  {locating ? <VeloInlineSpinner size={12} label="Locating…" /> : hasLocation ? 'Refresh GPS' : 'Use GPS'}
                </button>
              </div>
            )}
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
              <strong>Age Range</strong>
              <span className="tabular-nums" style={{ fontWeight: 700, color: '#e11d48' }}>
                {prefs.ageMin} – {prefs.ageMax}
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <input
                type="range"
                min={18}
                max={prefs.ageMax}
                value={prefs.ageMin}
                disabled={!hydrated}
                className="velo-range"
                onChange={e => emitChange({ ...prefs, ageMin: Number(e.target.value) })}
                aria-label="Minimum age"
              />
              <input
                type="range"
                min={prefs.ageMin}
                max={100}
                value={prefs.ageMax}
                disabled={!hydrated}
                className="velo-range"
                onChange={e => emitChange({ ...prefs, ageMax: Number(e.target.value) })}
                aria-label="Maximum age"
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
              <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                Show people slightly out of my preferred range
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={!prefs.ageOnlyInRange}
                disabled={!hydrated}
                className={`velo-switch${!prefs.ageOnlyInRange ? ' on' : ''}`}
                onClick={() => emitChange({ ...prefs, ageOnlyInRange: !prefs.ageOnlyInRange })}
              />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <strong style={{ fontSize: 13, display: 'block' }}>Sort Discovery By</strong>
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Applies instantly to Swipe &amp; Grid</span>
            </div>
            <select
              className="prefs-inline-pill"
              value={prefs.sortOrder}
              disabled={!hydrated}
              onChange={e => emitChange({ ...prefs, sortOrder: e.target.value })}
              aria-label="Sort profiles"
            >
              <option value="recommended">Recommended</option>
              <option value="age-youngest">Youngest first</option>
              <option value="age-oldest">Oldest first</option>
              <option value="name">Name A–Z</option>
            </select>
          </div>
        </div>

        {/* VELO Gold Promo Block */}
        <div className="pref-gold-promo">
          <div className="pref-gold-brand-row">
            <VeloMark size={18} variant="gold" boxed={false} />
            <span className="pref-gold-wordmark">VELO</span>
            <span className="pref-gold-pill">GOLD</span>
          </div>
          <h3 className="pref-gold-heading">Get better matches with premium preferences</h3>
          <p className="pref-gold-copy">
            Set premium preferences to see profiles that better match your vibe with VELO Gold.
          </p>
          <div className="pref-gold-foot">
            <div className="pref-avatar-stack is-compact" aria-hidden="true">
              <Image src={amaraPortrait} alt="" width={42} height={42} />
              <Image src={zuriPortrait} alt="" width={42} height={42} />
              <Image src={ethanPortrait} alt="" width={42} height={42} />
            </div>
            <button
              type="button"
              className="btn-dark-pill pref-unlock-btn"
              onClick={() => setShowTierSheet(true)}
            >
              Unlock
            </button>
          </div>
        </div>

        {/* Basics Section */}
        <section className="pref-section-clean" aria-label="Basics preferences">
          <h3 className="pref-section-title">Basics</h3>
          <div className="pref-chips-wrap is-ghost-list">
            <button
              type="button"
              className={`pref-chip is-ghost${prefs.selectedInterests.length > 0 ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Interests' ? null : 'Interests'))}
            >
              <span className="pref-chip-ico"><PrefChipIcon name="Interests" /></span>
              <span>Interests{prefs.selectedInterests.length > 0 ? ` (${prefs.selectedInterests.length})` : ''}</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.selectedInterests.length > 0 ? '✓' : '+'}</span>
            </button>
            <button
              type="button"
              className={`pref-chip is-ghost${prefs.lookingForGoal ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Looking for' ? null : 'Looking for'))}
            >
              <span className="pref-chip-ico"><PrefChipIcon name="Looking for" /></span>
              <span>{prefs.lookingForGoal || 'Looking for'}</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.lookingForGoal ? '✓' : '+'}</span>
            </button>
            <button
              type="button"
              className={`pref-chip is-ghost${prefs.selectedLanguages.length > 0 ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Add languages' ? null : 'Add languages'))}
            >
              <span className="pref-chip-ico"><PrefChipIcon name="Add languages" /></span>
              <span>{prefs.selectedLanguages.length > 0 ? prefs.selectedLanguages.join(', ') : 'Add languages'}</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.selectedLanguages.length > 0 ? '✓' : '+'}</span>
            </button>
            <button
              type="button"
              className={`pref-chip is-ghost${prefs.zodiac ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Zodiac' ? null : 'Zodiac'))}
            >
              <span className="pref-chip-ico"><PrefChipIcon name="Zodiac" /></span>
              <span>{prefs.zodiac || 'Zodiac'}</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.zodiac ? '✓' : '+'}</span>
            </button>
            <button
              type="button"
              className={`pref-chip is-ghost${prefs.education ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Education' ? null : 'Education'))}
            >
              <span className="pref-chip-ico"><PrefChipIcon name="Education" /></span>
              <span>{prefs.education || 'Education'}</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.education ? '✓' : '+'}</span>
            </button>
            <button
              type="button"
              className={`pref-chip is-ghost${prefs.familyPlans ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Family Plans' ? null : 'Family Plans'))}
            >
              <span className="pref-chip-ico"><PrefChipIcon name="Family Plans" /></span>
              <span>{prefs.familyPlans || 'Family Plans'}</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.familyPlans ? '✓' : '+'}</span>
            </button>
            <button
              type="button"
              className={`pref-chip is-ghost${prefs.hasBioOnly ? ' selected' : ''}`}
              disabled={!hydrated}
              onClick={() => emitChange({ ...prefs, hasBioOnly: !prefs.hasBioOnly })}
            >
              <span className="pref-chip-ico"><PrefChipIcon name="Bio" /></span>
              <span>Bio</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.hasBioOnly ? '✓' : '+'}</span>
            </button>
            <button
              type="button"
              className={`pref-chip is-ghost${prefs.verifiedOnly ? ' selected' : ''}`}
              disabled={!hydrated}
              onClick={() => emitChange({ ...prefs, verifiedOnly: !prefs.verifiedOnly })}
            >
              <span className="pref-chip-ico"><PrefChipIcon name="Verified" /></span>
              <span>Verified Only · Free</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.verifiedOnly ? '✓' : '+'}</span>
            </button>
            <button
              type="button"
              className={`pref-chip is-ghost${prefs.minPhotos > 1 ? ' selected' : ''}`}
              disabled={!hydrated}
              onClick={() => emitChange({ ...prefs, minPhotos: prefs.minPhotos >= 4 ? 1 : prefs.minPhotos + 1 })}
            >
              <span className="pref-chip-ico"><PrefChipIcon name="Number of Photos" /></span>
              <span>Number of Photos{prefs.minPhotos > 1 ? ` (${prefs.minPhotos}+)` : ''}</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.minPhotos > 1 ? '✓' : '+'}</span>
            </button>
          </div>

          {activeBasicsPicker && (
            <div className="pref-picker-drawer">
              <p style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>
                Select {activeBasicsPicker.label}
              </p>
              <div className="pref-chips-wrap">
                {activeBasicsPicker.options.map(option => {
                  const selected = activeBasicsPicker.multi
                    ? (prefs[activeBasicsPicker.key] as string[]).includes(option)
                    : prefs[activeBasicsPicker.key] === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      className={`pref-chip${selected ? ' selected' : ''}`}
                      onClick={() => {
                        if (activeBasicsPicker.multi) {
                          toggleMulti(activeBasicsPicker.key as 'selectedInterests' | 'selectedLanguages', option);
                        } else {
                          toggleSingle(activeBasicsPicker.key, option);
                        }
                      }}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Lifestyle Section */}
        <section className="pref-section-clean" aria-label="Lifestyle preferences">
          <h3 className="pref-section-title">Lifestyle</h3>
          <div className="pref-chips-wrap is-ghost-list">
            {LIFESTYLE_PICKERS.map(item => {
              const chosen = prefs[item.key] as string;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`pref-chip is-ghost${chosen ? ' selected' : ''}`}
                  onClick={() => setActiveChip(current => (current === item.label ? null : item.label))}
                >
                  <span className="pref-chip-ico"><PrefChipIcon name={item.label} /></span>
                  <span>{chosen || item.label}</span>
                  <span className="pref-chip-plus" aria-hidden="true">{chosen ? '✓' : '+'}</span>
                </button>
              );
            })}
          </div>

          {activeLifestylePicker && (
            <div className="pref-picker-drawer">
              <p style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>
                Select {activeLifestylePicker.label}
              </p>
              <div className="pref-chips-wrap">
                {activeLifestylePicker.options.map(option => {
                  const selected = prefs[activeLifestylePicker.key] === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      className={`pref-chip${selected ? ' selected' : ''}`}
                      onClick={() => toggleSingle(activeLifestylePicker.key, option)}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Connect Apps */}
        <section className="pref-section-clean" aria-label="Connected apps preferences" style={{ display: 'grid', gap: 10 }}>
          <h3 className="pref-section-title">Connect</h3>
          <button
            type="button"
            className="connect-app-card"
            disabled={!hydrated}
            onClick={() => emitChange({ ...prefs, connectDuolingo: !prefs.connectDuolingo })}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className="connect-app-badge" style={{ background: '#ecfccb' }} aria-hidden="true">
                🦉
              </span>
              <div>
                <strong style={{ display: 'block', fontSize: 14 }}>Connect Duolingo</strong>
                <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  Show your streak, XP, and courses in Swipe
                </span>
              </div>
            </div>
            <span style={{ fontSize: 13, fontWeight: 700, color: prefs.connectDuolingo ? '#16a34a' : '#e11d48' }}>
              {prefs.connectDuolingo ? 'Connected ✓' : 'Connect ›'}
            </span>
          </button>

          <button
            type="button"
            className="connect-app-card"
            disabled={!hydrated}
            onClick={() => emitChange({ ...prefs, connectSpotify: !prefs.connectSpotify })}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className="connect-app-badge" style={{ background: '#dcfce7' }} aria-hidden="true">
                🎧
              </span>
              <div>
                <strong style={{ display: 'block', fontSize: 14 }}>Connect Spotify</strong>
                <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  Highlight your top artists &amp; anthem
                </span>
              </div>
            </div>
            <span style={{ fontSize: 13, fontWeight: 700, color: prefs.connectSpotify ? '#16a34a' : '#e11d48' }}>
              {prefs.connectSpotify ? 'Connected ✓' : 'Connect ›'}
            </span>
          </button>
        </section>

        <button
          type="button"
          className="btn-secondary"
          style={{ width: '100%' }}
          disabled={!hydrated || resetting || closing}
          onClick={() => void handleReset()}
        >
          {resetting ? <VeloInlineSpinner size={13} label="Resetting…" /> : 'Reset All Preferences'}
        </button>

        {/* Bottom Recommendation Feedback Banner */}
        {!feedbackDismissed && (
          <div className="pref-sticky-feedback" role="region" aria-label="Recommendation feedback">
            <div className="pref-sticky-feedback-head">
              <div>
                <strong style={{ fontSize: 14, display: 'block' }}>
                  How are your recommendations lately?
                </strong>
                <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  {feedback
                    ? 'Thanks! Your discovery feed has been updated.'
                    : 'Your feedback helps improve who you see first.'}
                </span>
              </div>
              <button
                type="button"
                className="icon-plain-btn"
                aria-label="Dismiss feedback prompt"
                onClick={() => setFeedbackDismissed(true)}
              >
                ×
              </button>
            </div>
            <div className="pref-feedback-btns">
              <button
                type="button"
                className={`pref-feedback-btn${feedback === 'bad' ? ' active' : ''}`}
                onClick={() => setFeedback('bad')}
              >
                ✕ Not good
              </button>
              <button
                type="button"
                className={`pref-feedback-btn${feedback === 'good' ? ' active' : ''}`}
                onClick={() => setFeedback('good')}
              >
                ✓ Good
              </button>
            </div>
          </div>
        )}
      </div>

      {showTierSheet && (
        <TierPerksSheet
          initialTier={tierInitial}
          promptReason={tierReason}
          onClose={() => {
            setShowTierSheet(false);
            setTierReason(undefined);
            setTierInitial('gold');
          }}
        />
      )}

      {showLocationSheet && (
        <LocationPassportSheet
          currentCity={currentCity}
          selectedCityFilter={passportUnlocked ? prefs.cityFilter : ''}
          passportUnlocked={passportUnlocked}
          onSelectCity={cityName => {
            if (cityName && !passportUnlocked) return;
            emitChange({ ...prefs, cityFilter: cityName });
          }}
          onRequireUpgrade={() => {
            setShowLocationSheet(false);
            setTierInitial('plus');
            setTierReason(
              'Passport Mode lets you swipe and match in any city. Upgrade to VELO Plus, Gold, or Platinum to unlock it.'
            );
            setShowTierSheet(true);
          }}
          onClose={() => setShowLocationSheet(false)}
        />
      )}
    </div>
  );
}
