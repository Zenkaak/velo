'use client';

import { useState } from 'react';
import type { VeloProfileExtras } from '@/lib/velo-local';

export type InterestTabKey =
  | 'interests'
  | 'currentlyInto'
  | 'movieNight'
  | 'watching'
  | 'rootingFor'
  | 'playing'
  | 'listening';

type InterestTabDef = {
  key: InterestTabKey;
  label: string;
  icon: string;
  multi?: boolean;
  options: string[];
};

export const INTEREST_TAB_DEFS: InterestTabDef[] = [
  {
    key: 'interests',
    label: 'Interests',
    icon: '✨',
    multi: true,
    options: [
      'Coffee',
      'Travel',
      'Foodie',
      'Soul music',
      'Art Galleries',
      'Live Jazz',
      'Fitness',
      'Cinema',
      'Outdoors',
      'Festivals',
      'Photography',
      'Cooking',
      'Gaming',
      'Reading',
      'Hiking',
      'Fashion',
      'Brunch',
      'Yoga',
      'Podcasts',
      'Karaoke',
      'Street Food',
      'Gardening',
    ],
  },
  {
    key: 'currentlyInto',
    label: 'Currently Into',
    icon: '⚡',
    options: [
      'Specialty Coffee',
      'Morning Runs',
      'Rooftop Jazz',
      'Film Photography',
      'Pilates',
      'Vinyl Records',
      'Solo Travel',
      'Afro-Soul',
      'Matcha & Pastries',
      'Sunday Farmers Markets',
      'Cooking New Recipes',
      'Coastal Road Trips',
    ],
  },
  {
    key: 'movieNight',
    label: 'Movie night',
    icon: '🎬',
    options: [
      'Sci-Fi Thrillers',
      'Rom-Com Classics',
      'A24 Indies',
      'True Crime Docs',
      'Action & Heists',
      'Studio Ghibli',
      'Mystery Whodunits',
      'Comedy Specials',
      '90s Throwbacks',
      'Foreign Cinema',
    ],
  },
  {
    key: 'watching',
    label: 'Watching',
    icon: '📺',
    options: [
      'The Bear',
      'Severance',
      'Abbott Elementary',
      'Formula 1: Drive to Survive',
      'Chef’s Table',
      'Planet Earth',
      'Anime',
      'Stand-up Comedy',
      'K-Dramas',
      'Travel Vlogs',
    ],
  },
  {
    key: 'rootingFor',
    label: 'Rooting for',
    icon: '🏆',
    options: [
      'Arsenal',
      'Liverpool',
      'Barcelona',
      'Real Madrid',
      'Kenya Athletics',
      'Ferrari F1',
      'Mercedes F1',
      'Golden State Warriors',
      'Harambee Stars',
      'Track & Field',
    ],
  },
  {
    key: 'playing',
    label: 'Playing',
    icon: '🎮',
    options: [
      'EA Sports FC',
      'Mario Kart',
      'Chess',
      'Padel & Tennis',
      'Acoustic Guitar',
      'The Legend of Zelda',
      'Board Games',
      'Valorant',
      'NBA 2K',
      'Badminton',
    ],
  },
  {
    key: 'listening',
    label: 'Listening',
    icon: '🎧',
    options: [
      'Afrobeats',
      'R&B & Neo-Soul',
      'Amapiano',
      'Indie Folk',
      'Jazz & Lo-Fi',
      'Hip-Hop',
      'Benga & Kenyan Pop',
      'Electronic / House',
      'Gospel & Acoustic',
      'Classic Soul',
    ],
  },
];

export type HighlightPickerKey =
  | 'height'
  | 'jobTitle'
  | 'relationshipGoal'
  | 'zodiac'
  | 'education'
  | 'familyPlans'
  | 'communicationStyle'
  | 'loveStyle'
  | 'pets'
  | 'drinking'
  | 'smoking'
  | 'workout'
  | 'socialMedia'
  | 'topArtists'
  | 'duolingoCourse'
  | 'prompt3Answer'
  | 'languages';

export const HIGHLIGHT_CHIP_OPTIONS: Record<
  HighlightPickerKey,
  { title: string; subtitle: string; options: string[]; allowCustom?: boolean; placeholder?: string }
