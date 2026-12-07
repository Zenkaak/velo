export type VeloAppearance = 'system' | 'light' | 'dark';

export const APPEARANCE_STORAGE_KEY = 'velo_appearance';

export function resolveAppearance(appearance: VeloAppearance): 'light' | 'dark' {
  if (appearance === 'dark') return 'dark';
  if (appearance === 'light') return 'light';
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export function applyAppearanceTheme(appearance: VeloAppearance): 'light' | 'dark' {
  const resolved = resolveAppearance(appearance);
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.appearance = appearance;
    document.documentElement.style.colorScheme = resolved;
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, appearance);
    } catch {
      // Ignore storage errors
    }
  }
  return resolved;
}

export function readStoredAppearance(): VeloAppearance {
  if (typeof window === 'undefined') return 'system';
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (raw === 'dark' || raw === 'light' || raw === 'system') return raw;
  } catch {
    // Ignore storage errors
  }
  return 'system';
}
