// The vendor stores a contact's name on the device. The server only knows numbers, so names are kept on this phone.
import { prefsStore } from '@/storage/kv';

const KEY = 'smart.contactNames';

type Store = Record<string, Record<string, string>>;

function load(): Store {
  try {
    return JSON.parse(prefsStore().getString(KEY) ?? '{}') as Store;
  } catch {
    return {};
  }
}

export const contactName = (device: string, slot: number): string => load()[device]?.[String(slot)] ?? '';

export function setContactName(device: string, slot: number, name: string) {
  const all = load();
  const mine = { ...(all[device] ?? {}) };
  if (name.trim()) mine[String(slot)] = name.trim();
  else delete mine[String(slot)];
  prefsStore().set(KEY, JSON.stringify({ ...all, [device]: mine }));
}
