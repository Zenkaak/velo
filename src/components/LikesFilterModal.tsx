'use client';

import { useState } from 'react';
import {
  MAX_DISTANCE_SLIDER_KM,
  MAX_DISTANCE_SLIDER_MI,
  UNLIMITED_DISTANCE,
  isUnlimitedDistance,
  type VeloPrefsState,
} from '@/lib/velo-local';

type Props = {
  prefs: VeloPrefsState;
  discoveryPrefs?: VeloPrefsState;
  distanceUnit?: 'km' | 'mi';
  onApply: (next: VeloPrefsState) => void;
  onReset: () => void;
  onClose: () => void;
};

const FILTER_PICKERS: Array<{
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
  { key: 'communicationStyle', label: 'Communication Style', options: ['Big time texter', 'Phone caller', 'Better in person', 'Video chatter'] },
  { key: 'loveStyle', label: 'Love Style', options: ['Thoughtful gestures', 'Quality time', 'Words of affirmation', 'Touch'] },
  { key: 'pets', label: 'Pets', options: ['Dog', 'Cat', 'Bird', 'Love pets', 'Pet-free'] },
  { key: 'drinking', label: 'Drinking', options: ['Socially', 'On weekends', 'Never', 'Sober curious'] },
  { key: 'smoking', label: 'Smoking', options: ['Non-smoker', 'Social smoker', 'Trying to quit'] },
  { key: 'workout', label: 'Workout', options: ['Everyday', 'Often', 'Sometimes', 'Never'] },
  { key: 'socialMedia', label: 'Social Media', options: ['Passive scroller', 'Active', 'Off the grid'] },
];

