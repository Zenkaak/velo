'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

type PWAStoreState = {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isStandalone: boolean;
  isIOS: boolean;
  isReady: boolean;
  installing: boolean;
};

const listeners = new Set<() => void>();
let initialized = false;

const SERVER_SNAPSHOT: PWAStoreState = {
  deferredPrompt: null,
  isInstalled: false,
  isStandalone: false,
  isIOS: false,
  isReady: false,
  installing: false,
};

let state: PWAStoreState = SERVER_SNAPSHOT;

function subscribeStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getClientSnapshot(): PWAStoreState {
  return state;
}

function getServerSnapshot(): PWAStoreState {
  return SERVER_SNAPSHOT;
}

function subscribeOnline(callback: () => void): () => void {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

function setState(partial: Partial<PWAStoreState>) {
  state = { ...state, ...partial };
  notify();
}

export function isRunningStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const byMedia =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches);
  const byIOS = nav.standalone === true;
  const byReferrer = document.referrer.startsWith('android-app://');
  const byQuery = new URLSearchParams(window.location.search).get('source') === 'pwa';
  return Boolean(byMedia || byIOS || byReferrer || byQuery);
}

function detectIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isAppleMobile = /iphone|ipad|ipod/i.test(ua);
  const isIPadOS = window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  return isAppleMobile || isIPadOS;
}

export function getPostSignOutPath(): string {
  return isRunningStandalonePWA() ? '/auth?mode=signin' : '/';
}

export function initPWAInstallListeners(): void {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;

  const standalone = isRunningStandalonePWA();
  const ios = detectIOS();

  // Pick up any prompt captured before React hydration if attached to window
  const win = window as Window & { __veloDeferredInstallPrompt?: BeforeInstallPromptEvent | null };
  const earlyPrompt = win.__veloDeferredInstallPrompt ?? null;

  setState({
    deferredPrompt: earlyPrompt,
    isStandalone: standalone,
    isInstalled: standalone,
    isIOS: ios,
    isReady: true,
  });

  window.addEventListener('beforeinstallprompt', (event: Event) => {
    event.preventDefault();
    const promptEvent = event as BeforeInstallPromptEvent;
    win.__veloDeferredInstallPrompt = promptEvent;
    setState({ deferredPrompt: promptEvent, isInstalled: false });
  });

  window.addEventListener('appinstalled', () => {
    win.__veloDeferredInstallPrompt = null;
    setState({ deferredPrompt: null, isInstalled: true, installing: false });
  });

  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onChange = () => {
      const nextStandalone = isRunningStandalonePWA();
      setState({
        isStandalone: nextStandalone,
        isInstalled: nextStandalone || state.isInstalled,
      });
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
    }
  }

  // Check Chrome's getInstalledRelatedApps when available
  const navWithRelated = window.navigator as Navigator & {
    getInstalledRelatedApps?: () => Promise<Array<{ platform?: string; url?: string }>>;
  };
  if (typeof navWithRelated.getInstalledRelatedApps === 'function') {
    navWithRelated
      .getInstalledRelatedApps()
      .then(apps => {
        if (apps && apps.length > 0) {
          setState({ isInstalled: true });
        }
      })
      .catch(() => undefined);
  }
}

export async function triggerDirectPWAInstall(): Promise<
  'accepted' | 'dismissed' | 'ios' | 'unavailable'
> {
  if (typeof window === 'undefined') return 'unavailable';
  initPWAInstallListeners();

  const promptEvent = state.deferredPrompt;
  if (promptEvent) {
    setState({ installing: true });
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      const win = window as Window & { __veloDeferredInstallPrompt?: BeforeInstallPromptEvent | null };
      win.__veloDeferredInstallPrompt = null;
      if (outcome === 'accepted') {
        setState({ deferredPrompt: null, isInstalled: true, installing: false });
        return 'accepted';
      }
      setState({ deferredPrompt: null, installing: false });
      return 'dismissed';
    } catch {
      setState({ installing: false });
      return 'unavailable';
    }
  }

  if (state.isIOS) return 'ios';
  return 'unavailable';
}

export function usePWAInstall() {
  const snapshot = useSyncExternalStore(subscribeStore, getClientSnapshot, getServerSnapshot);

  useEffect(() => {
    initPWAInstallListeners();
  }, []);

  const install = useCallback(() => triggerDirectPWAInstall(), []);

  return {
    isInstallable: Boolean(snapshot.deferredPrompt) && !snapshot.isInstalled,
    isInstalled: snapshot.isInstalled,
    isStandalone: snapshot.isStandalone,
    isIOS: snapshot.isIOS,
    isReady: snapshot.isReady,
    installing: snapshot.installing,
    install,
  };
}

export function useIsStandalonePWA(): { isStandalone: boolean; checked: boolean } {
  const { isStandalone, isReady } = usePWAInstall();
  return { isStandalone, checked: isReady };
}

export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => window.navigator.onLine,
    () => true
  );
}
