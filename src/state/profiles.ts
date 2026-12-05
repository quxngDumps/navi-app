// Things the server does not know, kept only on this phone: the wearer's profile per watch (short name like "Mẹ",
// full name, birth year, photo, the watch SIM's phone number), the user's own name for the greeting, and which
// alarms the user marked "Tôi đang xử lý". Cleared on sign-out.
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { useMemo, useSyncExternalStore } from 'react';

import { handlingEntries, type Handling } from '@/lib/incidents';
import { wearerColor, type WearerColor } from '@/lib/wearerIdentity';

import { getJSON, prefsStore, setJSON } from '@/storage/kv';

export type WearerProfile = {
  nickname?: string;
  fullName?: string;
  birthYear?: number;
  role?: string;
  site?: string;
  photo?: string; // file:// URI in the app's documents folder
  phone?: string;
  color?: WearerColor;
};

type DeviceLabels = { contacts?: Record<string, { number: string; label: string }>; alarms?: Record<string, string> };
type Profiles = { me: { name?: string }; wearers: Record<string, WearerProfile>; handled: Record<string, Handling>; duplicateNudgeDismissed?: boolean; labels?: Record<string, DeviceLabels> };

const KEY = 'profiles.v1';
const EMPTY: Profiles = { me: {}, wearers: {}, handled: {} };
const listeners = new Set<() => void>();
let cache: Profiles | null = null;

function read(): Profiles {
  if (!cache) {
    const saved = getJSON<Partial<Profiles>>(prefsStore(), KEY, {});
    cache = { ...EMPTY, ...saved, handled: Object.fromEntries(handlingEntries(saved.handled)) };
  }
  return cache;
}

function write(p: Profiles) {
  cache = p;
  setJSON(prefsStore(), KEY, p);
  listeners.forEach(l => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useProfiles(): Profiles {
  return useSyncExternalStore(subscribe, read, read);
}

export const getProfiles = read;

export function setMyName(name: string) {
  const p = read();
  write({ ...p, me: { ...p.me, name: name.trim() || undefined } });
}

export function setWearer(id: string, patch: Partial<WearerProfile>) {
  const p = read();
  write({ ...p, wearers: { ...p.wearers, [id]: { color: wearerColor(id, p.wearers[id]?.color), ...p.wearers[id], ...patch } } });
}

export function ensureWearerColors(ids: string[]) {
  const p = read();
  const missing = ids.filter(id => wearerColor(id, p.wearers[id]?.color) !== p.wearers[id]?.color);
  if (!missing.length) return;
  const wearers = { ...p.wearers };
  for (const id of missing) wearers[id] = { ...wearers[id], color: wearerColor(id) };
  write({ ...p, wearers });
}

export const dismissDuplicateNudge = () => write({ ...read(), duplicateNudgeDismissed: true });

export function setContactLabels(device: string, contacts: { slot: number; number: string; label: string }[]) {
  const p = read();
  const labels = p.labels ?? {};
  const entries = { ...labels[device]?.contacts };
  for (const contact of contacts) entries[contact.slot] = { number: contact.number, label: contact.label.trim() };
  write({ ...p, labels: { ...labels, [device]: { ...labels[device], contacts: entries } } });
}

export function setAlarmName(device: string, slot: number, name: string) {
  const p = read();
  const labels = p.labels ?? {};
  write({ ...p, labels: { ...labels, [device]: { ...labels[device], alarms: { ...labels[device]?.alarms, [slot]: name.trim() } } } });
}

/** Phone-local acknowledgement; the incident stays visible until it ends or expires. */
export const markHandled = (alarmId: string) => markIncident(alarmId, 'handling');
export const markFalseAlarm = (alarmId: string) => markIncident(alarmId, 'false_alarm');

function markIncident(alarmId: string, state: Handling) {
  const p = read();
  if (p.handled[alarmId] === state) return;
  write({ ...p, handled: { ...p.handled, [alarmId]: state } });
}

export function useHandling(): ReadonlyMap<string, Handling> {
  const p = useProfiles();
  return useMemo(() => new Map(Object.entries(p.handled)), [p.handled]);
}

/** Picks a photo from the gallery (system photo picker: no storage permission) and keeps a copy in the app. */
export async function pickWearerPhoto(id: string): Promise<boolean> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
  const asset = r.canceled ? null : r.assets[0];
  if (!asset) return false;
  const dest = new File(Paths.document, `wearer-${id}-${Date.now()}.jpg`);
  await new File(asset.uri).copy(dest);
  removePhotoFile(read().wearers[id]?.photo);
  setWearer(id, { photo: dest.uri });
  return true;
}

function removePhotoFile(uri: string | undefined) {
  if (!uri) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // already gone
  }
}

/** Sign-out: forget everything personal, including photo files. */
export function clearProfiles() {
  for (const w of Object.values(read().wearers)) removePhotoFile(w.photo);
  cache = { ...EMPTY };
  prefsStore().remove(KEY);
  listeners.forEach(l => l());
}
