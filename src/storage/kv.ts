// Small key-value store for preferences and alert bookkeeping (MMKV: synchronous, works in the background task's
// JS context too). Code that must be testable takes a `KV` instead of importing MMKV directly.
import { createMMKV } from 'react-native-mmkv';

export interface KV {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
  remove(key: string): void;
  clearAll(): void;
}

let prefs: KV | null = null;

/** Preferences and alert state. Holds no positions or credentials. */
export function prefsStore(): KV {
  if (!prefs) {
    const m = createMMKV({ id: 'prefs' });
    prefs = {
      getString: k => m.getString(k),
      set: (k, v) => m.set(k, v),
      remove: k => {
        m.remove(k);
      },
      clearAll: () => m.clearAll(),
    };
  }
  return prefs;
}

export function memoryKV(init: Record<string, string> = {}): KV {
  const map = new Map(Object.entries(init));
  return {
    getString: k => map.get(k),
    set: (k, v) => {
      map.set(k, v);
    },
    remove: k => {
      map.delete(k);
    },
    clearAll: () => map.clear(),
  };
}

export function getJSON<T>(kv: KV, key: string, fallback: T): T {
  const s = kv.getString(key);
  if (s === undefined) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

export const setJSON = (kv: KV, key: string, value: unknown) => kv.set(key, JSON.stringify(value));

/** Keys in the prefs store. */
export const PREF = {
  lang: 'lang',
  mode: 'mode', // 'real' | 'demo'
  device: 'device', // last selected watch ID
  onboarded: 'onboarded', // '1' after the alert setup screen
  onboardedAt: 'onboardedAt',
  zonesNoteSeen: 'zonesNoteSeen',
  server: 'server', // last successful server address; never credentials
  viewCompany: 'viewCompany', // platform accounts: company ID being viewed (X-Company); absent = all companies
  theme: 'theme', // NaviCare Smart: 'system' | 'light' | 'dark'
  serverBackup: 'serverBackup', // NaviCare Smart: JSON {imei: server address a device reported before the app changed it}
  team: 'team', // Navi Safety: team the supervisor narrowed the views to; absent = all teams
  locationsView: 'locationsView', // Navi Safety: 'list' | 'map', the last view of the Locations tab
  demoRole: 'demoRole', // demo and fake builds: which sample account is signed in ('platform' | 'admin' | 'operator' | 'team_lead')
  recentHandovers: 'recentHandovers', // Navi Safety: recent colleague names picked when transferring incidents
  mapProvider: 'mapProvider', // 'apple' (iOS only) | 'vietmap' | 'goong'
  appearance: 'appearance', // 'auto' | 'light' | 'dark'
} as const;
