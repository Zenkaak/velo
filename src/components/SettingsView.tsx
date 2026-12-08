'use client';

import { useEffect, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import amaraPortrait from '@/assets/images/member_amara_portrait_1796375633273.jpg';
import ethanPortrait from '@/assets/images/member_ethan_portrait_1796375633938.jpg';
import zuriPortrait from '@/assets/images/member_zuri_portrait_1796375634573.jpg';
import { createClient } from '@/lib/supabase/client';
import type { VeloTierId } from '@/components/SwipeExtrasModals';

const BoostSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.BoostSheet), { ssr: false });
const LocationPassportSheet = dynamic(
  () => import('@/components/SwipeExtrasModals').then(m => m.LocationPassportSheet),
  { ssr: false }
);
const SuperLikesSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.SuperLikesSheet), { ssr: false });
const TierPerksSheet = dynamic(() => import('@/components/SwipeExtrasModals').then(m => m.TierPerksSheet), { ssr: false });
import { VeloInlineSpinner } from '@/components/VeloLoader';
import { VeloMark } from '@/components/VeloLogo';
import {
  MAX_DISTANCE_SLIDER_KM,
  MAX_DISTANCE_SLIDER_MI,
  UNLIMITED_DISTANCE,
  isUnlimitedDistance,
  type VeloPrefsState,
  type VeloSettingsState,
} from '@/lib/velo-local';

