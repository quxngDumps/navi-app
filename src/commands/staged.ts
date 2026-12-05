// Navi Safety: device settings are not sent as they are changed. A change is staged here, shown on its control as waiting,
// and a sticky "Lưu" bar sends everything staged for the device, one command per setting. "Hủy" drops it all.
// A staged item holds the real send (`run`) so the existing flow, its confirmation polling and the server queue for an
// offline device are unchanged: staging only decides WHEN it runs.
import { useSyncExternalStore } from 'react';

export type StagedItem = {
  key: string;
  device: string;
  /** What the control shows while it waits (the value being asked for). Undefined for items the control draws itself. */
  value?: unknown;
  /** The setting's current value on the device; staging a value equal to it removes the item again. */
  original?: unknown;
  /** Sends it: resolves to the outcome ('ok', 'queued', 'wait'...) or rejects when it could not be sent. */
  run: () => Promise<string>;
  /** The settings command and its arguments, when it is one that can also be sent over Bluetooth. */
  command?: string;
  args?: unknown;
};

const items = new Map<string, StagedItem>();
const failed = new Map<string, unknown>();
const listeners = new Set<() => void>();
let snapshot: StagedItem[] = [];
let failedSnapshot: ReadonlyMap<string, unknown> = new Map();
const emit = () => {
  snapshot = [...items.values()];
  failedSnapshot = new Map(failed);
  listeners.forEach(l => l());
};

const same = (a: unknown, b: unknown) => a !== undefined && JSON.stringify(a) === JSON.stringify(b);

/** Stages a change, replacing what was staged for the same setting. Setting it back to its current value un-stages it. */
export function stage(item: StagedItem) {
  failed.delete(item.key);
  if (same(item.value, item.original)) items.delete(item.key);
  else items.set(item.key, item);
  emit();
}

export function unstage(key: string) {
  if (items.delete(key) || failed.delete(key)) emit();
}

/** Drops everything staged for a device, or everything when no device is given. */
export function discardStaged(device?: string) {
  epoch++;
  for (const [key, item] of items) if (!device || item.device === device) items.delete(key);
  for (const key of [...failed.keys()]) if (!device || key.startsWith(`${device}:`)) failed.delete(key);
  for (const key of [...inflight.keys()]) if (!device || key.startsWith(`${device}:`)) inflight.delete(key);
  emit();
}

export const clearStaged = () => discardStaged();

export const getStaged = (key: string) => items.get(key);

// The overall settings page of a device owns the Lưu bar. A setting screen opened without that page beneath it (a deep link) has
// to carry the bar itself, so the page says here that it is open.
const hubs = new Map<string, number>();
export function registerHub(device: string): () => void {
  hubs.set(device, (hubs.get(device) ?? 0) + 1);
  return () => {
    const n = (hubs.get(device) ?? 1) - 1;
    if (n <= 0) hubs.delete(device);
    else hubs.set(device, n);
  };
}
export const hubIsOpen = (device: string) => hubs.has(device);
export const stagedFor = (device: string) => snapshot.filter(i => i.device === device);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Everything staged (for one device when given). The array only changes when something is staged or sent. */
export function useStaged(device?: string): StagedItem[] {
  const all = useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
  return device ? all.filter(i => i.device === device) : all;
}

export function useStagedItem(key: string): StagedItem | undefined {
  return useSyncExternalStore(subscribe, () => items.get(key), () => undefined);
}

/** The settings that could not be sent last time (still staged so they can be retried). */
export function useStagedFailures(): ReadonlyMap<string, unknown> {
  return useSyncExternalStore(subscribe, () => failedSnapshot, () => failedSnapshot);
}

export type CommitResult = {
  sent: number;
  failed: number;
  /**
   * Settings the server could not get to the device: it answered nothing in time, the device is offline, or the change is queued
   * for later. These can be sent over Bluetooth instead. Only settings that have a Bluetooth form are listed.
   */
  unconfirmed: StagedItem[];
  /** Some of them are now queued on the server, which will still send them when the device reconnects. */
  queued: boolean;
};

// Bumped whenever staged changes are discarded (Hủy, sign-out, another company). A commit that started before that stops
// sending, so it neither sends what was just cancelled nor marks the next session's items as sent or failed.
let epoch = 0;
// A setting being sent right now. A second Lưu (double tap, another screen) waits for that send instead of repeating it.
const inflight = new Map<string, Promise<boolean>>();
// How each setting's last send ended, for the commit that is waiting on it.
const ended = new Map<string, { outcome?: string; error?: unknown }>();

function send(item: StagedItem): Promise<boolean> {
  const started = epoch;
  const run = item.run().then(
    (outcome: string) => {
      ended.set(item.key, { outcome });
      if (started === epoch) {
        if (items.get(item.key) === item) items.delete(item.key);
        failed.delete(item.key);
      }
      return true;
    },
    (e: unknown) => {
      ended.set(item.key, { error: e });
      if (started === epoch) failed.set(item.key, e);
      return false;
    },
  ).finally(() => {
    if (inflight.get(item.key) === run) inflight.delete(item.key);
    emit();
  });
  inflight.set(item.key, run);
  return run;
}

/** Sends what is staged (for one device when given), one after another. A setting that could not be sent stays staged. */
export async function commitStaged(device?: string): Promise<CommitResult> {
  const started = epoch;
  const todo = [...items.values()].filter(i => !device || i.device === device);
  let sent = 0;
  let bad = 0;
  const unconfirmed: StagedItem[] = [];
  let queued = false;
  for (const item of todo) {
    if (started !== epoch) break;
    ended.delete(item.key);
    if (await (inflight.get(item.key) ?? send(item))) sent++;
    else bad++;
    const end = ended.get(item.key);
    if (item.command && end && (end.outcome === 'wait' || end.outcome === 'queued' || (end.error instanceof Error && end.error.name === 'WatchOfflineError'))) {
      unconfirmed.push(item);
      if (end.outcome === 'queued') queued = true;
    }
  }
  return { sent, failed: bad, unconfirmed, queued };
}
