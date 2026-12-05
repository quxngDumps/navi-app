// User-selectable appearance mode: follows system by default ('auto'), or locks 'light' / 'dark'.
import { useSyncExternalStore } from 'react';
import { Appearance } from 'react-native';

import { PREF, prefsStore } from '@/storage/kv';

export type AppearanceMode = 'auto' | 'light' | 'dark';

export const APPEARANCE_MODES: readonly AppearanceMode[] = ['auto', 'light', 'dark'];

const listeners = new Set<() => void>();
let current: AppearanceMode = 'auto';
let loaded = false;

function syncNative(mode: AppearanceMode) {
  try {
    Appearance.setColorScheme(mode === 'auto' ? 'unspecified' : mode);
  } catch {
    // Non-native environments (e.g. Jest) may not implement setColorScheme.
  }
}

function readStored(): AppearanceMode {
  const raw = prefsStore().getString(PREF.appearance);
  if (raw === 'light' || raw === 'dark' || raw === 'auto') return raw;
  return 'auto';
}

export function getAppearanceMode(): AppearanceMode {
  if (!loaded) {
    current = readStored();
    loaded = true;
    syncNative(current);
  }
  return current;
}

export function setAppearanceMode(mode: AppearanceMode) {
  current = mode;
  loaded = true;
  prefsStore().set(PREF.appearance, mode);
  syncNative(mode);
  listeners.forEach(l => l());
}

export function useAppearanceMode(): AppearanceMode {
  return useSyncExternalStore(
    cb => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    getAppearanceMode,
    getAppearanceMode,
  );
}