type Props = {
  userEmail: string;
  city: string;
  interestedInLabel: string;
  prefs: VeloPrefsState;
  settings: VeloSettingsState;
  verifiedTier?: 'free' | 'plus' | 'gold' | 'platinum';
  boostActive?: boolean;
  saving?: boolean;
  saveError?: string;
  isAdmin?: boolean;
  isGuest?: boolean;
  pushToggle?: ReactNode;
  onBack: () => Promise<void> | void;
  onEditProfile: () => void;
  onOpenMode?: (mode: 'doubledate' | 'hangouts' | 'music' | 'astrology') => void;
  onPrefsChange: (next: VeloPrefsState) => void;
  onSettingsChange: (next: VeloSettingsState) => void;
  onDistanceUnitChange?: (unit: 'km' | 'mi', convertedMaxDistance?: number) => void;
  onVerifiedOnlyToggle?: (enabled: boolean) => void;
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

function DiscoveryRowIcon({ label }: { label: string }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (label) {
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
          <path d="M12 3v1.5M7 4.2l.8 1.3M17 4.2l-.8 1.3" />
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
          <path d="m16 5 1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2Z" />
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
          <path d="M14 9V5.5a3.5 3.5 0 0 1 3.5 3.5H14Z" />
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
          <path d="M19 14v3.2M15 9.5c0-1.5 1.5-2 1.5-3.5M18 10c0-1.2 1.2-1.8 1.2-3" />
        </svg>
      );
    case 'Workout':
      return (
        <svg {...common}>
          <path d="M6.5 7v10M17.5 7v10M4 9v6M20 9v6M6.5 12h11" />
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

export default function SettingsView({
  userEmail,
  city,
  interestedInLabel,
  prefs,
  settings,
  verifiedTier: verifiedTierProp,
  boostActive: boostActiveProp,
  saving = false,
  saveError = '',
  isAdmin = false,
  isGuest = false,
  pushToggle,
  onBack,
  onEditProfile: _onEditProfile,
  onOpenMode,
  onPrefsChange,
  onSettingsChange,
  onDistanceUnitChange,
  onVerifiedOnlyToggle,
  onShowMeChange,
  onLogout,
  onAccountDeleted,
}: Props) {
  void _onEditProfile;
  const [closing, setClosing] = useState(false);
  const [verifiedTier, setVerifiedTier] = useState<'free' | 'plus' | 'gold' | 'platinum'>(
    verifiedTierProp ?? 'free'
  );
  const [tierSyncing, setTierSyncing] = useState(false);

  async function handleBack() {
    if (closing) return;
    setClosing(true);
    try {
      await Promise.resolve(onBack());
    } finally {
      setClosing(false);
    }
  }
  useEffect(() => {
    if (verifiedTierProp !== undefined) {
      setVerifiedTier(verifiedTierProp);
      return;
    }
    let active = true;
    void createClient().rpc('get_my_membership_tier').then(({ data, error }) => {
      if (!active || error) return;
      setVerifiedTier(data === 'plus' || data === 'gold' || data === 'platinum' ? data : 'free');
    });
    return () => { active = false; };
  }, [verifiedTierProp]);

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
    | null
  >(null);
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

  const boostExpiryMs = settings.boostExpiresAt ? new Date(settings.boostExpiresAt).getTime() : NaN;
  const boostActive =
    boostActiveProp !== undefined
      ? boostActiveProp
      : Boolean(settings.boostExpiresAt && Number.isFinite(boostExpiryMs) && boostExpiryMs > Date.now());
  const hasPaidAccess = verifiedTier !== 'free';
  const isIncognitoActive = hasPaidAccess && settings.visibility === 'incognito';
  const activePassportCity = hasPaidAccess ? prefs.cityFilter : '';

  function requirePaidFeature(feature: string) {
    if (hasPaidAccess) return true;
    setTierPromptReason(`${feature} is included with VELO Plus, Gold, and Platinum memberships.`);
    setActiveTierModal('plus');
    return false;
  }

  function toggleIncognito() {
    if (!isIncognitoActive && !requirePaidFeature('Incognito Mode')) return;
    const nextVis = isIncognitoActive ? 'standard' : 'incognito';
    onSettingsChange({ ...settings, visibility: nextVis });
    setFeedbackNotice(nextVis === 'incognito' ? 'Incognito mode enabled.' : 'Standard visibility enabled.');
  }

  function openPassportMode() {
    if (!requirePaidFeature('Passport Mode')) return;
    setShowLocationSheet(true);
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

  const distanceSuffix = settings.distanceUnit === 'km' ? ' km' : ' mi';
  const distanceUnlimited = isUnlimitedDistance(prefs.maxDistance);
  const distanceSliderMax = settings.distanceUnit === 'mi' ? MAX_DISTANCE_SLIDER_MI : MAX_DISTANCE_SLIDER_KM;

  return (
    <div className="settings-screen-root" style={{ paddingBottom: 32 }}>
      <div className="settings-topbar">
        <div className="settings-topbar-left">
          <button
            type="button"
            className="settings-back-arrow"
            aria-label="Back to profile"
            disabled={closing}
            onClick={() => void handleBack()}
          >
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5M12 19l-7-7 7-7" />
            </svg>
          </button>
          <h1>Settings</h1>
        </div>
        <button
          type="button"
          className="settings-done-link"
          disabled={closing}
          onClick={() => void handleBack()}
        >
          {saving || closing ? <VeloInlineSpinner size={13} label="Saving…" /> : 'Done'}
        </button>
      </div>

      {saveError && (
        <p className="banner-error" role="alert">
          {saveError}
        </p>
      )}

      {feedbackNotice && (
        <p className="banner-notice" role="status">
          {feedbackNotice}
        </p>
      )}

      {/* Top 3 Stacked White Tier Cards */}
      <div className="settings-tier-strip" aria-label="VELO Access Tiers">
        <button type="button" className="settings-tier-card" onClick={() => setActiveTierModal('platinum')}>
          <div className="settings-tier-brand-row">
            <span className="settings-tier-wordmark">VELO</span>
            <span className="settings-tier-badge is-platinum">PLATINUM</span>
          </div>
          <span className="settings-tier-sub">Priority Likes, See who Likes you &amp; More</span>
        </button>
        <button
          type="button"
          className="settings-tier-card"
          onClick={() => {
            setTierPromptReason(undefined);
            setActiveTierModal('gold');
          }}
        >
          <div className="settings-tier-brand-row">
            <span className="settings-tier-wordmark">VELO</span>
            <span className="settings-tier-badge is-gold">GOLD</span>
          </div>
          <span className="settings-tier-sub">See who Likes You &amp; More!</span>
        </button>
        <button
          type="button"
          className="settings-tier-card"
          onClick={() => {
            setTierPromptReason(undefined);
            setActiveTierModal('plus');
          }}
        >
          <div className="settings-tier-brand-row">
            <span className="settings-tier-wordmark">VELO</span>
            <span className="settings-tier-badge is-plus">PLUS</span>
          </div>
          <span className="settings-tier-sub">Unlimited Likes &amp; More!</span>
        </button>
      </div>

      {/* 2x2 Centered Quick Action Tiles */}
      <div className="settings-quick-tiles" aria-label="Quick discovery tools">
        <button
          type="button"
          className="settings-quick-tile"
          onClick={() => setShowSuperLikesSheet(true)}
        >
          <span className="settings-quick-tile-icon is-blue" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="#3b82f6">
              <path d="M12 2.5 14.9 8.4l6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.5Z" />
            </svg>
          </span>
          <strong>Get Super Likes</strong>
        </button>
        <button type="button" className="settings-quick-tile" onClick={() => setShowBoostSheet(true)}>
          <span className="settings-quick-tile-icon is-purple" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="#d946ef">
              <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
            </svg>
          </span>
          <strong>{boostActive ? 'Boost Active ✓' : 'Get Boosts'}</strong>
        </button>
        <button
          type="button"
          className="settings-quick-tile"
          onClick={toggleIncognito}
        >
          <span className="settings-quick-tile-icon is-dark" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#18181b" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 11h18M6 11l2-5.5L12 7l4-1.5L18 11" />
              <circle cx="8.5" cy="15.5" r="2.2" />
              <circle cx="15.5" cy="15.5" r="2.2" />
              <path d="M10.7 15.5h2.6" />
            </svg>
          </span>
          <strong>{isIncognitoActive ? 'Incognito Active' : 'Go Incognito'}</strong>
        </button>
        <button type="button" className="settings-quick-tile" onClick={openPassportMode}>
          <span className="settings-quick-tile-icon is-red" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z" />
            </svg>
          </span>
          <strong>{hasPaidAccess && activePassportCity ? activePassportCity : 'Passport Mode'}</strong>
        </button>
      </div>

      {/* Account Settings */}
      <p className="settings-group-label">Account Settings</p>
      <div className="settings-menu-card">
        <button
          type="button"
          className="settings-menu-row is-compact"
          onClick={() => {
            setPhoneDraft(settings.phoneNumber);
            setModalTopic('phone');
          }}
        >
          <span className="settings-row-label">Phone Number</span>
          <span className="settings-row-end">
            <span className="settings-row-val tabular-nums">{settings.phoneNumber || 'Select'}</span>
            <span className="settings-chevron">›</span>
          </span>
        </button>
        <div className="settings-menu-row is-compact">
          <span className="settings-row-label">Email</span>
          <span className="settings-row-end">
            <span className="settings-row-val">{userEmail || 'Link email'}</span>
            <span className="settings-chevron">{isGuest ? '›' : '›'}</span>
          </span>
        </div>
        <button
          type="button"
          className="settings-menu-row is-compact"
          onClick={() => setModalTopic('connected')}
        >
          <span className="settings-row-label">Connected Accounts</span>
          <span className="settings-row-end">
            {(prefs.connectDuolingo || prefs.connectSpotify) && (
              <span className="settings-row-val">
                {[prefs.connectDuolingo ? 'Duolingo' : '', prefs.connectSpotify ? 'Spotify' : ''].filter(Boolean).join(', ')}
              </span>
            )}
            <span className="settings-chevron">›</span>
          </span>
        </button>
      </div>
      <p className="settings-helper-caption">Verify a Phone Number to help secure your account.</p>

      {/* Discovery Settings */}
      <p className="settings-group-label">Discovery Settings</p>
      <div className="settings-stack">
        <button
          type="button"
          className="settings-card-box settings-location-box"
          onClick={() => setShowLocationSheet(true)}
        >
          <span className="settings-card-sublabel">Location</span>
          <span className="settings-location-val-row">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11Z" />
              <circle cx="12" cy="10" r="2.2" />
            </svg>
            <span>{activePassportCity || city.trim() || 'My Current Location'}</span>
          </span>
          <span className="settings-location-add">Add a new location ›</span>
        </button>
      </div>
      <p className="settings-helper-caption">Change locations to find matches anywhere.</p>

      <div className="settings-stack" style={{ marginTop: 10 }}>
        <div className="settings-card-box">
          <div className="settings-slider-head">
            <span className="settings-row-label">Maximum Distance</span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <span className="settings-row-val tabular-nums">
                {distanceUnlimited ? 'No limit' : `${prefs.maxDistance}${distanceSuffix}`}
              </span>
              <button
                type="button"
                className={`pref-chip${distanceUnlimited ? ' selected' : ''}`}
                style={{ minHeight: 28, padding: '3px 10px', fontSize: 12 }}
                onClick={() =>
                  onPrefsChange({
                    ...prefs,
                    maxDistance: distanceUnlimited ? 50 : UNLIMITED_DISTANCE,
                    distanceOnlyInRange: distanceUnlimited ? true : false,
                  })
                }
              >
                {distanceUnlimited ? 'Unlimited ✓' : 'No limit'}
              </button>
            </div>
          </div>
          <input
            type="range"
            min={5}
            max={distanceSliderMax}
            value={distanceUnlimited ? distanceSliderMax : Math.min(distanceSliderMax, Math.max(5, prefs.maxDistance))}
            className="velo-range"
            onChange={e => onPrefsChange({ ...prefs, maxDistance: Number(e.target.value) })}
            aria-label="Maximum distance"
          />
          <div className="settings-toggle-subrow">
            <span>
              {distanceUnlimited
                ? 'Worldwide — no upper distance limit applied'
                : 'Show people further away if I run out of profiles to see'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={distanceUnlimited || !prefs.distanceOnlyInRange}
              disabled={distanceUnlimited}
              className={`velo-switch${distanceUnlimited || !prefs.distanceOnlyInRange ? ' on' : ''}`}
              onClick={() => onPrefsChange({ ...prefs, distanceOnlyInRange: !prefs.distanceOnlyInRange })}
            />
          </div>
        </div>

        <button
          type="button"
          className="settings-card-box settings-showme-box"
          onClick={() => setShowMeSheet(true)}
        >
          <div className="settings-showme-copy">
            <span className="settings-card-sublabel">Show Me</span>
            <span className="settings-row-label">{prefs.lookingForAudience || interestedInLabel}</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>

        <div className="settings-card-box">
          <div className="settings-slider-head">
            <span className="settings-row-label">Age Range</span>
            <span className="settings-row-val tabular-nums">
              {prefs.ageMin} - {prefs.ageMax}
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
              max={100}
              value={prefs.ageMax}
              className="velo-range"
              onChange={e => onPrefsChange({ ...prefs, ageMax: Number(e.target.value) })}
              aria-label="Maximum age"
            />
          </div>
          <div className="settings-toggle-subrow">
            <span>Show people slightly out of my preferred range if I run out of profiles to see</span>
            <button
              type="button"
              role="switch"
              aria-checked={!prefs.ageOnlyInRange}
              className={`velo-switch${!prefs.ageOnlyInRange ? ' on' : ''}`}
              onClick={() => onPrefsChange({ ...prefs, ageOnlyInRange: !prefs.ageOnlyInRange })}
            />
          </div>
        </div>

        {/* Gold Promo Card matching Reference Screenshot 2 */}
        <div className="settings-gold-card">
          <div className="pref-gold-brand-row">
            <VeloMark size={18} variant="gold" boxed={false} />
            <span className="settings-gold-wordmark">VELO</span>
            <span className="settings-tier-badge is-gold">GOLD</span>
          </div>
          <strong className="settings-gold-title">Get better matches with premium preferences</strong>
          <p className="settings-gold-copy">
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
              onClick={() => {
                setTierPromptReason(undefined);
                setActiveTierModal('gold');
              }}
            >
              Unlock
            </button>
          </div>
        </div>

        {/* Discovery Details Card (Min photos, Bio toggle, 13 Pickers with icons) */}
        <div className="settings-menu-card">
          <div className="settings-menu-row is-slider-row">
            <div className="settings-slider-head">
              <span className="settings-row-label">Minimum Number of Photos</span>
              <span className="settings-row-val tabular-nums">{prefs.minPhotos}</span>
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

          <div className="settings-menu-row is-compact">
            <span className="settings-row-label">Has a bio</span>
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
                : 'Select'
              : (val as string) || 'Select';
            const showIcon = picker.label !== 'Interests';
            return (
              <button
                key={picker.label}
                type="button"
                className="settings-menu-row is-compact"
                onClick={() => setActiveDetailPicker(picker)}
              >
                <span className="settings-row-left">
                  {showIcon && (
                    <span className="settings-row-icon">
                      <DiscoveryRowIcon label={picker.label} />
                    </span>
                  )}
                  <span className="settings-row-label">{picker.label}</span>
                </span>
                <span className="settings-row-end">
                  <span className="settings-row-val">{display}</span>
                  <span className="settings-chevron">›</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Control My Visibility */}
      <p className="settings-group-label">Control My Visibility</p>
      <div className="settings-menu-card">
        <button
          type="button"
          className="settings-menu-row"
          onClick={() => onSettingsChange({ ...settings, visibility: 'standard' })}
        >
          <div className="settings-row-stack">
            <span className="settings-row-label">Standard</span>
            <span className="settings-row-sub">You will be discoverable in the card stack</span>
          </div>
          <span className="settings-check-mark" style={{ color: !isIncognitoActive ? '#dc1e0e' : 'transparent' }}>
            ✓
          </span>
        </button>
        <button
          type="button"
          className="settings-menu-row"
          onClick={toggleIncognito}
        >
          <div className="settings-row-stack">
            <span className="settings-row-title-inline">
              <span className="settings-row-label">Incognito</span>
              <span className="settings-tier-badge is-plus">PLUS</span>
            </span>
            <span className="settings-row-sub">You will be discoverable only by people you Like</span>
          </div>
          {isIncognitoActive && (
            <span className="settings-check-mark" style={{ color: '#dc1e0e' }}>✓</span>
          )}
        </button>
      </div>

      <p className="settings-group-label">Enable Discovery</p>
      <div className="settings-menu-card">
        <div className="settings-menu-row is-compact">
          <span className="settings-row-label">Enable Discovery</span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.enableDiscovery}
            className={`velo-switch${settings.enableDiscovery ? ' on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, enableDiscovery: !settings.enableDiscovery })}
          />
        </div>
      </div>
      <p className="settings-helper-caption">
        When turned off, your profile will be hidden from the card stack and Discovery will be disabled. People you have already Liked may still see and match with you.
      </p>

      <p className="settings-group-label">Control Who Messages You &amp; Focus</p>
      <div className="settings-menu-card">
        <div className="settings-menu-row">
          <div className="settings-row-stack">
            <span className="settings-row-title-inline">
              <span className="settings-row-label">Verified-Only Inbox &amp; Discovery</span>
              <span className="v4-free-safety-tag">FREE SAFETY</span>
            </span>
            <span className="settings-row-sub">
              Free for everyone: only be seen by and receive likes or messages from 3D-verified members.
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.photoVerifiedChat}
            className={`velo-switch${settings.photoVerifiedChat ? ' on' : ''}`}
            onClick={() => {
              const nextVal = !settings.photoVerifiedChat;
              if (onVerifiedOnlyToggle) {
                onVerifiedOnlyToggle(nextVal);
                return;
              }
              onSettingsChange({ ...settings, photoVerifiedChat: nextVal });
              onPrefsChange({ ...prefs, verifiedOnly: nextVal });
            }}
          />
        </div>
        <div className="settings-menu-row">
          <div className="settings-row-stack">
            <span className="settings-row-label">Active 5 Focus Limit</span>
            <span className="settings-row-sub">
              Pause new outgoing likes once you have 5 active conversations so every match gets real attention.
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.activeCapEnabled}
            className={`velo-switch${settings.activeCapEnabled ? ' on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, activeCapEnabled: !settings.activeCapEnabled })}
          />
        </div>
        <div className="settings-menu-row">
          <div className="settings-row-stack">
            <span className="settings-row-label">Anti-Ghosting Quiet Folder</span>
            <span className="settings-row-sub">
              Auto-tuck silent threads into Quiet after{' '}
              {settings.autoArchiveHours === 48
                ? '48 hours'
                : settings.autoArchiveHours === 72
                  ? '72 hours'
                  : '7 days'}{' '}
              of inactivity.
            </span>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            {settings.autoArchiveSilentChats && (
              <select
                aria-label="Quiet archive delay"
                className="settings-inline-select"
                value={String(settings.autoArchiveHours)}
                onChange={e => {
                  const val = Number(e.target.value);
                  onSettingsChange({
                    ...settings,
                    autoArchiveHours: val === 168 ? 168 : val === 48 ? 48 : 72,
                  });
                }}
              >
                <option value="48">48h</option>
                <option value="72">72h</option>
                <option value="168">7d</option>
              </select>
            )}
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoArchiveSilentChats}
              className={`velo-switch${settings.autoArchiveSilentChats ? ' on' : ''}`}
              onClick={() =>
                onSettingsChange({ ...settings, autoArchiveSilentChats: !settings.autoArchiveSilentChats })
              }
            />
          </div>
        </div>
        <div className="settings-menu-row">
          <div className="settings-row-stack">
            <span className="settings-row-label">Quiet Hours (10 PM – 7 AM)</span>
            <span className="settings-row-sub">
              Pause low-urgency like alerts overnight while keeping matches, replies, and calls live.
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.quietHoursEnabled}
            className={`velo-switch${settings.quietHoursEnabled ? ' on' : ''}`}
            onClick={() =>
              onSettingsChange({ ...settings, quietHoursEnabled: !settings.quietHoursEnabled })
            }
          />
        </div>
        <div className="settings-menu-row">
          <div className="settings-row-stack">
            <span className="settings-row-label">Speed Date Live Drop Alerts</span>
            <span className="settings-row-sub">
              Remind me before Thu &amp; Sun 8:00 PM EAT featured audio speed-dating windows.
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.speedDateReminder}
            className={`velo-switch${settings.speedDateReminder ? ' on' : ''}`}
            onClick={() =>
              onSettingsChange({ ...settings, speedDateReminder: !settings.speedDateReminder })
            }
          />
        </div>
      </div>

      <p className="settings-group-label">Trusted Contact Safety Check-In</p>
      <div className="settings-menu-card">
        <div className="settings-menu-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
          <div className="settings-row-stack">
            <span className="settings-row-label">Emergency / Trusted Friend</span>
            <span className="settings-row-sub">
              Confirming any Date Invite automatically generates a private check-in link ready for 1-tap WhatsApp or SMS sharing.
            </span>
          </div>
          <div className="v4-trusted-grid">
            <input
              type="text"
              className="velo-field-input"
              maxLength={60}
              placeholder="Trusted contact name (e.g. Faith)"
              aria-label="Trusted contact name"
              value={settings.trustedContactName}
              onChange={e => onSettingsChange({ ...settings, trustedContactName: e.target.value })}
            />
            <input
              type="tel"
              className="velo-field-input"
              maxLength={32}
              placeholder="WhatsApp / SMS number (e.g. +2547...)"
              aria-label="Trusted contact phone number"
              value={settings.trustedContactPhone}
              onChange={e => onSettingsChange({ ...settings, trustedContactPhone: e.target.value })}
            />
          </div>
        </div>
      </div>

      <div className="settings-menu-card" style={{ marginTop: 14 }}>
        <button
          type="button"
          className="settings-menu-row is-compact"
          onClick={() => setModalTopic('blockContacts')}
        >
          <span className="settings-row-label">Block Contacts</span>
          <span className="settings-row-end">
            {settings.blockedContacts.length > 0 && (
              <span className="settings-row-val tabular-nums">{settings.blockedContacts.length}</span>
            )}
            <span className="settings-chevron">›</span>
          </span>
        </button>
      </div>

      <p className="settings-group-label">Appearance</p>
      <div className="settings-menu-card">
        <div className="settings-menu-row is-compact">
          <span className="settings-row-label">Use System Setting</span>
          <select
            className="settings-inline-select"
            value={settings.appearance}
            onChange={e =>
              onSettingsChange({ ...settings, appearance: e.target.value as VeloSettingsState['appearance'] })
            }
            aria-label="Appearance"
          >
            <option value="system">System default ›</option>
            <option value="light">Light mode ›</option>
            <option value="dark">Dark mode ›</option>
          </select>
        </div>
      </div>

      <p className="settings-group-label">Configure haptics</p>
      <div className="settings-menu-card">
        <div className="settings-menu-row is-compact">
          <span className="settings-row-label">Swipe haptics</span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.swipeHaptics}
            className={`velo-switch${settings.swipeHaptics ? ' on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, swipeHaptics: !settings.swipeHaptics })}
          />
        </div>
      </div>
      <p className="settings-helper-caption">
        Feel a subtle vibration when your swipe is far enough to like, pass, or super like.
      </p>

      <p className="settings-group-label">Data Usage</p>
      <div className="settings-menu-card">
        <div className="settings-menu-row is-compact">
          <span className="settings-row-label">Autoplay Videos</span>
          <select
            className="settings-inline-select"
            value={settings.autoplayVideos}
            onChange={e =>
              onSettingsChange({ ...settings, autoplayVideos: e.target.value as VeloSettingsState['autoplayVideos'] })
            }
            aria-label="Autoplay Videos"
          >
            <option value="wifi_mobile">On Wi-Fi &amp; Mobile ›</option>
            <option value="wifi">On Wi-Fi only ›</option>
            <option value="never">Never ›</option>
          </select>
        </div>
      </div>

      {/* Web Profile, Status & Modes */}
      <p className="settings-group-label">Web Profile &amp; Modes</p>
      <div className="settings-menu-card">
        <button
          type="button"
          className="settings-menu-row is-compact"
          onClick={() => {
            setUsernameDraft(settings.username);
            setModalTopic('username');
          }}
        >
          <span className="settings-row-label">Username</span>
          <span className="settings-row-end">
            <span className="settings-row-val">{settings.username ? `@${settings.username}` : 'Claim Yours'}</span>
            <span className="settings-chevron">›</span>
          </span>
        </button>
        <div className="settings-menu-row is-compact">
          <span className="settings-row-label">Active Status</span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.activeStatus}
            className={`velo-switch${settings.activeStatus ? ' on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, activeStatus: !settings.activeStatus })}
          />
        </div>
        <div className="settings-menu-row is-compact">
          <span className="settings-row-label">Recently Active Status</span>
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
            <span className="settings-row-label">Modes</span>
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
      <p className="settings-group-label">Notifications &amp; Distance</p>
      <div className="settings-menu-card">
        {pushToggle && (
          <div className="settings-menu-row" style={{ flexWrap: 'wrap' }}>
            <div className="settings-row-stack">
              <span className="settings-row-label">Browser Push Notifications</span>
              <span className="settings-row-sub">Real-time Web Push alerts for matches and messages</span>
            </div>
            {pushToggle}
          </div>
        )}
        <div className="settings-menu-row is-compact">
          <span className="settings-row-label">Email Notifications</span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.emailAlerts}
            className={`velo-switch${settings.emailAlerts ? ' on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, emailAlerts: !settings.emailAlerts })}
          />
        </div>
        <div className="settings-menu-row is-compact">
          <span className="settings-row-label">SMS</span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.smsAlerts}
            className={`velo-switch${settings.smsAlerts ? ' on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, smsAlerts: !settings.smsAlerts })}
          />
        </div>
        <div className="settings-menu-row is-slider-row">
          <div className="settings-slider-head">
            <span className="settings-row-label">Show Distances in</span>
            <span className="settings-row-val">{settings.distanceUnit === 'km' ? 'Kilometers' : 'Miles'}</span>
          </div>
          <div className="velo-unit-switch">
            <button
              type="button"
              className={settings.distanceUnit === 'km' ? 'active' : ''}
              onClick={() => {
                if (settings.distanceUnit === 'km') return;
                if (distanceUnlimited) {
                  if (onDistanceUnitChange) {
                    onDistanceUnitChange('km');
                  } else {
                    onSettingsChange({ ...settings, distanceUnit: 'km' });
                  }
                  setFeedbackNotice('Distance unit set to kilometers (max distance: No limit).');
                  return;
                }
                const converted = Math.max(5, Math.round(prefs.maxDistance * 1.60934));
                if (onDistanceUnitChange) {
                  onDistanceUnitChange('km', converted);
                } else {
                  onSettingsChange({ ...settings, distanceUnit: 'km' });
                  onPrefsChange({ ...prefs, maxDistance: converted });
                }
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
                if (distanceUnlimited) {
                  if (onDistanceUnitChange) {
                    onDistanceUnitChange('mi');
                  } else {
                    onSettingsChange({ ...settings, distanceUnit: 'mi' });
                  }
                  setFeedbackNotice('Distance unit set to miles (max distance: No limit).');
                  return;
                }
                const converted = Math.max(5, Math.round(prefs.maxDistance / 1.60934));
                if (onDistanceUnitChange) {
                  onDistanceUnitChange('mi', converted);
                } else {
                  onSettingsChange({ ...settings, distanceUnit: 'mi' });
                  onPrefsChange({ ...prefs, maxDistance: converted });
                }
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
          className="settings-menu-row is-compact"
          onClick={() => setModalTopic('payment')}
        >
          <span className="settings-row-label">Manage Payment Account</span>
          <span className="settings-row-end">
            <span className="settings-row-val">
              {verifiedTier !== 'free' ? `VELO ${verifiedTier.toUpperCase()}` : 'Free'}
            </span>
            <span className="settings-chevron">›</span>
          </span>
        </button>
        <button
          type="button"
          className="settings-menu-row is-compact"
          onClick={async () => {
            setTierSyncing(true);
            const { data, error } = await createClient().rpc('get_my_membership_tier');
            setTierSyncing(false);
            if (error) {
              setFeedbackNotice('Could not verify purchases right now. Please try again.');
              return;
            }
            const tier = data === 'plus' || data === 'gold' || data === 'platinum' ? data : 'free';
            setVerifiedTier(tier);
            setFeedbackNotice(tier === 'free' ? 'No verified paid purchase found on this account.' : `Restored verified VELO ${tier.toUpperCase()} access.`);
          }}
        >
          <span className="settings-row-label">{tierSyncing ? 'Checking purchases…' : 'Restore Purchase'}</span>
          <span className="settings-chevron">›</span>
        </button>
      </div>

      {/* Contact Us */}
      <p className="settings-group-label">Contact Us</p>
      <div className="settings-menu-card">
        <button
          type="button"
          className="settings-menu-row is-compact"
          onClick={() => {
            setHelpQuery('');
            setModalTopic('help');
          }}
        >
          <span className="settings-row-label">Help &amp; Support</span>
          <span className="settings-chevron">›</span>
        </button>
        <button
          type="button"
          className="settings-menu-row is-compact"
          onClick={() => {
            setSupportError('');
            setModalTopic('support');
          }}
        >
          <span className="settings-row-label">Report a problem</span>
          <span className="settings-chevron">›</span>
        </button>
      </div>

      {/* Community */}
      <p className="settings-group-label">Community</p>
      <div className="settings-menu-card">
        <button
          type="button"
          className="settings-menu-row is-compact"
          onClick={() => setModalTopic('guidelines')}
        >
          <span className="settings-row-label">Community Guidelines</span>
          <span className="settings-chevron">›</span>
        </button>
        <button
          type="button"
          className="settings-menu-row is-compact"
          onClick={() => setModalTopic('safetyTips')}
        >
          <span className="settings-row-label">Safety Tips</span>
          <span className="settings-chevron">›</span>
        </button>
        <button
          type="button"
          className="settings-menu-row is-compact"
          onClick={() => setModalTopic('safetyCenter')}
        >
          <span className="settings-row-label">Safety Center</span>
          <span className="settings-chevron">›</span>
        </button>
      </div>

      <div className="settings-menu-card" style={{ marginTop: 12 }}>
        <button
          type="button"
          className="settings-menu-row is-compact"
          onClick={() => void shareVeloInvite()}
        >
          <span className="settings-row-label">Share VELO</span>
          <span className="settings-chevron">›</span>
        </button>
      </div>

      <p className="settings-group-label">Privacy &amp; Legal</p>
      <div className="settings-menu-card">
        <Link href="/privacy" className="settings-menu-row is-compact">
          <span className="settings-row-label">Privacy Policy</span>
          <span className="settings-chevron">›</span>
        </Link>
        <Link href="/terms" className="settings-menu-row is-compact">
          <span className="settings-row-label">Terms &amp; Conditions</span>
          <span className="settings-chevron">›</span>
        </Link>
        {isAdmin && (
          <Link href="/admin/reports" className="settings-menu-row is-compact">
            <span className="settings-row-label">Moderation Reports</span>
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
            className="settings-logout-card is-danger"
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
        <svg width="24" height="24" viewBox="0 0 24 24" fill="var(--brand)" aria-hidden="true">
          <path d="M12.3 2.2c.8 3.6-1.5 5.4-3.4 7.1A5.9 5.9 0 0 0 6.5 14a5.5 5.5 0 1 0 11 0c0-3.3-2-5.9-4.1-8.3-.4-.5-.8-1.9-1.1-3.5z" />
        </svg>
        <span className="tabular-nums">Version 1.0.0 · VELO Mutual Dating</span>
      </div>

      {/* Interactive Video 2/3 Sheets */}
      {activeTierModal && (
        <TierPerksSheet
          initialTier={activeTierModal}
          promptReason={tierPromptReason}
          onClose={() => {
            setActiveTierModal(null);
            setTierPromptReason(undefined);
          }}
        />
      )}

      {showSuperLikesSheet && (
        <SuperLikesSheet
          onOpenGold={() => setActiveTierModal('gold')}
          onClose={() => setShowSuperLikesSheet(false)}
        />
      )}

      {showBoostSheet && (
        <BoostSheet
          boostActive={boostActive}
          onOpenGold={() => setActiveTierModal('gold')}
          onClose={() => setShowBoostSheet(false)}
        />
      )}

      {showLocationSheet && (
        <LocationPassportSheet
          currentCity={city}
          selectedCityFilter={activePassportCity}
          passportUnlocked={hasPaidAccess}
          onSelectCity={nextCity => {
            if (nextCity && !requirePaidFeature('Passport Mode')) {
              setShowLocationSheet(false);
              return;
            }
            onPrefsChange({ ...prefs, cityFilter: nextCity });
            setFeedbackNotice(nextCity ? `Discovery location set to ${nextCity}.` : 'Using your current location.');
          }}
          onRequireUpgrade={() => {
            setShowLocationSheet(false);
            requirePaidFeature('Passport Mode');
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
                    if (onShowMeChange) {
                      onShowMeChange(audience);
                    } else {
                      onPrefsChange({ ...prefs, lookingForAudience: audience });
                    }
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
          className="report-backdrop is-sheet"
          role="presentation"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setModalTopic(null);
          }}
        >
          <section className="report-dialog is-sheet" role="dialog" aria-modal="true">
            <span className="settings-modal-handle" aria-hidden="true" />

            {modalTopic === 'username' && (
              <>
                <div className="settings-modal-head">
                  <h2>Claim Username</h2>
                  <button type="button" className="report-close" onClick={() => setModalTopic(null)} aria-label="Close">
                    ×
                  </button>
                </div>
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
                  <button type="submit" className="btn-dark-pill settings-modal-cta">
                    Save Username
                  </button>
                </form>
              </>
            )}

            {modalTopic === 'phone' && (
              <>
                <div className="settings-modal-head">
                  <h2>Phone Number</h2>
                  <button type="button" className="report-close" onClick={() => setModalTopic(null)} aria-label="Close">
                    ×
                  </button>
                </div>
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
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={phoneDraft}
                    onChange={e => setPhoneDraft(e.target.value)}
                    placeholder="+254 712 000 000"
                    maxLength={24}
                  />
                  <button type="submit" className="btn-dark-pill settings-modal-cta">
                    Save
                  </button>
                </form>
              </>
            )}

            {modalTopic === 'connected' && (
              <>
                <div className="settings-modal-head">
                  <h2>Connected Accounts</h2>
                  <button type="button" className="report-close" onClick={() => setModalTopic(null)} aria-label="Close">
                    ×
                  </button>
                </div>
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
                    <span style={{ fontWeight: 700, fontSize: 13, color: prefs.connectDuolingo ? '#16a34a' : '#dc1e0e' }}>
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
                    <span style={{ fontWeight: 700, fontSize: 13, color: prefs.connectSpotify ? '#16a34a' : '#dc1e0e' }}>
                      {prefs.connectSpotify ? 'Connected ✓' : 'Connect'}
                    </span>
                  </button>
                </div>
                <button type="button" className="btn-dark-pill settings-modal-cta" onClick={() => setModalTopic(null)}>
                  Done
                </button>
              </>
            )}

            {modalTopic === 'blockContacts' && (
              <>
                <div className="settings-modal-head">
                  <h2>Block Contacts</h2>
                  <button type="button" className="report-close" onClick={() => setModalTopic(null)} aria-label="Close">
                    ×
                  </button>
                </div>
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
                    <button type="submit" className="btn-dark-pill" style={{ width: 'auto', minWidth: 84 }}>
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
                <div className="settings-modal-head">
                  <h2>Report a problem</h2>
                  <button type="button" className="report-close" onClick={() => setModalTopic(null)} aria-label="Close">
                    ×
                  </button>
                </div>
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
                    <button type="submit" className="btn-dark-pill" style={{ width: 'auto' }} disabled={supportBusy}>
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
                  a: 'Included with VELO Plus, Gold, and Platinum. Open Discovery Location or Passport Mode in Settings to swipe and match in Nairobi, Mombasa, Kisumu, London, Cape Town, or any custom city.',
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
                  <div className="settings-modal-head">
                    <h2>Help &amp; Support</h2>
                    <button type="button" className="report-close" onClick={() => setModalTopic(null)} aria-label="Close">
                      ×
                    </button>
                  </div>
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
                <div className="settings-modal-head">
                  <h2>VELO Community Guidelines</h2>
                  <button type="button" className="report-close" onClick={() => setModalTopic(null)} aria-label="Close">
                    ×
                  </button>
                </div>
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
                <div className="settings-modal-head">
                  <h2>Dating Safety Tips</h2>
                  <button type="button" className="report-close" onClick={() => setModalTopic(null)} aria-label="Close">
                    ×
                  </button>
                </div>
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
                <div className="settings-modal-head">
                  <h2>VELO Safety Center</h2>
                  <button type="button" className="report-close" onClick={() => setModalTopic(null)} aria-label="Close">
                    ×
                  </button>
                </div>
                <p className="report-lead">Manage active protection settings right from here.</p>
                <div className="settings-menu-card" style={{ marginBottom: 14 }}>
                  <div className="settings-menu-row">
                    <div>
                      <strong>Verified-Only Inbox (Free)</strong>
                      <span>Only be seen by and receive messages from 3D-verified profiles</span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.photoVerifiedChat}
                      className={`velo-switch${settings.photoVerifiedChat ? ' on' : ''}`}
                      onClick={() => {
                        const nextVal = !settings.photoVerifiedChat;
                        if (onVerifiedOnlyToggle) {
                          onVerifiedOnlyToggle(nextVal);
                          return;
                        }
                        onSettingsChange({ ...settings, photoVerifiedChat: nextVal });
                        onPrefsChange({ ...prefs, verifiedOnly: nextVal });
                      }}
                    />
                  </div>
                  <div className="settings-menu-row">
                    <div>
                      <strong>Incognito Visibility</strong>
                      <span>
                        {hasPaidAccess
                          ? 'Only people you already liked can see your profile'
                          : 'Included with VELO Plus, Gold, and Platinum'}
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isIncognitoActive}
                      className={`velo-switch${isIncognitoActive ? ' on' : ''}`}
                      onClick={toggleIncognito}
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
                <div className="settings-modal-head">
                  <h2>Membership &amp; Billing</h2>
                  <button type="button" className="report-close" onClick={() => setModalTopic(null)} aria-label="Close">
                    ×
                  </button>
                </div>
                <p className="report-lead">
                  Current plan:{' '}
                  <strong>
                    {verifiedTier === 'free'
                      ? 'VELO Free'
                      : `VELO ${verifiedTier.toUpperCase()}`}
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
              </>
            )}

            {modalTopic === 'delete' && (
              <>
                <div className="settings-modal-head">
                  <h2>Delete Account</h2>
                  <button type="button" className="report-close" onClick={() => setModalTopic(null)} aria-label="Close">
                    ×
                  </button>
                </div>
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
          </section>
        </div>
      )}
    </div>
  );
}
