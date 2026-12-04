'use client';

import { useState } from 'react';
import Image from 'next/image';
import amaraPortrait from '@/assets/images/member_amara_portrait_1796375633273.jpg';
import ethanPortrait from '@/assets/images/member_ethan_portrait_1796375633938.jpg';
import zuriPortrait from '@/assets/images/member_zuri_portrait_1796375634573.jpg';
import type { VeloPrefsState } from '@/lib/velo-local';

type Props = {
  prefs: VeloPrefsState;
  distanceUnit?: 'km' | 'mi';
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
  distanceUnit = 'mi',
  onChange,
  onReset,
  onClose,
}: Props) {
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<'good' | 'bad' | null>(null);
  const [feedbackDismissed, setFeedbackDismissed] = useState(false);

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
          className="btn-text-action"
          onClick={onClose}
          style={{ color: 'var(--ink)', fontWeight: 700, fontSize: 15 }}
        >
          ← My Preferences
        </button>
        <button type="button" className="btn-primary" style={{ minHeight: 38, padding: '8px 18px' }} onClick={onClose}>
          Done
        </button>
      </div>

      <div className="prefs-sheet-body">
        {/* Video 1 0:26 Sentence Card */}
        <div className="prefs-sentence-card">
          Looking for{' '}
          <select
            className="prefs-inline-pill"
            value={prefs.lookingForAudience}
            onChange={e => onChange({ ...prefs, lookingForAudience: e.target.value })}
            aria-label="Looking for audience"
          >
            <option value="Everyone">Everyone</option>
            <option value="Women">Women</option>
            <option value="Men">Men</option>
            <option value="Non-binary">Non-binary</option>
          </select>{' '}
          in{' '}
          <input
            className="prefs-inline-pill"
            style={{ width: 120, fontWeight: 700 }}
            value={prefs.cityFilter}
            onChange={e => onChange({ ...prefs, cityFilter: e.target.value })}
            placeholder="All Cities"
            aria-label="Filter by city"
          />{' '}
          ages{' '}
          <span className="prefs-inline-pill tabular-nums">
            {prefs.ageMin} - {prefs.ageMax}
          </span>{' '}
          who are within{' '}
          <span className="prefs-inline-pill tabular-nums">
            {prefs.maxDistance}
            {distanceUnit}.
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
              max={150}
              value={prefs.maxDistance}
              className="velo-range"
              onChange={e => onChange({ ...prefs, maxDistance: Number(e.target.value) })}
              aria-label="Maximum distance"
            />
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

        {/* VELO Free All-Access Banner (Video 1 0:27 analog without paywall) */}
        <div className="pref-plus-banner">
          <div>
            <span className="velo-free-banner-tag" style={{ color: '#e11d48' }}>
              VELO ALL-ACCESS · FREE
            </span>
            <p style={{ margin: '3px 0 0', fontSize: 12, color: 'var(--ink-secondary)' }}>
              Every basic &amp; lifestyle filter unlocked free for all members.
            </p>
          </div>
          <div className="pref-avatar-stack" aria-hidden="true">
            <Image src={amaraPortrait} alt="" width={34} height={34} />
            <Image src={zuriPortrait} alt="" width={34} height={34} />
            <Image src={ethanPortrait} alt="" width={34} height={34} />
          </div>
        </div>

        {/* Basics White Card (Video 1 0:28-0:30) */}
        <section className="pref-card" aria-label="Basics preferences">
          <div className="pref-card-head">
            <span aria-hidden="true">🪪</span>
            <h3>Basics</h3>
          </div>
          <p className="pref-card-sub">Tap any filter to fine-tune who you see in discovery.</p>
          <div className="pref-chips-wrap">
            <button
              type="button"
              className={`pref-chip${prefs.selectedInterests.length > 0 ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Interests' ? null : 'Interests'))}
            >
              Interests{prefs.selectedInterests.length > 0 ? ` (${prefs.selectedInterests.length})` : ''}
            </button>
            <button
              type="button"
              className={`pref-chip${prefs.lookingForGoal ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Looking for' ? null : 'Looking for'))}
            >
              {prefs.lookingForGoal || 'Looking for'}
            </button>
            <button
              type="button"
              className={`pref-chip${prefs.selectedLanguages.length > 0 ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Add languages' ? null : 'Add languages'))}
            >
              {prefs.selectedLanguages.length > 0 ? prefs.selectedLanguages.join(', ') : 'Add languages'}
            </button>
            <button
              type="button"
              className={`pref-chip${prefs.zodiac ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Zodiac' ? null : 'Zodiac'))}
            >
              {prefs.zodiac || 'Zodiac'}
            </button>
            <button
              type="button"
              className={`pref-chip${prefs.education ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Education' ? null : 'Education'))}
            >
              {prefs.education || 'Education'}
            </button>
            <button
              type="button"
              className={`pref-chip${prefs.familyPlans ? ' selected' : ''}`}
              onClick={() => setActiveChip(current => (current === 'Family Plans' ? null : 'Family Plans'))}
            >
              {prefs.familyPlans || 'Family Plans'}
            </button>
            <button
              type="button"
              className={`pref-chip${prefs.hasBioOnly ? ' selected' : ''}`}
              onClick={() => onChange({ ...prefs, hasBioOnly: !prefs.hasBioOnly })}
            >
              Bio {prefs.hasBioOnly ? '✓' : ''}
            </button>
            <button
              type="button"
              className={`pref-chip${prefs.minPhotos > 1 ? ' selected' : ''}`}
              onClick={() => onChange({ ...prefs, minPhotos: prefs.minPhotos >= 4 ? 1 : prefs.minPhotos + 1 })}
            >
              Number of Photos ({prefs.minPhotos}+)
            </button>
          </div>

          {activeBasicsPicker && (
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <p style={{ margin: '0 0 8px', fontSize: 12, fontWeight: 700, color: 'var(--ink)' }}>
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

        {/* Lifestyle White Card (Video 1 0:30-0:32) */}
        <section className="pref-card" aria-label="Lifestyle preferences">
          <div className="pref-card-head">
            <span aria-hidden="true">✨</span>
            <h3>Lifestyle</h3>
          </div>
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
                  {chosen || item.label}
                </button>
              );
            })}
          </div>

          {activeLifestylePicker && (
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <p style={{ margin: '0 0 8px', fontSize: 12, fontWeight: 700, color: 'var(--ink)' }}>
                {activeLifestylePicker.label}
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

        {/* Connect White Card (Video 1 0:32) */}
        <section className="pref-card" aria-label="Connected apps preferences">
          <div className="pref-card-head">
            <span aria-hidden="true">🔗</span>
            <h3>Connect</h3>
          </div>
          <div className="pref-chips-wrap">
            <button
              type="button"
              className={`pref-chip${prefs.connectDuolingo ? ' selected' : ''}`}
              onClick={() => onChange({ ...prefs, connectDuolingo: !prefs.connectDuolingo })}
            >
              🦉 Duolingo {prefs.connectDuolingo ? '✓' : ''}
            </button>
            <button
              type="button"
              className={`pref-chip${prefs.connectSpotify ? ' selected' : ''}`}
              onClick={() => onChange({ ...prefs, connectSpotify: !prefs.connectSpotify })}
            >
              🎧 Spotify {prefs.connectSpotify ? '✓' : ''}
            </button>
          </div>
        </section>

        <button type="button" className="btn-secondary" style={{ width: '100%' }} onClick={onReset}>
          Reset All Preferences
        </button>

        {/* Bottom Recommendation Feedback Banner (Video 1 0:26-0:33) */}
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
    </div>
  );
}
