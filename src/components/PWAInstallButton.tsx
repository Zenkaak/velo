'use client';

import { useEffect, useState } from 'react';
import { usePWAInstall } from '@/lib/pwa-install';

type PWAInstallButtonProps = {
  variant?: 'header' | 'hero' | 'closing' | 'dashboard' | 'auth' | 'floating';
  label?: string;
  onlyWhenInstallable?: boolean;
  className?: string;
};

function DownloadAppIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 20h14" />
    </svg>
  );
}

function CloseIcon({ size = 13 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

const FLOATING_DISMISS_KEY = 'velo_landing_install_dismissed';

export default function PWAInstallButton({
  variant = 'hero',
  label = 'Install app',
  onlyWhenInstallable = false,
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isStandalone, isReady, installing, install } = usePWAInstall();
  const [feedback, setFeedback] = useState('');
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (variant !== 'floating' || typeof window === 'undefined') return;
    try {
      if (window.sessionStorage.getItem(FLOATING_DISMISS_KEY) === '1') {
        setDismissed(true);
      }
    } catch {
      // Ignore storage errors
    }
  }, [variant]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(''), 6500);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  if (!isReady || isInstalled || isStandalone) return null;
  if (variant === 'floating' && dismissed) return null;
  if (onlyWhenInstallable && !isInstallable) return null;

  function handleDismissFloating() {
    setDismissed(true);
    setFeedback('');
    try {
      window.sessionStorage.setItem(FLOATING_DISMISS_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }

  async function handleClick() {
    setFeedback('');
    const outcome = await install();
    if (outcome === 'accepted') {
      setFeedback('Installing VELO on your device…');
    } else if (outcome === 'ios') {
      setFeedback('On iPhone & iPad, Apple only allows install via Safari’s bottom Share button.');
    } else if (outcome === 'unavailable') {
      setFeedback('Open VELO directly in Chrome, Edge, or Brave to install with one tap.');
    }
  }

  if (variant === 'dashboard') {
    return (
      <div className={`pwa-dash-card${className ? ` ${className}` : ''}`}>
        <div className="pwa-dash-copy">
          <div className="pwa-dash-head">
            <strong>Install VELO app</strong>
            <span className="pwa-dash-badge">Auto-updates</span>
          </div>
          <p>
            Launch straight into your account in full screen. Every update applies automatically
            without re-downloading.
          </p>
          {feedback && (
            <p className="pwa-feedback" role="status">
              {feedback}
            </p>
          )}
        </div>
        <button
          type="button"
          className="pwa-install-btn is-dashboard"
          onClick={() => void handleClick()}
          disabled={installing}
        >
          <DownloadAppIcon size={16} />
          <span>{installing ? 'Installing…' : label}</span>
        </button>
      </div>
    );
  }

  if (variant === 'floating') {
    return (
      <div className={`pwa-install-wrap is-floating${className ? ` ${className}` : ''}`}>
        {feedback && (
          <span className="pwa-install-tip is-floating" role="status">
            {feedback}
          </span>
        )}
        <div className="pwa-floating-dock" role="region" aria-label="Install VELO app">
          <button
            type="button"
            className="pwa-install-btn is-floating"
            onClick={() => void handleClick()}
            disabled={installing}
          >
            <DownloadAppIcon size={15} />
            <span>{installing ? 'Installing…' : label}</span>
          </button>
          <button
            type="button"
            className="pwa-floating-dismiss"
            onClick={handleDismissFloating}
            aria-label="Dismiss install button"
          >
            <CloseIcon size={13} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <span className={`pwa-install-wrap is-${variant}${className ? ` ${className}` : ''}`}>
      <button
        type="button"
        className={`pwa-install-btn is-${variant}`}
        onClick={() => void handleClick()}
        disabled={installing}
      >
        <DownloadAppIcon size={variant === 'header' ? 14 : 16} />
        <span>{installing ? 'Installing…' : label}</span>
      </button>
      {feedback && (
        <span className={`pwa-install-tip is-${variant}`} role="status">
          {feedback}
        </span>
      )}
    </span>
  );
}
