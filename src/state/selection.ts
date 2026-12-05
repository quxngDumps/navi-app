// The watch the user is looking at, shared by Home, History and the watch settings, remembered across launches.
import { useSyncExternalStore } from 'react';

import type { Device } from '@/api/schemas';
import { PREF, prefsStore } from '@/storage/kv';

const listeners = new Set<() => void>();
let current: string | null = null;
let loaded = false;

function get(): string | null {
  if (!loaded) {
    current = prefsStore().getString(PREF.device) ?? null;
    loaded = true;
  }
  return current;
}

export function selectWatch(id: string) {
  current = id;
  loaded = true;
  prefsStore().set(PREF.device, id);
  listeners.forEach(l => l());
}

export function resetSelection() {
  prefsStore().remove(PREF.device);
  current = null;
  loaded = true;
  listeners.forEach(l => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The selected watch among `devices`; falls back to the most recently seen person (a room sensor is never the default). */
export function useSelectedWatch(devices: Device[] | undefined): Device | null {
  const id = useSyncExternalStore(subscribe, get, get);
  if (!devices?.length) return null;
  return devices.find(d => d.id === id) ?? devices.find(d => d.protocol !== 'radar') ?? devices[0]!;
}