export default function LikesFilterModal({
  prefs,
  discoveryPrefs,
  distanceUnit = 'km',
  onApply,
  onReset,
  onClose,
}: Props) {
  const [draft, setDraft] = useState<VeloPrefsState>(prefs);
  const [activePicker, setActivePicker] = useState<string | null>(null);
  const pickerConfig = FILTER_PICKERS.find(item => item.label === activePicker);

  function toggleMulti(key: 'selectedInterests' | 'selectedLanguages', val: string) {
    const current = draft[key];
    const next = current.includes(val) ? current.filter(v => v !== val) : [...current, val];
    setDraft(prev => ({ ...prev, [key]: next }));
  }

  function toggleSingle(key: keyof VeloPrefsState, val: string) {
    setDraft(prev => ({ ...prev, [key]: prev[key] === val ? '' : val }));
  }

  return (
    <div className="prefs-sheet-backdrop" role="dialog" aria-modal="true" aria-label="Filter your Likes">
      <div className="prefs-sheet-topbar">
        <button
          type="button"
          className="btn-text-action"
          onClick={() => {
            onReset();
            onClose();
          }}
          style={{ color: 'var(--ink-muted)', fontWeight: 700, fontSize: 14 }}
        >
          Clear
        </button>
        <strong style={{ fontSize: 16 }}>Filter your Likes</strong>
        <button
          type="button"
          className="btn-primary"
          style={{ minHeight: 36, padding: '6px 16px' }}
          onClick={() => {
            onApply(draft);
            onClose();
          }}
        >
          Done
        </button>
      </div>

      <div className="prefs-sheet-body">
        {discoveryPrefs && (
          <div className="pref-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <strong style={{ fontSize: 14, display: 'block' }}>Use My Preferences</strong>
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Sync filters with your Swipe discovery settings</span>
            </div>
            <button
              type="button"
              className="pref-chip selected"
              onClick={() => setDraft({ ...discoveryPrefs })}
            >
              Apply
            </button>
          </div>
        )}

        <div className="pref-card" style={{ display: 'grid', gap: 14 }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, marginBottom: 8, gap: 10 }}>
              <strong>Maximum Distance</strong>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span className="tabular-nums" style={{ fontWeight: 700, color: '#e11d48' }}>
                  {isUnlimitedDistance(draft.maxDistance)
                    ? 'No limit (Worldwide)'
                    : `${draft.maxDistance} ${distanceUnit}`}
                </span>
                <button
                  type="button"
                  className={`pref-chip${isUnlimitedDistance(draft.maxDistance) ? ' selected' : ''}`}
                  style={{ minHeight: 28, padding: '3px 10px', fontSize: 12 }}
                  onClick={() =>
                    setDraft(prev => ({
                      ...prev,
                      maxDistance: isUnlimitedDistance(prev.maxDistance) ? 50 : UNLIMITED_DISTANCE,
                      distanceOnlyInRange: isUnlimitedDistance(prev.maxDistance) ? true : false,
                    }))
                  }
                >
                  {isUnlimitedDistance(draft.maxDistance) ? 'Unlimited ✓' : 'No limit'}
                </button>
              </div>
            </div>
            <input
              type="range"
              min={5}
              max={distanceUnit === 'mi' ? MAX_DISTANCE_SLIDER_MI : MAX_DISTANCE_SLIDER_KM}
              value={
                isUnlimitedDistance(draft.maxDistance)
                  ? distanceUnit === 'mi'
                    ? MAX_DISTANCE_SLIDER_MI
                    : MAX_DISTANCE_SLIDER_KM
                  : Math.min(
                      distanceUnit === 'mi' ? MAX_DISTANCE_SLIDER_MI : MAX_DISTANCE_SLIDER_KM,
                      Math.max(5, draft.maxDistance)
                    )
              }
              className="velo-range"
              onChange={e => setDraft(prev => ({ ...prev, maxDistance: Number(e.target.value) }))}
              aria-label="Maximum distance"
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div>
              <strong style={{ fontSize: 13, display: 'block' }}>Show Me</strong>
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Gender preference</span>
            </div>
            <select
              className="prefs-inline-pill"
              value={draft.lookingForAudience}
              onChange={e => setDraft(prev => ({ ...prev, lookingForAudience: e.target.value }))}
              aria-label="Show me"
            >
              <option value="Everyone">Everyone</option>
              <option value="Women">Women</option>
              <option value="Men">Men</option>
              <option value="Non-binary">Non-binary</option>
            </select>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
              <strong>Age Range</strong>
              <span className="tabular-nums" style={{ fontWeight: 700, color: '#e11d48' }}>
                {draft.ageMin} – {draft.ageMax}
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <input
                type="range"
                min={18}
                max={draft.ageMax}
                value={draft.ageMin}
                className="velo-range"
                onChange={e => setDraft(prev => ({ ...prev, ageMin: Number(e.target.value) }))}
                aria-label="Minimum age"
              />
              <input
                type="range"
                min={draft.ageMin}
                max={100}
                value={draft.ageMax}
                className="velo-range"
                onChange={e => setDraft(prev => ({ ...prev, ageMax: Number(e.target.value) }))}
                aria-label="Maximum age"
              />
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
              <strong>Minimum Number of Photos</strong>
              <span className="tabular-nums" style={{ fontWeight: 700 }}>
                {draft.minPhotos}
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={6}
              value={draft.minPhotos}
              className="velo-range"
              onChange={e => setDraft(prev => ({ ...prev, minPhotos: Number(e.target.value) }))}
              aria-label="Minimum number of photos"
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong style={{ fontSize: 13, display: 'block' }}>Has a Bio</strong>
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Only people with written bios</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.hasBioOnly}
              className={`velo-switch${draft.hasBioOnly ? ' on' : ''}`}
              onClick={() => setDraft(prev => ({ ...prev, hasBioOnly: !prev.hasBioOnly }))}
            />
          </div>
        </div>

        <section className="pref-card" aria-label="Details & Lifestyle filters">
          <div className="pref-card-head">
            <span aria-hidden="true">🎛️</span>
            <h3>More Filters</h3>
          </div>
          <div className="pref-chips-wrap">
            {FILTER_PICKERS.map(item => {
              const val = draft[item.key];
              const active = Array.isArray(val) ? val.length > 0 : Boolean(val);
              const labelText = Array.isArray(val)
                ? val.length > 0
                  ? `${item.label} (${val.length})`
                  : item.label
                : (val as string) || item.label;
              return (
                <button
                  key={item.label}
                  type="button"
                  className={`pref-chip${active ? ' selected' : ''}`}
                  onClick={() => setActivePicker(cur => (cur === item.label ? null : item.label))}
                >
                  {labelText}
                </button>
              );
            })}
          </div>

          {pickerConfig && (
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <p style={{ margin: '0 0 8px', fontSize: 12, fontWeight: 700, color: 'var(--ink)' }}>
                Select {pickerConfig.label}
              </p>
              <div className="pref-chips-wrap">
                {pickerConfig.options.map(opt => {
                  const selected = pickerConfig.multi
                    ? (draft[pickerConfig.key] as string[]).includes(opt)
                    : draft[pickerConfig.key] === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      className={`pref-chip${selected ? ' selected' : ''}`}
                      onClick={() => {
                        if (pickerConfig.multi) {
                          toggleMulti(pickerConfig.key as 'selectedInterests' | 'selectedLanguages', opt);
                        } else {
                          toggleSingle(pickerConfig.key, opt);
                        }
                      }}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