> = {
  height: {
    title: 'Height',
    subtitle: 'Tap to select your height',
    options: ['5\'2" (157 cm)', '5\'4" (163 cm)', '5\'6" (168 cm)', '5\'8" (173 cm)', '5\'10" (178 cm)', '6\'0" (183 cm)', '6\'2" (188 cm)'],
    allowCustom: true,
    placeholder: 'e.g. 5\'9" (175 cm)',
  },
  jobTitle: {
    title: 'Role / Career',
    subtitle: 'Tap an option or type your own',
    options: [
      'Software Engineer',
      'Product Designer',
      'Doctor / Healthcare',
      'Entrepreneur',
      'Architect',
      'Creative Director',
      'Finance & Strategy',
      'Educator',
      'Student',
    ],
    allowCustom: true,
    placeholder: 'e.g. Product Designer at Studio',
  },
  relationshipGoal: {
    title: 'Looking for',
    subtitle: 'Tap what you are open to on VELO',
    options: [
      'Long-term partner',
      'Long-term, open to short',
      'Short-term, open to long',
      'Short-term fun',
      'New friends',
      'Still figuring it out',
    ],
  },
  zodiac: {
    title: 'Zodiac',
    subtitle: 'Tap your star sign',
    options: ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'],
  },
  education: {
    title: 'Education',
    subtitle: 'Tap your education level',
    options: ['Bachelors', 'In College', 'High School', 'PhD', 'In Grad School', 'Masters', 'Trade School'],
  },
  familyPlans: {
    title: 'Family Plans',
    subtitle: 'Tap your family preference',
    options: ['I want children', 'I don\'t want children', 'I have children & want more', 'I have children & don\'t want more', 'Not sure yet'],
  },
  communicationStyle: {
    title: 'Communication Style',
    subtitle: 'Tap how you prefer to connect',
    options: ['I stay on WhatsApp all day', 'Big time texter', 'Phone caller', 'Video chatter', 'Bad texter', 'Better in person'],
  },
  loveStyle: {
    title: 'Love Style',
    subtitle: 'Tap your primary love language',
    options: ['Thoughtful gestures', 'Presents', 'Touch', 'Compliments', 'Time together'],
  },
  pets: {
    title: 'Pets',
    subtitle: 'Tap your pet vibe',
    options: ['Dog', 'Cat', 'Reptile', 'Amphibian', 'Bird', 'Fish', 'Don\'t have but love', 'Pet-free', 'All the pets'],
  },
  drinking: {
    title: 'Drinking',
    subtitle: 'Tap what fits you',
    options: ['Not for me', 'Sober', 'Sober curious', 'On special occasions', 'Socially on weekends', 'Most nights'],
  },
  smoking: {
    title: 'Smoking',
    subtitle: 'Tap your preference',
    options: ['Social smoker', 'Smoker when drinking', 'Non-smoker', 'Smoker', 'Trying to quit'],
  },
  workout: {
    title: 'Workout',
    subtitle: 'Tap your fitness routine',
    options: ['Everyday', 'Often', 'Sometimes', 'Never'],
  },
  socialMedia: {
    title: 'Social Media',
    subtitle: 'Tap your social media habit',
    options: ['Influencer status', 'Socially active', 'Off the grid', 'Passive scroller'],
  },
  topArtists: {
    title: 'Top artists (Spotify)',
    subtitle: 'Tap artists to showcase on your profile',
    options: ['Sauti Sol', 'Burna Boy', 'Tems', 'Bien', 'Nikita Kering', 'Wizkid', 'Kendrick Lamar', 'SZA'],
    allowCustom: true,
    placeholder: 'e.g. Sauti Sol, Tems',
  },
  duolingoCourse: {
    title: 'Duolingo Course & Streak',
    subtitle: 'Tap a course to display on your card',
    options: ['French · 45 day streak', 'Spanish · 30 day streak', 'Swahili · 60 day streak', 'Japanese · 21 day streak', 'German · 14 day streak'],
    allowCustom: true,
    placeholder: 'e.g. French · 45 day streak',
  },
  prompt3Answer: {
    title: 'Profile Prompt Answer',
    subtitle: 'Tap a starter answer or write your own',
    options: [
      'I make a mean Sunday brunch and always bring dessert.',
      'Give me good coffee, live music, and a spontaneous road trip.',
      'Fluent in playlists, inside jokes, and finding hidden cafés.',
    ],
    allowCustom: true,
    placeholder: 'Write your prompt answer...',
  },
  languages: {
    title: 'Languages',
    subtitle: 'Select or enter languages separated by commas',
    options: ['English', 'Swahili', 'English, Swahili', 'English, French', 'English, Spanish', 'English, Kikuyu', 'English, Arabic'],
    allowCustom: true,
    placeholder: 'e.g. English, Swahili, French',
  },
};

