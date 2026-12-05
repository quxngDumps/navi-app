import { getJSON, setJSON, type KV } from '@/storage/kv';

type Event = { key: string; ts: string };
type ReadState = { since: string; seen: string[] };
const MAX_SEEN = 1000;
export const alertReadKey = (device: string) => `alerts.read.v2.${device}`;

/** Ignore the old shared timestamp: it cannot establish what was viewed for any particular person. */
function readState(kv: KV, device: string, now: Date): ReadState {
  const fallback = { since: new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString(), seen: [] };
  const value = getJSON<ReadState | null>(kv, alertReadKey(device), null);
  if (!value || !Number.isFinite(Date.parse(value.since)) || !Array.isArray(value.seen)) return fallback;
  return { since: value.since, seen: value.seen.filter(k => typeof k === 'string') };
}

export function unreadAlertCount(kv: KV, device: string, events: Event[], now = new Date()): number {
  const state = readState(kv, device, now);
  const seen = new Set(state.seen);
  return new Set(events.filter(e => Date.parse(e.ts) >= Date.parse(state.since) && !seen.has(e.key)).map(e => e.key)).size;
}

/** Called only for visible rows, never merely because the tab gained focus or a filter changed. */
export function markAlertRowsRead(kv: KV, device: string, events: Event[], now = new Date()): boolean {
  if (!device || !events.length) return false;
  const state = readState(kv, device, now);
  const seen = new Set(state.seen);
  const eligible = events.filter(e => Date.parse(e.ts) >= Date.parse(state.since));
  let changed = false;
  for (const e of eligible) {
    if (!seen.has(e.key)) { seen.add(e.key); changed = true; }
  }
  // Newest last: the list would otherwise grow with every alert ever viewed.
  if (changed) setJSON(kv, alertReadKey(device), { ...state, seen: [...seen].slice(-MAX_SEEN) });
  return changed;
}
