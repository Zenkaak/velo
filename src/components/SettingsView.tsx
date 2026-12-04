'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import {
  BoostSheet,
  LocationPassportSheet,
  SuperLikesSheet,
  TierPerksSheet,
  type VeloTierId,
} from '@/components/SwipeExtrasModals';
import type { VeloPrefsState, VeloSettingsState } from '@/lib/velo-local';

type Props = {
  userEmail: string;
  city: string;
  interestedInLabel: string;
  prefs: VeloPrefsState;
  settings: VeloSettingsState;
  isAdmin?: boolean;
  isGuest?: boolean;
  pushToggle?: ReactNode;
  onBack: () => void;
  onEditProfile: () => void;
  onOpenMode?: (mode: 'doubledate' | 'hangouts' | 'music' | 'astrology') => void;
  onPrefsChange: (next: VeloPrefsState) => void;
  onSettingsChange: (next: VeloSettingsState) => void;
  onShowMeChange?: (audience: string) => void;
  onLogout: () => void;
  onAccountDeleted?: () => void;
};

type DiscoveryPickerDef = {
  key: keyof VeloPrefsState;
  label: string;
  options: string[];
  multi?: boolean;
};

const DISCOVERY_DETAIL_PICKERS: DiscoveryPickerDef[] = [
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

export default function SettingsView({
  userEmail,
  city,
  interestedInLabel,
  prefs,
  settings,
  isAdmin = false,
  isGuest = false,
  pushToggle,
  onBack,
  onEditProfile: _onEditProfile,
  onOpenMode,
  onPrefsChange,
  onSettingsChange,
  onShowMeChange,
  onLogout,
  onAccountDeleted,
}: Props) {
  void _onEditProfile;
  const [modalTopic, setModalTopic] = useState<
    | 'username'
    | 'blockContacts'
    | 'phone'
    | 'support'
    | 'connected'
    | 'delete'
    | 'help'
    | 'guidelines'
    | 'safetyTips'
    | 'safetyCenter'
    | 'payment'
    | 'legal'
    | null
  >(null);
  const [legalTitle, setLegalTitle] = useState('');
  const [legalCopy, setLegalCopy] = useState('');
  const [helpQuery, setHelpQuery] = useState('');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [reportCategory, setReportCategory] = useState('App bug or speed');
  const [safetyChecklist, setSafetyChecklist] = useState<string[]>(['Meet in a busy public spot']);
  const [usernameDraft, setUsernameDraft] = useState(settings.username);
  const [contactDraft, setContactDraft] = useState('');
  const [phoneDraft, setPhoneDraft] = useState(settings.phoneNumber);
  const [supportDraft, setSupportDraft] = useState('');
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportError, setSupportError] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [feedbackNotice, setFeedbackNotice] = useState('');

  // Interactive Videos 1-3 modals
  const [activeTierModal, setActiveTierModal] = useState<VeloTierId | null>(null);
  const [tierPromptReason, setTierPromptReason] = useState<string | undefined>(undefined);
  const [showBoostSheet, setShowBoostSheet] = useState(false);
  const [showSuperLikesSheet, setShowSuperLikesSheet] = useState(false);
  const [showLocationSheet, setShowLocationSheet] = useState(false);
  const [showMeSheet, setShowMeSheet] = useState(false);
  const [activeDetailPicker, setActiveDetailPicker] = useState<DiscoveryPickerDef | null>(null);

  const boostActive = Boolean(settings.boostExpiresAt && new Date(settings.boostExpiresAt).getTime() > Date.now());

  function openLegal(title: string, copy: string) {
    setLegalTitle(title);
    setLegalCopy(copy);
    setModalTopic('legal');
  }

  async function shareVeloInvite() {
    const shareUrl = typeof window !== 'undefined' ? window.location.origin : 'https://velo.app';
    try {
      if (navigator.share) {
        await navigator.share({ title: 'VELO Mutual Dating', url: shareUrl });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        setFeedbackNotice('VELO invite link copied to clipboard.');
      }
    } catch {
      // User dismissed share
    }
  }

  function togglePickerMulti(key: 'selectedInterests' | 'selectedLanguages', val: string) {
    const current = prefs[key];
    const next = current.includes(val) ? current.filter(v => v !== val) : [...current, val];
    onPrefsChange({ ...prefs, [key]: next });
  }

  function togglePickerSingle(key: keyof VeloPrefsState, val: string) {
    onPrefsChange({ ...prefs, [key]: prefs[key] === val ? '' : val });
  }

  return (
    <div style={{ paddingBottom: 32 }}>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="icon-circle-btn"
            aria-label="Back to profile"
            onClick={onBack}
          >
            ‹
          </button>
          <h1>Settings</h1>
        </div>
        <button type="button" className="btn-text-action" onClick={onBack} style={{ color: '#e11d48', fontWeight: 700 }}>
          Done
        </button>
      </div>

      {feedbackNotice && (
        <p className="banner-notice" role="status">
          {feedbackNotice}
        </p>
      )}

      {/* Video 2 & 3 Top 3 Tier Cards + 4 Quick Tiles */}
      <div className="settings-tier-strip" aria-label="VELO Access Tiers">
        <button type="button" className="settings-tier-card platinum" onClick={() => setActiveTierModal('platinum')}>
          <strong>VELO Platinum</strong>
          <span>Priority &amp; Openers</span>
        </button>
        <button
          type="button"
          className="settings-tier-card gold"
          onClick={() => {
            setTierPromptReason(undefined);
            setActiveTierModal('gold');
          }}
        >
          <strong>VELO Gold</strong>
          <span>Likes · Rewind · Super</span>
        </button>
        <button
          type="button"
          className="settings-tier-card plus"
          onClick={() => {
            setTierPromptReason(undefined);
            setActiveTierModal('plus');
          }}
        >
          <strong>VELO Plus</strong>
          <span>Unlimited Swipes</span>
        </button>
      </div>

      <div className="settings-quick-tiles" aria-label="Quick discovery tools">
        <button
          type="button"
          className="settings-quick-tile"
          onClick={() => {
            setTierPromptReason('Super Likes and Unlimited Rewinds are included in VELO Gold — along with See Who Likes You.');
            setActiveTierModal('gold');
          }}
        >
          <span className="settings-quick-tile-icon" aria-hidden="true">⭐</span>
          <div>
            <strong>Super Likes</strong>
            <span>Included in Gold</span>
          </div>
        </button>
        <button type="button" className="settings-quick-tile" onClick={() => setShowBoostSheet(true)}>
          <span className="settings-quick-tile-icon" aria-hidden="true">⚡</span>
          <div>
            <strong>Get Boosts</strong>
            <span>{boostActive ? 'Boost active ✓' : 'Primetime & Super'}</span>
          </div>
        </button>
        <button
          type="button"
          className="settings-quick-tile"
          onClick={() => {
            const nextVis = settings.visibility === 'incognito' ? 'standard' : 'incognito';
            onSettingsChange({ ...settings, visibility: nextVis });
            setFeedbackNotice(nextVis === 'incognito' ? 'Incognito mode enabled.' : 'Standard visibility enabled.');
          }}
        >
          <span className="settings-quick-tile-icon" aria-hidden="true">🕶️</span>
          <div>
            <strong>Go Incognito</strong>
            <span>{settings.visibility === 'incognito' ? 'Active ✓' : 'Browse privately'}</span>
          </div>
        </button>
        <button type="button" className="settings-quick-tile" onClick={() => setShowLocationSheet(true)}>
          <span className="settings-quick-tile-icon" aria-hidden="true">✈️</span>
          <div>
            <strong>Passport Mode</strong>
            <span>{prefs.cityFilter || 'Any city'}</span>
          </div>
        </button>
      </div>

      {/* Account Settings */}
      <p className="settings-group-label">Account Settings</p>
      <div className="settings-menu-card">
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => {
            setPhoneDraft(settings.phoneNumber);
            setModalTopic('phone');
          }}
        >
          <div>
            <strong>Phone Number</strong>
            <span className="tabular-nums">{settings.phoneNumber || 'Add phone number'}</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
        <div className="settings-menu-row">
          <div>
            <strong>Email</strong>
            <span>{userEmail || 'Sign in to link your email'}</span>
          </div>
          <span className="settings-chevron">{isGuest ? '›' : '✓'}</span>
        </div>
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => setModalTopic('connected')}
        >
          <div>
            <strong>Connected Accounts</strong>
            <span>
              {prefs.connectDuolingo || prefs.connectSpotify
                ? [prefs.connectDuolingo ? 'Duolingo' : '', prefs.connectSpotify ? 'Spotify' : ''].filter(Boolean).join(' · ')
                : 'Connect Duolingo & Spotify'}
            </span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => setModalTopic('blockContacts')}
        >
          <div>
            <strong>Block Contacts</strong>
            <span>{settings.blockedContacts.length ? `${settings.blockedContacts.length} blocked` : 'Manage contact privacy'}</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
      </div>

      {/* Discovery Settings */}
      <p className="settings-group-label">Discovery Settings</p>
      <div className="settings-menu-card">
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => setShowLocationSheet(true)}
        >
          <div>
            <strong>Location</strong>
            <span>{prefs.cityFilter || city.trim() || 'My Current Location'}</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>

        <div className="settings-menu-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>Maximum Distance</strong>
            <span className="tabular-nums" style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-secondary)' }}>
              {prefs.maxDistance} {settings.distanceUnit}.
            </span>
          </div>
          <input
            type="range"
            min={5}
            max={150}
            value={prefs.maxDistance}
            className="velo-range"
            onChange={e => onPrefsChange({ ...prefs, maxDistance: Number(e.target.value) })}
            aria-label="Maximum distance"
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Only show people in this range</span>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.distanceOnlyInRange}
              className={`velo-switch${prefs.distanceOnlyInRange ? ' on' : ''}`}
              onClick={() => onPrefsChange({ ...prefs, distanceOnlyInRange: !prefs.distanceOnlyInRange })}
            />
          </div>
        </div>

        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => setShowMeSheet(true)}
        >
          <div>
            <strong>Show Me</strong>
            <span>{prefs.lookingForAudience || interestedInLabel}</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>

        <div className="settings-menu-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>Age Range</strong>
            <span className="tabular-nums" style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-secondary)' }}>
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
              onChange={e => onPrefsChange({ ...prefs, ageMin: Number(e.target.value) })}
              aria-label="Minimum age"
            />
            <input
              type="range"
              min={prefs.ageMin}
              max={90}
              value={prefs.ageMax}
              className="velo-range"
              onChange={e => onPrefsChange({ ...prefs, ageMax: Number(e.target.value) })}
              aria-label="Maximum age"
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Only show people in this range</span>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.ageOnlyInRange}
              className={`velo-switch${prefs.ageOnlyInRange ? ' on' : ''}`}
              onClick={() => onPrefsChange({ ...prefs, ageOnlyInRange: !prefs.ageOnlyInRange })}
            />
          </div>
        </div>

        <div className="settings-menu-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>Minimum Number of Photos</strong>
            <span className="tabular-nums" style={{ fontSize: 13, fontWeight: 700 }}>
              {prefs.minPhotos}
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={6}
            value={prefs.minPhotos}
            className="velo-range"
            onChange={e => onPrefsChange({ ...prefs, minPhotos: Number(e.target.value) })}
            aria-label="Minimum photos"
          />
        </div>

        <div className="settings-menu-row">
          <div>
            <strong>Has a bio</strong>
            <span>Only discover members with a written bio</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.hasBioOnly}
            className={`velo-switch${prefs.hasBioOnly ? ' on' : ''}`}
            onClick={() => onPrefsChange({ ...prefs, hasBioOnly: !prefs.hasBioOnly })}
          />
        </div>

        {DISCOVERY_DETAIL_PICKERS.map(picker => {
          const val = prefs[picker.key];
          const display = Array.isArray(val)
            ? val.length > 0
              ? val.join(', ')
              : 'Any'
            : (val as string) || 'Any';
          return (
            <button
              key={picker.label}
              type="button"
              className="settings-menu-row"
              style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
              onClick={() => setActiveDetailPicker(picker)}
            >
              <div>
                <strong>{picker.label}</strong>
                <span>{display}</span>
              </div>
              <span className="settings-chevron">›</span>
            </button>
          );
        })}
      </div>

      {/* Control My Visibility & Discovery */}
      <p className="settings-group-label">Control My Visibility</p>
      <div className="settings-menu-card">
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => onSettingsChange({ ...settings, visibility: 'standard' })}
        >
          <div>
            <strong>Standard</strong>
            <span>Visible in Swipe &amp; Explore to compatible members</span>
          </div>
          <span style={{ fontWeight: 800, color: settings.visibility === 'standard' ? '#ff2e63' : 'var(--ink-muted)' }}>
            {settings.visibility === 'standard' ? '✓' : ''}
          </span>
        </button>
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => onSettingsChange({ ...settings, visibility: 'incognito' })}
        >
          <div>
            <strong>Incognito</strong>
            <span>Only people you already liked can see your profile</span>
          </div>
          <span style={{ fontWeight: 800, color: settings.visibility === 'incognito' ? '#ff2e63' : 'var(--ink-muted)' }}>
            {settings.visibility === 'incognito' ? '✓' : ''}
          </span>
        </button>
      </div>

      <p className="settings-group-label">Discovery &amp; Safety</p>
      <div className="settings-menu-card">
        <div className="settings-menu-row">
          <div>
            <strong>Enable Discovery</strong>
            <span>When turned off, your card is hidden from new stacks</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.enableDiscovery}
            className={`velo-switch${settings.enableDiscovery ? ' on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, enableDiscovery: !settings.enableDiscovery })}
          />
        </div>
        <div className="settings-menu-row">
          <div>
            <strong>Photo Verified Chat</strong>
            <span>Only receive messages from complete verified profiles</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.photoVerifiedChat}
            className={`velo-switch${settings.photoVerifiedChat ? ' on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, photoVerifiedChat: !settings.photoVerifiedChat })}
          />
        </div>
      </div>

      {/* Appearance, Haptics, Web Profile, Modes */}
      <p className="settings-group-label">Personalization &amp; Modes</p>
      <div className="settings-menu-card">
        <div className="settings-menu-row">
          <div>
            <strong>Appearance</strong>
            <span>Theme preference</span>
          </div>
          <select
            className="prefs-inline-pill"
            value={settings.appearance}
            onChange={e =>
              onSettingsChange({ ...settings, appearance: e.target.value as VeloSettingsState['appearance'] })
            }
            aria-label="Appearance"
          >
            <option value="system">System default</option>
            <option value="light">Light mode</option>
            <option value="dark">Dark mode</option>
          </select>
        </div>
        <div className="settings-menu-row">
          <div>
            <strong>Swipe haptics</strong>
            <span>Tactile feedback when swiping cards</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.swipeHaptics}
            className={`velo-switch${settings.swipeHaptics ? ' on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, swipeHaptics: !settings.swipeHaptics })}
          />
        </div>
        <div className="settings-menu-row">
          <div>
            <strong>Autoplay Videos</strong>
            <span>Media playback behavior</span>
          </div>
          <select
            className="prefs-inline-pill"
            value={settings.autoplayVideos}
            onChange={e =>
              onSettingsChange({ ...settings, autoplayVideos: e.target.value as VeloSettingsState['autoplayVideos'] })
            }
            aria-label="Autoplay Videos"
          >
            <option value="wifi_mobile">On Wi-Fi and Mobile Data</option>
            <option value="wifi">On Wi-Fi only</option>
            <option value="never">Never</option>
          </select>
        </div>
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => {
            setUsernameDraft(settings.username);
            setModalTopic('username');
          }}
        >
          <div>
            <strong>Web Profile · Username</strong>
            <span>{settings.username ? `velo.app/@${settings.username}` : 'Claim Yours'}</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
        <div className="settings-menu-row">
          <div>
            <strong>Active Status</strong>
            <span>Show Active indicator on your card</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.activeStatus}
            className={`velo-switch${settings.activeStatus ? ' on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, activeStatus: !settings.activeStatus })}
          />
        </div>
        <div className="settings-menu-row">
          <div>
            <strong>Recently Active Status</strong>
            <span>Appear in &quot;Recently Active&quot; feeds</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.recentlyActiveStatus}
            className={`velo-switch${settings.recentlyActiveStatus ? ' on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, recentlyActiveStatus: !settings.recentlyActiveStatus })}
          />
        </div>
        {onOpenMode && (
          <div className="settings-menu-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
            <strong>Modes</strong>
            <div className="pref-chips-wrap">
              <button type="button" className="pref-chip" onClick={() => onOpenMode('doubledate')}>
                Double Date
              </button>
              <button type="button" className="pref-chip" onClick={() => onOpenMode('hangouts')}>
                Group Hangouts
              </button>
              <button type="button" className="pref-chip" onClick={() => onOpenMode('music')}>
                Music
              </button>
              <button type="button" className="pref-chip" onClick={() => onOpenMode('astrology')}>
                Astrology
              </button>
            </div>
          </div>
        )}
      </div>

      {/* App Settings */}
      <p className="settings-group-label">App Settings</p>
      <div className="settings-menu-card">
        {pushToggle && (
          <div className="settings-menu-row" style={{ flexWrap: 'wrap' }}>
            <div>
              <strong>Browser Push Notifications</strong>
              <span>Real-time Web Push alerts for new matches and messages</span>
            </div>
            {pushToggle}
          </div>
        )}
        <div className="settings-menu-row">
          <div>
            <strong>Email Notifications</strong>
            <span>Match summaries and security alerts</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.emailAlerts}
            className={`velo-switch${settings.emailAlerts ? ' on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, emailAlerts: !settings.emailAlerts })}
          />
        </div>
        <div className="settings-menu-row">
          <div>
            <strong>Push Alerts</strong>
            <span>New likes, matches, and messages</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.pushAlerts}
            className={`velo-switch${settings.pushAlerts ? ' on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, pushAlerts: !settings.pushAlerts })}
          />
        </div>
        <div className="settings-menu-row">
          <div>
            <strong>SMS</strong>
            <span>Account verification alerts</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.smsAlerts}
            className={`velo-switch${settings.smsAlerts ? ' on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, smsAlerts: !settings.smsAlerts })}
          />
        </div>
        <div className="settings-menu-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>Show Distances in</strong>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              {settings.distanceUnit === 'km' ? 'Kilometers' : 'Miles'}
            </span>
          </div>
          <div className="velo-unit-switch">
            <button
              type="button"
              className={settings.distanceUnit === 'km' ? 'active' : ''}
              onClick={() => {
                if (settings.distanceUnit === 'km') return;
                const converted = Math.min(200, Math.max(5, Math.round(prefs.maxDistance * 1.60934)));
                onSettingsChange({ ...settings, distanceUnit: 'km' });
                onPrefsChange({ ...prefs, maxDistance: converted });
                setFeedbackNotice(`Distance unit set to kilometers (max distance: ${converted} km).`);
              }}
            >
              Km.
            </button>
            <button
              type="button"
              className={settings.distanceUnit === 'mi' ? 'active' : ''}
              onClick={() => {
                if (settings.distanceUnit === 'mi') return;
                const converted = Math.min(200, Math.max(5, Math.round(prefs.maxDistance / 1.60934)));
                onSettingsChange({ ...settings, distanceUnit: 'mi' });
                onPrefsChange({ ...prefs, maxDistance: converted });
                setFeedbackNotice(`Distance unit set to miles (max distance: ${converted} mi).`);
              }}
            >
              Mi.
            </button>
          </div>
        </div>
      </div>

      {/* Payment Account */}
      <p className="settings-group-label">Payment Account</p>
      <div className="settings-menu-card">
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => setModalTopic('payment')}
        >
          <div>
            <strong>Manage Payment Account</strong>
            <span>
              {settings.membershipTier !== 'free'
                ? `Active: VELO ${settings.membershipTier.toUpperCase()}`
                : 'View active plan & payment method'}
            </span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() =>
            setFeedbackNotice(
              settings.membershipTier !== 'free'
                ? `Restored VELO ${settings.membershipTier.toUpperCase()} access.`
                : 'No previous paid purchase found on this account.'
            )
          }
        >
          <div>
            <strong>Restore Purchase</strong>
            <span>Sync membership status across sessions</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
      </div>

      {/* Contact Us */}
      <p className="settings-group-label">Contact Us</p>
      <div className="settings-menu-card">
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => {
            setHelpQuery('');
            setModalTopic('help');
          }}
        >
          <div>
            <strong>Help &amp; Support</strong>
            <span>Searchable guides, FAQs &amp; direct support</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => {
            setSupportError('');
            setModalTopic('support');
          }}
        >
          <div>
            <strong>Report a problem</strong>
            <span>Submit a bug, photo, or safety ticket</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
      </div>

      {/* Community */}
      <p className="settings-group-label">Community</p>
      <div className="settings-menu-card">
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => setModalTopic('guidelines')}
        >
          <div>
            <strong>Community Guidelines</strong>
            <span>Respect, consent &amp; 18+ authenticity rules</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => setModalTopic('safetyTips')}
        >
          <div>
            <strong>Safety Tips</strong>
            <span>Interactive first-date safety checklist</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => setModalTopic('safetyCenter')}
        >
          <div>
            <strong>Safety Center</strong>
            <span>Block, verify &amp; privacy controls</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
      </div>

      <div className="settings-menu-card" style={{ marginTop: 10 }}>
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => void shareVeloInvite()}
        >
          <div>
            <strong>Share VELO</strong>
            <span>Invite friends to join or Double Date</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
      </div>

      <p className="settings-group-label">Privacy &amp; Legal</p>
      <div className="settings-menu-card">
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() =>
            openLegal(
              'Privacy Policy & Cookie Preferences',
              'VELO stores only your profile details, matches, and messages needed for mutual dating. Discovery visibility, incognito browsing, active status, and contact blocking remain under your direct control at all times.'
            )
          }
        >
          <div>
            <strong>Cookie Policy &amp; Privacy Policy</strong>
            <span>Essential session storage &amp; member data controls</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() =>
            openLegal(
              'Terms of Service & Licenses',
              'Members must be 18 years or older, represent themselves accurately, and maintain respectful consent-first conduct. Violating community safety standards results in immediate account removal.'
            )
          }
        >
          <div>
            <strong>Licenses &amp; Terms of Service</strong>
            <span>18+ eligibility, fair use &amp; open-source notices</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
        {isAdmin && (
          <Link href="/admin/reports" className="settings-menu-row">
            <div>
              <strong>Moderation Reports</strong>
              <span>Review open member safety reports</span>
            </div>
            <span className="settings-chevron">›</span>
          </Link>
        )}
      </div>

      {isGuest ? (
        <Link href="/auth" className="settings-logout-card" style={{ display: 'block', textAlign: 'center' }}>
          Sign in or Create Account
        </Link>
      ) : (
        <>
          <button type="button" className="settings-logout-card" onClick={onLogout}>
            Logout
          </button>
          <button
            type="button"
            className="settings-logout-card"
            style={{ color: '#dc2626', marginTop: 10 }}
            onClick={() => {
              setDeleteConfirm('');
              setDeleteError('');
              setModalTopic('delete');
            }}
          >
            Delete Account
          </button>
        </>
      )}

      <div className="settings-version-foot">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="var(--brand)" aria-hidden="true">
          <path d="M12.3 2.2c.8 3.6-1.5 5.4-3.4 7.1A5.9 5.9 0 0 0 6.5 14a5.5 5.5 0 1 0 11 0c0-3.3-2-5.9-4.1-8.3-.4-.5-.8-1.9-1.1-3.5z" />
        </svg>
        <span className="tabular-nums">Version 1.0.0 · VELO Mutual Dating</span>
      </div>

      {/* Interactive Video 2/3 Sheets */}
      {activeTierModal && (
        <TierPerksSheet
          initialTier={activeTierModal}
          promptReason={tierPromptReason}
          onConfirm={tier => {
            onSettingsChange({ ...settings, membershipTier: tier });
            setFeedbackNotice(`VELO ${tier.toUpperCase()} unlocked!`);
          }}
          onClose={() => {
            setActiveTierModal(null);
            setTierPromptReason(undefined);
          }}
        />
      )}

      {showSuperLikesSheet && (
        <SuperLikesSheet
          onSelectPack={count => setFeedbackNotice(`${count} Super Likes added to your account.`)}
          onOpenPlatinum={() => setActiveTierModal('platinum')}
          onClose={() => setShowSuperLikesSheet(false)}
        />
      )}

      {showBoostSheet && (
        <BoostSheet
          boostActive={boostActive}
          onActivate={(mode, durationMins) => {
            const mins = durationMins ?? 30;
            onSettingsChange({
              ...settings,
              boostExpiresAt: new Date(Date.now() + mins * 60 * 1000).toISOString(),
            });
            setFeedbackNotice(`${mode === 'super' ? 'Super Boost' : mode === 'primetime' ? 'Primetime Boost' : 'Profile Boost'} activated for ${mins} minutes!`);
          }}
          onOpenGold={() => setActiveTierModal('gold')}
          onClose={() => setShowBoostSheet(false)}
        />
      )}

      {showLocationSheet && (
        <LocationPassportSheet
          currentCity={city}
          selectedCityFilter={prefs.cityFilter}
          onSelectCity={nextCity => {
            onPrefsChange({ ...prefs, cityFilter: nextCity });
            setFeedbackNotice(nextCity ? `Discovery location set to ${nextCity}.` : 'Using your current location.');
          }}
          onClose={() => setShowLocationSheet(false)}
        />
      )}

      {/* Bottom Sheet Picker for Show Me */}
      {showMeSheet && (
        <div
          className="velo-picker-backdrop"
          role="presentation"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setShowMeSheet(false);
          }}
        >
          <div className="velo-picker-sheet" role="dialog" aria-modal="true" aria-label="Show Me">
            <div className="velo-picker-head">
              <h3>Show Me</h3>
              <button type="button" className="btn-primary" style={{ minHeight: 34, padding: '6px 14px' }} onClick={() => setShowMeSheet(false)}>
                Done
              </button>
            </div>
            <div style={{ display: 'grid', gap: 8 }}>
              {['Women', 'Men', 'Non-binary', 'Everyone'].map(audience => (
                <button
                  key={audience}
                  type="button"
                  className={`location-row-card${prefs.lookingForAudience === audience ? ' active' : ''}`}
                  onClick={() => {
                    onPrefsChange({ ...prefs, lookingForAudience: audience });
                    onShowMeChange?.(audience);
                    setShowMeSheet(false);
                  }}
                >
                  <strong style={{ fontSize: 15 }}>{audience}</strong>
                  <span style={{ color: 'var(--brand)', fontWeight: 800 }}>
                    {prefs.lookingForAudience === audience ? '✓' : ''}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Sheet Picker for Basics & Lifestyle rows */}
      {activeDetailPicker && (
        <div
          className="velo-picker-backdrop"
          role="presentation"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setActiveDetailPicker(null);
          }}
        >
          <div className="velo-picker-sheet" role="dialog" aria-modal="true" aria-label={activeDetailPicker.label}>
            <div className="velo-picker-head">
              <h3>{activeDetailPicker.label}</h3>
              <button
                type="button"
                className="btn-primary"
                style={{ minHeight: 34, padding: '6px 14px' }}
                onClick={() => setActiveDetailPicker(null)}
              >
                Done
              </button>
            </div>
            <div className="pref-chips-wrap">
              {activeDetailPicker.options.map(opt => {
                const selected = activeDetailPicker.multi
                  ? (prefs[activeDetailPicker.key] as string[]).includes(opt)
                  : prefs[activeDetailPicker.key] === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    className={`pref-chip${selected ? ' selected' : ''}`}
                    onClick={() => {
                      if (activeDetailPicker.multi) {
                        togglePickerMulti(activeDetailPicker.key as 'selectedInterests' | 'selectedLanguages', opt);
                      } else {
                        togglePickerSingle(activeDetailPicker.key, opt);
                      }
                    }}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Inline Settings Dialogs */}
      {modalTopic && (
        <div
          className="report-backdrop"
          role="presentation"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setModalTopic(null);
          }}
        >
          <section className="report-dialog" role="dialog" aria-modal="true">
            <button type="button" className="report-close" onClick={() => setModalTopic(null)} aria-label="Close">
              ×
            </button>

            {modalTopic === 'username' && (
              <>
                <span className="eyebrow-line">Web Profile</span>
                <h2>Claim your VELO username</h2>
                <p className="report-lead">Share a clean link to your profile card.</p>
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    const cleaned = usernameDraft.replace(/[^a-zA-Z0-9._-]/g, '').toLowerCase();
                    onSettingsChange({ ...settings, username: cleaned });
                    setFeedbackNotice(cleaned ? `Claimed @${cleaned}` : 'Username cleared.');
                    setModalTopic(null);
                  }}
                >
                  <input
                    value={usernameDraft}
                    onChange={e => setUsernameDraft(e.target.value)}
                    placeholder="e.g. amara.nairobi"
                    maxLength={30}
                  />
                  <div className="report-dialog-foot">
                    <span />
                    <button type="submit" className="btn-primary">
                      Save Username
                    </button>
                  </div>
                </form>
              </>
            )}

            {modalTopic === 'phone' && (
              <>
                <span className="eyebrow-line">Account</span>
                <h2>Phone Number</h2>
                <p className="report-lead">Used for account recovery and verification.</p>
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    onSettingsChange({ ...settings, phoneNumber: phoneDraft.trim() || settings.phoneNumber });
                    setFeedbackNotice('Phone number updated.');
                    setModalTopic(null);
                  }}
                >
                  <input
                    value={phoneDraft}
                    onChange={e => setPhoneDraft(e.target.value)}
                    placeholder="+254 712 000 000"
                    maxLength={24}
                  />
                  <div className="report-dialog-foot">
                    <span />
                    <button type="submit" className="btn-primary">
                      Save
                    </button>
                  </div>
                </form>
              </>
            )}

            {modalTopic === 'connected' && (
              <>
                <span className="eyebrow-line">Connected Apps</span>
                <h2>Manage Connected Accounts</h2>
                <p className="report-lead">Highlight your learning streaks and top music taste on your discovery card.</p>
                <div style={{ display: 'grid', gap: 10, marginBottom: 14 }}>
                  <button
                    type="button"
                    className="connect-app-card"
                    onClick={() => onPrefsChange({ ...prefs, connectDuolingo: !prefs.connectDuolingo })}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span className="connect-app-badge" style={{ background: '#ecfccb' }}>🦉</span>
                      <div>
                        <strong style={{ display: 'block', fontSize: 14 }}>Duolingo</strong>
                        <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Streak, XP &amp; language courses</span>
                      </div>
                    </div>
                    <span style={{ fontWeight: 700, color: prefs.connectDuolingo ? '#16a34a' : '#e11d48' }}>
                      {prefs.connectDuolingo ? 'Connected ✓' : 'Connect'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="connect-app-card"
                    onClick={() => onPrefsChange({ ...prefs, connectSpotify: !prefs.connectSpotify })}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span className="connect-app-badge" style={{ background: '#dcfce7' }}>🎧</span>
                      <div>
                        <strong style={{ display: 'block', fontSize: 14 }}>Spotify</strong>
                        <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Top artists &amp; anthem</span>
                      </div>
                    </div>
                    <span style={{ fontWeight: 700, color: prefs.connectSpotify ? '#16a34a' : '#e11d48' }}>
                      {prefs.connectSpotify ? 'Connected ✓' : 'Connect'}
                    </span>
                  </button>
                </div>
                <div className="report-dialog-foot">
                  <span />
                  <button type="button" className="btn-primary" onClick={() => setModalTopic(null)}>
                    Done
                  </button>
                </div>
              </>
            )}

            {modalTopic === 'blockContacts' && (
              <>
                <span className="eyebrow-line">Privacy</span>
                <h2>Block Contacts</h2>
                <p className="report-lead">Add phone numbers or names you don’t want to see on VELO.</p>
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    const clean = contactDraft.trim();
                    if (!clean) return;
                    onSettingsChange({
                      ...settings,
                      blockedContacts: settings.blockedContacts.includes(clean)
                        ? settings.blockedContacts
                        : [...settings.blockedContacts, clean],
                    });
                    setContactDraft('');
                  }}
                >
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      value={contactDraft}
                      onChange={e => setContactDraft(e.target.value)}
                      placeholder="Name or phone number"
                      style={{ flex: 1 }}
                    />
                    <button type="submit" className="btn-primary">
                      Add
                    </button>
                  </div>
                </form>
                {settings.blockedContacts.length > 0 && (
                  <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
                    {settings.blockedContacts.map(c => (
                      <div
                        key={c}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 12px',
                          borderRadius: 10,
                          background: 'var(--bg)',
                        }}
                      >
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{c}</span>
                        <button
                          type="button"
                          className="btn-text-action"
                          onClick={() =>
                            onSettingsChange({
                              ...settings,
                              blockedContacts: settings.blockedContacts.filter(item => item !== c),
                            })
                          }
                        >
                          Unblock
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {modalTopic === 'support' && (
              <>
                <span className="eyebrow-line">Contact Us</span>
                <h2>Report a problem</h2>
                <p className="report-lead">Choose a category and describe what happened so our team can resolve it quickly.</p>
                {supportError && <p className="banner-error" role="alert">{supportError}</p>}
                <div className="pref-chips-wrap" style={{ marginBottom: 12 }}>
                  {['App bug or speed', 'Photo upload', 'Likes & matches', 'Membership billing', 'Safety concern'].map(cat => (
                    <button
                      key={cat}
                      type="button"
                      className={`pref-chip${reportCategory === cat ? ' selected' : ''}`}
                      onClick={() => setReportCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={async e => {
                    e.preventDefault();
                    if (supportBusy) return;
                    setSupportBusy(true);
                    setSupportError('');
                    try {
                      if (isGuest) {
                        setFeedbackNotice(`Support request logged (${reportCategory}).`);
                        setSupportDraft('');
                        setModalTopic(null);
                        return;
                      }
                      const supabase = createClient();
                      const { data: { session }, error: authError } = await supabase.auth.getSession();
                      if (authError || !session?.user) throw new Error('Please sign in again before contacting support.');
                      const { error } = await supabase.from('support_tickets').insert({
                        user_id: session.user.id,
                        message: `[${reportCategory}] ${supportDraft.trim()}`,
                      });
                      if (error) throw error;
                      setFeedbackNotice('Your support ticket has been submitted.');
                      setSupportDraft('');
                      setModalTopic(null);
                    } catch (error) {
                      setSupportError(error instanceof Error ? error.message : 'Could not submit your report.');
                    } finally {
                      setSupportBusy(false);
                    }
                  }}
                >
                  <textarea
                    rows={4}
                    required
                    minLength={10}
                    maxLength={4000}
                    value={supportDraft}
                    onChange={e => setSupportDraft(e.target.value)}
                    placeholder="Describe the issue..."
                  />
                  <div className="report-dialog-foot">
                    <span>10–4,000 characters</span>
                    <button type="submit" className="btn-primary" disabled={supportBusy}>
                      {supportBusy ? 'Submitting…' : 'Submit Report'}
                    </button>
                  </div>
                </form>
              </>
            )}

            {modalTopic === 'help' && (() => {
              const faqs = [
                {
                  q: 'How do Likes & mutual matching work?',
                  a: 'When someone likes your profile, they appear inside your Likes tab. Upgrade to VELO Gold or Platinum to unblur all incoming Likes, filter them, and match back instantly.',
                },
                {
                  q: 'Why can’t I see my photo on my card yet?',
                  a: 'Tap Slot 1 inside My Photos on your Profile tab to upload a JPG, PNG, or WebP picture up to 5 MB. It sets your main profile photo right away.',
                },
                {
                  q: 'How do Boost, Primetime Boost, and Super Boost differ?',
                  a: 'Standard Boost puts your profile near the top for 30 minutes, Primetime Boost activates during peak evening swipe traffic, and Super Boost spotlights you for 3 to 12 hours.',
                },
                {
                  q: 'How does Passport™ Mode work?',
                  a: 'Open Discovery Location or Passport Mode in Settings to swipe and match in Nairobi, Mombasa, Kisumu, London, Cape Town, or any custom city.',
                },
                {
                  q: 'How do I report or block someone?',
                  a: 'Tap the ⋯ menu on any match conversation or the Report button at the bottom of a profile card. Blocking immediately removes the match and prevents contact.',
                },
              ].filter(
                item =>
                  !helpQuery.trim() ||
                  item.q.toLowerCase().includes(helpQuery.trim().toLowerCase()) ||
                  item.a.toLowerCase().includes(helpQuery.trim().toLowerCase())
              );

              return (
                <>
                  <span className="eyebrow-line">Contact Us</span>
                  <h2>Help &amp; Support</h2>
                  <p className="report-lead">Search quick answers or send a request directly to VELO support.</p>
                  <input
                    type="search"
                    value={helpQuery}
                    onChange={e => setHelpQuery(e.target.value)}
                    placeholder="Search help topics (e.g. likes, photos, boost)..."
                    style={{ marginBottom: 12 }}
                  />
                  <div style={{ maxHeight: 280, overflowY: 'auto', marginBottom: 14 }}>
                    {faqs.length > 0 ? (
                      faqs.map((item, idx) => (
                        <div key={item.q} className="help-faq-item">
                          <button
                            type="button"
                            className="help-faq-q"
                            onClick={() => setOpenFaqIdx(curr => (curr === idx ? null : idx))}
                          >
                            <span>{item.q}</span>
                            <span>{openFaqIdx === idx ? '−' : '+'}</span>
                          </button>
                          {openFaqIdx === idx && <p className="help-faq-a">{item.a}</p>}
                        </div>
                      ))
                    ) : (
                      <p style={{ fontSize: 13, color: 'var(--ink-muted)' }}>No matching help articles found.</p>
                    )}
                  </div>
                  <div className="report-dialog-foot">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setModalTopic('support')}
                    >
                      Report a problem
                    </button>
                    <button type="button" className="btn-dark-pill" onClick={() => setModalTopic(null)}>
                      Done
                    </button>
                  </div>
                </>
              );
            })()}

            {modalTopic === 'guidelines' && (
              <>
                <span className="eyebrow-line">Community</span>
                <h2>VELO Community Guidelines</h2>
                <p className="report-lead">Standards that keep VELO safe, authentic, and respectful for every member.</p>
                <div className="settings-menu-card" style={{ marginBottom: 14 }}>
                  <div className="settings-menu-row">
                    <div>
                      <strong>1. Adults 18+ Only &amp; Real Photos</strong>
                      <span>Use clear, recent photos of yourself and accurate age details.</span>
                    </div>
                  </div>
                  <div className="settings-menu-row">
                    <div>
                      <strong>2. Respect &amp; Consent Always</strong>
                      <span>Treat every match with dignity. Harassment, hate speech, or unwanted explicit content triggers removal.</span>
                    </div>
                  </div>
                  <div className="settings-menu-row">
                    <div>
                      <strong>3. Zero Spam or Financial Solicitation</strong>
                      <span>Never solicit money, links, or commercial promotions inside chat threads.</span>
                    </div>
                  </div>
                </div>
                <div className="report-dialog-foot">
                  <button type="button" className="btn-secondary" onClick={() => setModalTopic('support')}>
                    Report violation
                  </button>
                  <button type="button" className="btn-dark-pill" onClick={() => setModalTopic(null)}>
                    I Agree
                  </button>
                </div>
              </>
            )}

            {modalTopic === 'safetyTips' && (
              <>
                <span className="eyebrow-line">Community</span>
                <h2>Dating Safety Tips</h2>
                <p className="report-lead">Review your personal first-date safety checklist before meeting offline.</p>
                <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
                  {[
                    'Meet in a busy public spot',
                    'Tell a trusted friend your location & live ETA',
                    'Arrange your own transportation both ways',
                    'Keep chat inside VELO until you feel completely comfortable',
                    'Never share financial info, OTPs, or home address early',
                  ].map(tip => {
                    const checked = safetyChecklist.includes(tip);
                    return (
                      <button
                        key={tip}
                        type="button"
                        className={`location-row-card${checked ? ' active' : ''}`}
                        onClick={() =>
                          setSafetyChecklist(curr =>
                            curr.includes(tip) ? curr.filter(item => item !== tip) : [...curr, tip]
                          )
                        }
                      >
                        <strong style={{ fontSize: 13 }}>{tip}</strong>
                        <span style={{ fontWeight: 800, color: checked ? 'var(--brand)' : 'var(--ink-muted)' }}>
                          {checked ? '✓' : '○'}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <button type="button" className="btn-dark-pill" style={{ width: '100%' }} onClick={() => setModalTopic(null)}>
                  Save Checklist ({safetyChecklist.length}/5)
                </button>
              </>
            )}

            {modalTopic === 'safetyCenter' && (
              <>
                <span className="eyebrow-line">Community</span>
                <h2>VELO Safety Center</h2>
                <p className="report-lead">Manage active protection settings right from here.</p>
                <div className="settings-menu-card" style={{ marginBottom: 14 }}>
                  <div className="settings-menu-row">
                    <div>
                      <strong>Photo Verified Chat</strong>
                      <span>Only receive messages from complete verified profiles</span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.photoVerifiedChat}
                      className={`velo-switch${settings.photoVerifiedChat ? ' on' : ''}`}
                      onClick={() => onSettingsChange({ ...settings, photoVerifiedChat: !settings.photoVerifiedChat })}
                    />
                  </div>
                  <div className="settings-menu-row">
                    <div>
                      <strong>Incognito Visibility</strong>
                      <span>Only people you already liked can see your profile</span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.visibility === 'incognito'}
                      className={`velo-switch${settings.visibility === 'incognito' ? ' on' : ''}`}
                      onClick={() =>
                        onSettingsChange({
                          ...settings,
                          visibility: settings.visibility === 'incognito' ? 'standard' : 'incognito',
                        })
                      }
                    />
                  </div>
                  <button
                    type="button"
                    className="settings-menu-row"
                    style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
                    onClick={() => setModalTopic('blockContacts')}
                  >
                    <div>
                      <strong>Blocked Contacts</strong>
                      <span>{settings.blockedContacts.length} currently blocked</span>
                    </div>
                    <span className="settings-chevron">›</span>
                  </button>
                </div>
                <div className="report-dialog-foot">
                  <button type="button" className="btn-secondary" onClick={() => setModalTopic('support')}>
                    Report Concern
                  </button>
                  <button type="button" className="btn-dark-pill" onClick={() => setModalTopic(null)}>
                    Done
                  </button>
                </div>
              </>
            )}

            {modalTopic === 'payment' && (
              <>
                <span className="eyebrow-line">Payment Account</span>
                <h2>Membership &amp; Billing</h2>
                <p className="report-lead">
                  Current plan:{' '}
                  <strong>
                    {settings.membershipTier === 'free'
                      ? 'VELO Free'
                      : `VELO ${settings.membershipTier.toUpperCase()}`}
                  </strong>
                </p>
                <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
                  <button
                    type="button"
                    className="location-row-card"
                    onClick={() => {
                      setModalTopic(null);
                      setActiveTierModal('gold');
                    }}
                  >
                    <div>
                      <strong style={{ display: 'block', fontSize: 14 }}>VELO Gold</strong>
                      <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>KES484.50/wk · See Who Likes You</span>
                    </div>
                    <span className="settings-chevron">›</span>
                  </button>
                  <button
                    type="button"
                    className="location-row-card"
                    onClick={() => {
                      setModalTopic(null);
                      setActiveTierModal('platinum');
                    }}
                  >
                    <div>
                      <strong style={{ display: 'block', fontSize: 14 }}>VELO Platinum</strong>
                      <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>KES839.00/wk · Priority Likes</span>
                    </div>
                    <span className="settings-chevron">›</span>
                  </button>
                </div>
                {settings.membershipTier !== 'free' && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ width: '100%' }}
                    onClick={() => {
                      onSettingsChange({ ...settings, membershipTier: 'free' });
                      setFeedbackNotice('Reverted to VELO Free plan.');
                      setModalTopic(null);
                    }}
                  >
                    Switch back to Free plan
                  </button>
                )}
              </>
            )}

            {modalTopic === 'delete' && (
              <>
                <span className="eyebrow-line" style={{ color: '#dc2626' }}>Permanent Action</span>
                <h2>Delete Account</h2>
                <p className="report-lead">
                  This permanently removes your profile, photos, likes, and matches. Type <strong>DELETE</strong> below to confirm.
                </p>
                {deleteError && <p className="banner-error" role="alert">{deleteError}</p>}
                <form
                  onSubmit={async e => {
                    e.preventDefault();
                    if (deleteBusy || deleteConfirm.trim() !== 'DELETE') {
                      setDeleteError('Please type DELETE in all caps to confirm.');
                      return;
                    }
                    setDeleteBusy(true);
                    setDeleteError('');
                    try {
                      const supabase = createClient();
                      const { error } = await supabase.rpc('delete_my_account', { p_confirm: 'DELETE' });
                      if (error) throw error;
                      await supabase.auth.signOut();
                      setModalTopic(null);
                      onAccountDeleted?.();
                    } catch (err) {
                      setDeleteError(err instanceof Error ? err.message : 'Could not delete account right now.');
                    } finally {
                      setDeleteBusy(false);
                    }
                  }}
                >
                  <input
                    value={deleteConfirm}
                    onChange={e => setDeleteConfirm(e.target.value)}
                    placeholder="Type DELETE"
                    maxLength={12}
                  />
                  <div className="report-dialog-foot">
                    <button type="button" className="btn-secondary" onClick={() => setModalTopic(null)}>
                      Keep Account
                    </button>
                    <button
                      type="submit"
                      className="btn-primary"
                      style={{ background: '#dc2626' }}
                      disabled={deleteBusy || deleteConfirm.trim() !== 'DELETE'}
                    >
                      {deleteBusy ? 'Deleting…' : 'Delete Forever'}
                    </button>
                  </div>
                </form>
              </>
            )}

            {modalTopic === 'legal' && (
              <>
                <span className="eyebrow-line">VELO Legal</span>
                <h2>{legalTitle}</h2>
                <p className="report-lead">{legalCopy}</p>
                <div className="report-dialog-foot">
                  <span />
                  <button type="button" className="btn-dark-pill" onClick={() => setModalTopic(null)}>
                    Got it
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
