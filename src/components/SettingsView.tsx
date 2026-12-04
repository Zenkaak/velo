'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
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
  onLogout: () => void;
};

const PERK_TILES = [
  { icon: '⭐', title: 'Priority Likes', sub: 'Included free' },
  { icon: '💛', title: 'See Who Likes You', sub: 'Unlimited access' },
  { icon: '♾️', title: 'Unlimited Likes', sub: 'No daily cap' },
  { icon: '↩️', title: 'Free Rewinds', sub: 'Undo any pass' },
  { icon: '💙', title: 'First Impressions', sub: 'Send openers' },
  { icon: '⚡', title: 'Profile Boosts', sub: 'Stand out locally' },
  { icon: '🕶️', title: 'Incognito Mode', sub: 'Private browsing' },
  { icon: '✈️', title: 'City Hopping', sub: 'Explore anywhere' },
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
  onEditProfile,
  onOpenMode,
  onPrefsChange,
  onSettingsChange,
  onLogout,
}: Props) {
  const [modalTopic, setModalTopic] = useState<'username' | 'blockContacts' | 'phone' | 'support' | 'info' | null>(null);
  const [infoTitle, setInfoTitle] = useState('');
  const [infoCopy, setInfoCopy] = useState('');
  const [usernameDraft, setUsernameDraft] = useState(settings.username);
  const [contactDraft, setContactDraft] = useState('');
  const [phoneDraft, setPhoneDraft] = useState(settings.phoneNumber);
  const [supportDraft, setSupportDraft] = useState('');
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportError, setSupportError] = useState('');
  const [feedbackNotice, setFeedbackNotice] = useState('');

  function openInfo(title: string, copy: string) {
    setInfoTitle(title);
    setInfoCopy(copy);
    setModalTopic('info');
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

      {/* Video 2 0:44 Top VELO Perks Tiles */}
      <div className="velo-free-banner" style={{ marginBottom: 12 }}>
        <div>
          <span className="velo-free-banner-tag">VELO FREE · EVERYTHING INCLUDED</span>
          <p>Zero subscription paywalls—every discovery control and perk is unlocked.</p>
        </div>
        <span className="velo-free-badge">Active ✓</span>
      </div>

      <div className="settings-perks-grid" aria-label="Included VELO features">
        {PERK_TILES.map(tile => (
          <div key={tile.title} className="settings-perk-tile">
            <span style={{ fontSize: 18 }} aria-hidden="true">
              {tile.icon}
            </span>
            <strong>{tile.title}</strong>
            <span>{tile.sub}</span>
          </div>
        ))}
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
            <span className="tabular-nums">{settings.phoneNumber}</span>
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
        <div className="settings-menu-row" aria-disabled="true">
          <div>
            <strong>Connected Accounts</strong>
            <span>External account linking is not available yet</span>
          </div>
          <span className="settings-chevron" aria-hidden="true">—</span>
        </div>
      </div>

      {/* Discovery Settings (Video 2 0:46-0:49) */}
      <p className="settings-group-label">Discovery Settings</p>
      <div className="settings-menu-card">
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={onEditProfile}
        >
          <div>
            <strong>Location</strong>
            <span>{city.trim() || 'My Current Location'}</span>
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
          onClick={onEditProfile}
        >
          <div>
            <strong>Show Me</strong>
            <span>{interestedInLabel || prefs.lookingForAudience}</span>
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

        <div className="settings-menu-row">
          <div>
            <strong>Add languages</strong>
            <span>{prefs.selectedLanguages.length ? prefs.selectedLanguages.join(', ') : 'Any language'}</span>
          </div>
          <button
            type="button"
            className="pref-chip"
            onClick={() =>
              onPrefsChange({
                ...prefs,
                selectedLanguages: prefs.selectedLanguages.includes('English') ? [] : ['English', 'Swahili'],
              })
            }
          >
            {prefs.selectedLanguages.length ? 'Clear' : 'Select'}
          </button>
        </div>

        <div className="settings-menu-row">
          <div>
            <strong>Zodiac</strong>
            <span>{prefs.zodiac || 'Any'}</span>
          </div>
          <select
            className="prefs-inline-pill"
            value={prefs.zodiac}
            onChange={e => onPrefsChange({ ...prefs, zodiac: e.target.value })}
            aria-label="Filter zodiac"
          >
            <option value="">Any</option>
            <option value="Scorpio">Scorpio</option>
            <option value="Leo">Leo</option>
            <option value="Libra">Libra</option>
            <option value="Aries">Aries</option>
          </select>
        </div>

        <div className="settings-menu-row">
          <div>
            <strong>Education</strong>
            <span>{prefs.education || 'Any'}</span>
          </div>
          <select
            className="prefs-inline-pill"
            value={prefs.education}
            onChange={e => onPrefsChange({ ...prefs, education: e.target.value })}
            aria-label="Filter education"
          >
            <option value="">Any</option>
            <option value="Bachelors">Bachelors</option>
            <option value="In College">In College</option>
            <option value="Masters">Masters</option>
          </select>
        </div>

        <div className="settings-menu-row">
          <div>
            <strong>Family Plans</strong>
            <span>{prefs.familyPlans || 'Any'}</span>
          </div>
          <select
            className="prefs-inline-pill"
            value={prefs.familyPlans}
            onChange={e => onPrefsChange({ ...prefs, familyPlans: e.target.value })}
            aria-label="Filter family plans"
          >
            <option value="">Any</option>
            <option value="Want children">Want children</option>
            <option value="Open to kids">Open to kids</option>
            <option value="Not for me">Not for me</option>
          </select>
        </div>
      </div>

      {/* Control My Visibility & Discovery (Video 2 0:49-0:51) */}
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
            <span>Show Recently Active indicator on your card</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.activeStatus}
            className={`velo-switch${settings.activeStatus ? ' on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, activeStatus: !settings.activeStatus })}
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

      {/* App Settings (Video 2 0:51-0:52) */}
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
              onClick={() => onSettingsChange({ ...settings, distanceUnit: 'km' })}
            >
              Km.
            </button>
            <button
              type="button"
              className={settings.distanceUnit === 'mi' ? 'active' : ''}
              onClick={() => onSettingsChange({ ...settings, distanceUnit: 'mi' })}
            >
              Mi.
            </button>
          </div>
        </div>
      </div>

      {/* Contact Us, Community, Privacy, Legal (Video 2 0:52-0:53) */}
      <p className="settings-group-label">Contact Us &amp; Community</p>
      <div className="settings-menu-card">
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() =>
            openInfo('Help & Support', 'Need help with your VELO account or a match? Use Report a problem below to reach our support desk.')
          }
        >
          <div>
            <strong>Help &amp; Support</strong>
            <span>Guides for matching, messaging &amp; account safety</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() => setModalTopic('support')}
        >
          <div>
            <strong>Report a problem</strong>
            <span>Send a bug report or feedback directly</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() =>
            openInfo(
              'Community Guidelines',
              'VELO is an 18+ respectful community. Treat every match with kindness, honesty, and consent. Harassment or spam leads to immediate removal.'
            )
          }
        >
          <div>
            <strong>Community Guidelines</strong>
            <span>Safety, respect &amp; authenticity</span>
          </div>
          <span className="settings-chevron">›</span>
        </button>
        <button
          type="button"
          className="settings-menu-row"
          style={{ width: '100%', textAlign: 'left', border: 0, background: 'transparent', cursor: 'pointer' }}
          onClick={() =>
            openInfo(
              'Safety Center & Tips',
              'Always meet in public places for first dates, tell a friend your plans, and keep conversations inside VELO until you are comfortable.'
            )
          }
        >
          <div>
            <strong>Safety Tips &amp; Safety Center</strong>
            <span>Best practices for real-life meetups</span>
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
          onClick={() => openInfo('Privacy Policy & Cookie Preferences', 'Your profile visibility, active status, and notification preferences stay completely under your control.')}
        >
          <div>
            <strong>Privacy Policy &amp; Preferences</strong>
            <span>Cookie Policy · Licenses · Terms of Service</span>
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
        <button type="button" className="settings-logout-card" onClick={onLogout}>
          Logout
        </button>
      )}

      <div className="settings-version-foot">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="var(--brand)" aria-hidden="true">
          <path d="M12.3 2.2c.8 3.6-1.5 5.4-3.4 7.1A5.9 5.9 0 0 0 6.5 14a5.5 5.5 0 1 0 11 0c0-3.3-2-5.9-4.1-8.3-.4-.5-.8-1.9-1.1-3.5z" />
        </svg>
        <span className="tabular-nums">Version 1.0.0 · VELO Mutual Dating</span>
      </div>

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
                <span className="eyebrow-line">Support</span>
                <h2>Report a problem</h2>
                <p className="report-lead">Tell us what happened and our team will look into it.</p>
                {supportError && <p className="banner-error" role="alert">{supportError}</p>}
                <form
                  onSubmit={async e => {
                    e.preventDefault();
                    if (supportBusy) return;
                    setSupportBusy(true);
                    setSupportError('');
                    try {
                      const supabase = createClient();
                      const { data: { session }, error: authError } = await supabase.auth.getSession();
                      if (authError || !session?.user) throw new Error('Please sign in again before contacting support.');
                      const { error } = await supabase.from('support_tickets').insert({
                        user_id: session.user.id,
                        message: supportDraft.trim(),
                      });
                      if (error) throw error;
                      setFeedbackNotice('Your support request was submitted successfully.');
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

            {modalTopic === 'info' && (
              <>
                <span className="eyebrow-line">VELO</span>
                <h2>{infoTitle}</h2>
                <p className="report-lead">{infoCopy}</p>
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
