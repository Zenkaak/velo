'use client';

import { useEffect } from 'react';
import { applyAppearanceTheme, readStoredAppearance } from '@/lib/theme';

export default function ThemeBootstrap() {
  useEffect(() => {
    const applyStored = () => {
      applyAppearanceTheme(readStoredAppearance());
    };
    applyStored();

    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onSystemChange = () => {
      if (readStoredAppearance() === 'system') {
        applyAppearanceTheme('system');
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'velo_appearance') {
        applyStored();
      }
    };

    mq?.addEventListener?.('change', onSystemChange);
    window.addEventListener('storage', onStorage);
    return () => {
      mq?.removeEventListener?.('change', onSystemChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return null;
}
