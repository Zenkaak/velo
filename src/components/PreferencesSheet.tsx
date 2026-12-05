'use client';

import { useState } from 'react';
import Image from 'next/image';
import amaraPortrait from '@/assets/images/member_amara_portrait_1796375633273.jpg';
import ethanPortrait from '@/assets/images/member_ethan_portrait_1796375633938.jpg';
import zuriPortrait from '@/assets/images/member_zuri_portrait_1796375634573.jpg';
import { LocationPassportSheet, TierPerksSheet, type VeloTierId } from '@/components/SwipeExtrasModals';
import { VeloInlineSpinner } from '@/components/VeloLoader';
import { VeloMark } from '@/components/VeloLogo';
import { type VeloPrefsState } from '@/lib/velo-local';

type Props = {
  prefs: VeloPrefsState;
  currentCity?: string;
  distanceUnit?: 'km' | 'mi';
  saving?: boolean;
  hasLocation?: boolean;
  passportUnlocked?: boolean;
  onUpdateLocation?: () => Promise<void> | void;
  onChange: (next: VeloPrefsState) => void;
  onReset: () => void;
  onClose: () => void;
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

export default function PreferencesSheet({
  prefs,
  currentCity = '',
  distanceUnit = 'mi',
  saving = false,
  hasLocation = true,
  passportUnlocked = false,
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

  const activeBasicsPicker = BASICS_PICKERS.find(item => item.label === activeChip);
  const activeLifestylePicker = LIFESTYLE_PICKERS.find(item => item.label === activeChip);

  function toggleMulti(key: 'selectedInterests' | 'selectedLanguages', value: string) {
    const current = prefs[key];
    const next = current.includes(value) ? current.filter(v => v !== value) : [...current, value];
    onChange({ ...prefs, [key]: next });
  }

  function toggleSingle(key: keyof VeloPrefsState, value: string) {
    const current = prefs[key];
    onChange({ ...prefs, [key]: current === value ? '' : value });
  }

  return (
    <div className="prefs-sheet-backdrop" role="dialog" aria-modal="true" aria-label="My Preferences">
      <div className="prefs-sheet-topbar">
        <button
          type="button"
          className="prefs-back-btn"
          onClick={onClose}
          aria-label="Back"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          <span>My Preferences</span>
        </button>
        <button type="button" className="btn-text-action" style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }} onClick={onClose}>
          {saving ? <VeloInlineSpinner size={13} label="Saving…" /> : 'Done'}
        </button>
      </div>

      <div className="prefs-sheet-body">
        {/* Natural-language inline filter sentence */}
        <div className="prefs-sentence-card">
          Looking for{' '}
          <select
            className="prefs-inline-pill"
            value={prefs.lookingForAudience}
            onChange={e => onChange({ ...prefs, lookingForAudience: e.target.value })}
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
          who are within{' '}
          <span className="prefs-inline-pill tabular-nums">
            <span>{prefs.maxDistance}{distanceUnit}.</span>
            <span aria-hidden="true">›</span>
          </span>
        </div>

        {/* Sliders Row */}
        <div className="pref-card" style={{ display: 'grid', gap: 14 }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
              <strong>Maximum Distance</strong>
              <span className="tabular-nums" style={{ fontWeight: 700, color: '#e11d48' }}>
                {prefs.maxDistance} {distanceUnit}.
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={200}
              value={Math.min(200, Math.max(5, prefs.maxDistance))}
              className="velo-range"
              onChange={e => onChange({ ...prefs, maxDistance: Number(e.target.value) })}
              aria-label="Maximum distance"
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, gap: 10 }}>
              <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                {prefs.distanceOnlyInRange
                  ? `Only suggest people within ${prefs.maxDistance} ${distanceUnit}`
                  : `Prioritize within ${prefs.maxDistance} ${distanceUnit}, expand if stack runs out`}
              </span>
              <button
                type="button"
                role="switch"
                aria-label="Show people further away if I run out of profiles"
                aria-checked={!prefs.distanceOnlyInRange}
                className={`velo-switch${!prefs.distanceOnlyInRange ? ' on' : ''}`}
                onClick={() => onChange({ ...prefs, distanceOnlyInRange: !prefs.distanceOnlyInRange })}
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
                className="velo-range"
                onChange={e => onChange({ ...prefs, ageMin: Number(e.target.value) })}
                aria-label="Minimum age"
              />
              <input
                type="range"
                min={prefs.ageMin}
                max={90}
                value={prefs.ageMax}
                className="velo-range"
                onChange={e => onChange({ ...prefs, ageMax: Number(e.target.value) })}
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
                className={`velo-switch${!prefs.ageOnlyInRange ? ' on' : ''}`}
                onClick={() => onChange({ ...prefs, ageOnlyInRange: !prefs.ageOnlyInRange })}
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
              onChange={e => onChange({ ...prefs, sortOrder: e.target.value })}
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
            <VeloMark size={20} variant="gold" boxed={false} />
            <span className="pref-gold-wordmark">VELO</span>
            <span className="pref-gold-pill">GOLD</span>
          </div>
          <h3 className="pref-gold-heading">Unlock VELO Gold perks</h3>
          <p className="pref-gold-copy">
            See Who Likes You, Unlimited Rewinds, and Super Likes included in one package with VELO Gold.
          </p>
          <div className="pref-gold-foot">
            <div className="pref-avatar-stack is-large" aria-hidden="true">
              <Image src={amaraPortrait} alt="" width={48} height={48} />
              <Image src={zuriPortrait} alt="" width={48} height={48} />
              <Image src={ethanPortrait} alt="" width={48} height={48} />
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
          <div className="pref-chips-wrap">
            <button
              type="button"
              className={`pref-chip${prefs.selectedInterests.length > 0 ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Interests' ? null : 'Interests'))}
            >
              <span>Interests{prefs.selectedInterests.length > 0 ? ` (${prefs.selectedInterests.length})` : ''}</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.selectedInterests.length > 0 ? '✓' : '+'}</span>
            </button>
            <button
              type="button"
              className={`pref-chip${prefs.lookingForGoal ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Looking for' ? null : 'Looking for'))}
            >
              <span>{prefs.lookingForGoal || 'Looking for'}</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.lookingForGoal ? '✓' : '+'}</span>
            </button>
            <button
              type="button"
              className={`pref-chip${prefs.selectedLanguages.length > 0 ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Add languages' ? null : 'Add languages'))}
            >
              <span>{prefs.selectedLanguages.length > 0 ? prefs.selectedLanguages.join(', ') : 'Add languages'}</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.selectedLanguages.length > 0 ? '✓' : '+'}</span>
            </button>
            <button
              type="button"
              className={`pref-chip${prefs.zodiac ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Zodiac' ? null : 'Zodiac'))}
            >
              <span>{prefs.zodiac || 'Zodiac'}</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.zodiac ? '✓' : '+'}</span>
            </button>
            <button
              type="button"
              className={`pref-chip${prefs.education ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Education' ? null : 'Education'))}
            >
              <span>{prefs.education || 'Education'}</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.education ? '✓' : '+'}</span>
            </button>
            <button
              type="button"
              className={`pref-chip${prefs.familyPlans ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Family Plans' ? null : 'Family Plans'))}
            >
              <span>{prefs.familyPlans || 'Family Plans'}</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.familyPlans ? '✓' : '+'}</span>
            </button>
            <button
              type="button"
              className={`pref-chip${prefs.hasBioOnly ? ' selected' : ''}`}
              onClick={() => onChange({ ...prefs, hasBioOnly: !prefs.hasBioOnly })}
            >
              <span>Bio</span>
              <span className="pref-chip-plus" aria-hidden="true">{prefs.hasBioOnly ? '✓' : '+'}</span>
            </button>
            <button
              type="button"
              className={`pref-chip${prefs.minPhotos > 1 ? ' selected' : ''}`}
              onClick={() => onChange({ ...prefs, minPhotos: prefs.minPhotos >= 4 ? 1 : prefs.minPhotos + 1 })}
            >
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
          <div className="pref-chips-wrap">
            {LIFESTYLE_PICKERS.map(item => {
              const chosen = prefs[item.key] as string;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`pref-chip${chosen ? ' selected' : ''}`}
                  onClick={() => setActiveChip(current => (current === item.label ? null : item.label))}
                >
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
            onClick={() => onChange({ ...prefs, connectDuolingo: !prefs.connectDuolingo })}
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
            onClick={() => onChange({ ...prefs, connectSpotify: !prefs.connectSpotify })}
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

        <button type="button" className="btn-secondary" style={{ width: '100%' }} onClick={onReset}>
          Reset All Preferences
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
            onChange({ ...prefs, cityFilter: cityName });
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
