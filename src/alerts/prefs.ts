// Which alerts the user wants. Defaults agreed with the owner: SOS, fall, watch removed and low battery on;
// safe zones and "not heard from" off (the user can turn them on in app settings).
import type { AlertType } from '@/lib/alarms';
import { getJSON, setJSON, type KV } from '@/storage/kv';

export type AlertPrefs = Record<AlertType, boolean> & { offlineMinutes: number };

export const DEFAULT_PREFS: AlertPrefs = {
  sos: true,
  fall: true,
  removed: true,
  lowbat: true,
  other: true, // movement / unidentified alarm frames from the watch
  still: true, // Navi Safety: no movement for too long
  tilt: true, // Navi Safety: worker horizontal
  welfare: true, // Navi Safety: check-in overdue
  zone: false,
  offline: false,
  offlineMinutes: 60,
};

export const OFFLINE_PRESETS = [30, 60, 120, 240] as const;

const KEY = 'alerts.prefs';

export function loadPrefs(kv: KV): AlertPrefs {
  return { ...DEFAULT_PREFS, ...getJSON<Partial<AlertPrefs>>(kv, KEY, {}) };
}

export function savePrefs(kv: KV, p: AlertPrefs) {
  setJSON(kv, KEY, p);
}