export function InterestTabsSheet({
  initialTab = 'interests',
  extras,
  onSaveExtras,
  onClose,
}: {
  initialTab?: InterestTabKey;
  extras: VeloProfileExtras;
  onSaveExtras: (next: VeloProfileExtras) => void;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<InterestTabKey>(initialTab);
  const [customDraft, setCustomDraft] = useState('');

  const currentDef = INTEREST_TAB_DEFS.find(t => t.key === activeTab) ?? INTEREST_TAB_DEFS[0];

  function isSelected(option: string): boolean {
    if (currentDef.key === 'interests') {
      return extras.interests.some(item => item.toLowerCase() === option.toLowerCase());
    }
    const val = String(extras[currentDef.key] ?? '');
    return val.split(',').map(v => v.trim().toLowerCase()).includes(option.toLowerCase());
  }

  function handleChipClick(option: string) {
    if (currentDef.key === 'interests') {
      const exists = extras.interests.some(i => i.toLowerCase() === option.toLowerCase());
      const nextInterests = exists
        ? extras.interests.filter(i => i.toLowerCase() !== option.toLowerCase())
        : [...extras.interests, option].slice(0, 30);
      onSaveExtras({ ...extras, interests: nextInterests });
      return;
    }

    const currentItems = String(extras[currentDef.key] ?? '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const exists = currentItems.some(i => i.toLowerCase() === option.toLowerCase());
    const nextList = exists
      ? currentItems.filter(i => i.toLowerCase() !== option.toLowerCase())
      : [...currentItems, option].slice(0, 4);
    onSaveExtras({
      ...extras,
      [currentDef.key]: nextList.join(', '),
    });
  }

  return (
    <div
      className="velo-picker-backdrop"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="velo-picker-sheet" role="dialog" aria-modal="true" aria-label="My Interests">
        <div className="velo-picker-head">
          <div>
            <h3 style={{ margin: 0 }}>My Interests</h3>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              Tap any tag to add or remove right away
            </span>
          </div>
          <button
            type="button"
            className="btn-primary"
            style={{ minHeight: 36, padding: '6px 16px' }}
            onClick={onClose}
          >
            Done
          </button>
        </div>

        <div className="interest-tabs-bar" role="tablist" aria-label="Interest categories">
          {INTEREST_TAB_DEFS.map(tab => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              className={`interest-tab-btn${activeTab === tab.key ? ' active' : ''}`}
              onClick={() => {
                setActiveTab(tab.key);
                setCustomDraft('');
              }}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        <div className="pref-chips-wrap">
          {currentDef.options.map(option => {
            const active = isSelected(option);
            return (
              <button
                key={option}
                type="button"
                className={`pref-chip${active ? ' selected' : ''}`}
                onClick={() => handleChipClick(option)}
              >
                {active ? '✓ ' : '+ '}
                {option}
              </button>
            );
          })}
        </div>

        <form
          style={{ display: 'flex', gap: 8, marginTop: 4 }}
          onSubmit={e => {
            e.preventDefault();
            const val = customDraft.trim();
            if (!val) return;
            handleChipClick(val);
            setCustomDraft('');
          }}
        >
          <input
            value={customDraft}
            onChange={e => setCustomDraft(e.target.value)}
            placeholder={`Add custom ${currentDef.label.toLowerCase()}...`}
            maxLength={40}
            style={{ flex: 1 }}
          />
          <button type="submit" className="btn-secondary" disabled={!customDraft.trim()}>
            Add +
          </button>
        </form>
      </div>
    </div>
  );
}

export function ProfileHighlightPickerSheet({
  fieldKey,
  currentValue,
  onSelectValue,
  onClose,
}: {
  fieldKey: HighlightPickerKey;
  currentValue: string;
  onSelectValue: (value: string) => void;
  onClose: () => void;
}) {
  const cfg = HIGHLIGHT_CHIP_OPTIONS[fieldKey];
  const [draft, setDraft] = useState(currentValue);

  return (
    <div
      className="velo-picker-backdrop"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="velo-picker-sheet" role="dialog" aria-modal="true" aria-label={cfg.title}>
        <div className="velo-picker-head">
          <div>
            <h3 style={{ margin: 0 }}>{cfg.title}</h3>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{cfg.subtitle}</span>
          </div>
          <button
            type="button"
            className="btn-primary"
            style={{ minHeight: 36, padding: '6px 16px' }}
            onClick={onClose}
          >
            Done
          </button>
        </div>

        <div className="pref-chips-wrap">
          {cfg.options.map(option => {
            const active = currentValue.toLowerCase() === option.toLowerCase();
            return (
              <button
                key={option}
                type="button"
                className={`pref-chip${active ? ' selected' : ''}`}
                onClick={() => {
                  const next = active ? '' : option;
                  onSelectValue(next);
                  setDraft(next);
                  if (!cfg.allowCustom) onClose();
                }}
              >
                {option}
              </button>
            );
          })}
        </div>

        {cfg.allowCustom && (
          <form
            style={{ display: 'flex', gap: 8 }}
            onSubmit={e => {
              e.preventDefault();
              onSelectValue(draft.trim());
              onClose();
            }}
          >
            <input
              value={draft}
              onChange={e => setDraft(e.target.value)}
              placeholder={cfg.placeholder || `Enter ${cfg.title.toLowerCase()}...`}
              maxLength={120}
              style={{ flex: 1 }}
            />
            <button type="submit" className="btn-primary">
              Save
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
