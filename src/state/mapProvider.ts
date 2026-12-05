// User-selectable map basemap provider: Android switches VietMap / Goong; iOS switches Apple Maps / VietMap / Goong.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { goongMapKey, vietmapTileKey } from '@/lib/geocode';
import { PREF, prefsStore } from '@/storage/kv';

export type MapProvider = 'apple' | 'vietmap' | 'goong';

const ANDROID_PROVIDERS: readonly MapProvider[] = ['vietmap', 'goong'];
const IOS_PROVIDERS: readonly MapProvider[] = ['apple', 'vietmap', 'goong'];

export function availableMapProviders(os: string = Platform.OS): readonly MapProvider[] {
  return os === 'ios' ? IOS_PROVIDERS : ANDROID_PROVIDERS;
}

export function defaultMapProvider(os: string = Platform.OS): MapProvider {
  if (os === 'ios') return 'apple';
  if (vietmapTileKey?.()) return 'vietmap';
  if (goongMapKey?.()) return 'goong';
  return 'vietmap';
}

const listeners = new Set<() => void>();
let current: MapProvider | null = null;
let loaded = false;

function readStored(os: string = Platform.OS): MapProvider {
  const allowed = availableMapProviders(os);
  const raw = prefsStore().getString(PREF.mapProvider);
  if (raw && (allowed as readonly string[]).includes(raw)) return raw as MapProvider;
  return defaultMapProvider(os);
}

export function getMapProvider(): MapProvider {
  const allowed = availableMapProviders();
  if (!loaded || !current || !allowed.includes(current)) {
    current = readStored();
    loaded = true;
  }
  return current;
}

export function setMapProvider(provider: MapProvider) {
  const allowed = availableMapProviders();
  const next = allowed.includes(provider) ? provider : defaultMapProvider();
  current = next;
  loaded = true;
  prefsStore().set(PREF.mapProvider, next);
  listeners.forEach(l => l());
}

export function resetMapProvider() {
  prefsStore().remove(PREF.mapProvider);
  current = null;
  loaded = false;
  listeners.forEach(l => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useMapProvider = () => useSyncExternalStore(subscribe, getMapProvider, getMapProvider);
