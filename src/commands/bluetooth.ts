// Navi Safety: send a device's settings over Bluetooth instead of through the server.
//
// A device is found by its Bluetooth name, EV**_ followed by the last four digits of its IMEI. Four digits are not unique, so the
// name only narrows the search: after connecting, the device must report the full IMEI of the device being configured, or
// nothing is written. The bytes written are the ones the server would send (bleBuild.ts), each is read back before it counts as
// saved, and a refusal is a normal per-setting outcome (models support different keys).
import { useSyncExternalStore } from 'react';

import type { ApiClient, CommandArgs, CommandName } from '@/api/client';
import { sameBytes } from '@/smart/ble/codecs';
import { configWrite, describeValue, INFO_KEYS, isAccepted, isEviewAdvert } from '@/smart/ble/frame';
import {
  answered, answeredAll, EVIEW_MANUFACTURER_KEY, loadBle, message, openSession, permitted, ready, type Ble, type Session,
} from '@/smart/ble/session';
import { prefsStore } from '@/storage/kv';

import { rememberBluetoothWrite } from './bleOverlay';
import { BleBuildError, bleReadKeys, buildBleWrites, canSendOverBluetooth, type BleRead } from './bleBuild';
import { unstage, type StagedItem } from './staged';

export type BluetoothReason =
  | 'denied' | 'off' | 'not_found' | 'wrong_device' | 'refused' | 'mismatch' | 'unread' | 'invalid' | 'unsupported' | 'failed';

/** Why a setting did not reach the device over Bluetooth. The detail never holds a value, number or name. */
export class BluetoothError extends Error {
  constructor(readonly reason: BluetoothReason, detail = '') {
    super(detail ? `bluetooth ${reason}: ${detail}` : `bluetooth ${reason}`);
    this.name = 'BluetoothError';
  }
}

const SCAN_SECONDS = 8;
/** A matching device is used as soon as it has been heard for this long, rather than waiting out the whole scan. */
const EARLY_MS = 2_500;
const READ_MS = 3_000;
const WRITE_MS = 8_000;
/** One Lưu sends several settings; the connection stays open between them and closes when nothing has been sent for this long. */
const IDLE_MS = 20_000;

// ---------- the switch ----------

const MODE_PREFIX = 'bt_mode.';
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Whether this device's settings are sent over Bluetooth. A per-device choice kept on this phone. */
export const isBluetoothMode = (device: string): boolean => prefsStore().getString(MODE_PREFIX + device) === '1';

export function setBluetoothMode(device: string, on: boolean) {
  if (on) prefsStore().set(MODE_PREFIX + device, '1');
  else prefsStore().remove(MODE_PREFIX + device);
  listeners.forEach(l => l());
}

export const useBluetoothMode = (device: string): boolean =>
  useSyncExternalStore(subscribe, () => isBluetoothMode(device), () => false);

// ---------- names ----------

const digits = (s: string) => s.replace(/\D/g, '');
export const lastFour = (imei: string): string | null => {
  const d = digits(imei);
  return d.length >= 4 ? d.slice(-4) : null;
};
/** The name a person looks for in the phone's Bluetooth list: EV, a model code, the last four digits of the IMEI. */
export const bluetoothNameHint = (imei: string): string | null => {
  const four = lastFour(imei);
  return four ? `EV**_${four}` : null;
};
/** EV, a model code (which may hold a hyphen: EV-06A, EV07BA), an underscore (a hyphen on some firmware), then the last four digits of this IMEI. */
export function nameMatches(name: string | null | undefined, imei: string): boolean {
  const four = lastFour(imei);
  const m = four && name ? /^EV[-0-9A-Za-z]{0,8}[_-](\d{4})$/i.exec(name) : null;
  return !!m && m[1] === four;
}

// ---------- finding and connecting ----------

type Candidate = { id: string; name: string; rssi: number };

function scanFor(ble: Ble, imei: string): Promise<Candidate[]> {
  return new Promise((resolve, reject) => {
    const found = new Map<string, Candidate>();
    const subs: { remove(): void }[] = [];
    let done = false;
    let early: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(early);
      subs.forEach(s => s.remove());
      void ble.stopScan().catch(() => undefined);
      resolve([...found.values()].sort((a, b) => b.rssi - a.rssi));
    };
    subs.push(
      ble.onDiscoverPeripheral(p => {
        const name = p.name ?? p.advertising?.localName;
        const payload = p.advertising?.manufacturerData?.[EVIEW_MANUFACTURER_KEY]?.bytes;
        if (!name || !isEviewAdvert(payload) || !nameMatches(name, imei)) return;
        found.set(p.id, { id: p.id, name, rssi: p.rssi });
      }),
      ble.onStopScan(finish),
    );
    early = setTimeout(() => { if (found.size) finish(); }, EARLY_MS);
    ble.scan({ serviceUUIDs: [], seconds: SCAN_SECONDS }).catch((e: unknown) => {
      if (done) return;
      done = true;
      clearTimeout(early);
      subs.forEach(s => s.remove());
      reject(e instanceof Error ? e : new Error(String(e)));
    });
  });
}

/** Opens a session with the device whose full IMEI is `imei`, or throws. Writes nothing. */
async function connect(imei: string): Promise<Session> {
  if (!(await permitted())) throw new BluetoothError('denied');
  const ble = await loadBle();
  if (!(await ready(ble))) throw new BluetoothError('off');
  let candidates: Candidate[];
  try {
    candidates = await scanFor(ble, imei);
  } catch (e) {
    throw new BluetoothError('failed', message(e));
  }
  if (!candidates.length) throw new BluetoothError('not_found');
  let wrong = false;
  let broken = false;
  for (const c of candidates) {
    let session: Session | null = null;
    // A connection right after another one often drops once, so connecting gets a second try.
    for (let n = 0; n < 2 && !session; n++) {
      try {
        session = await openSession(ble, c.id);
      } catch {
        // try once more, then move on to the next device
      }
    }
    if (!session) {
      broken = true;
      continue;
    }
    try {
      const reported = answered(await session.read([INFO_KEYS.imei], READ_MS), INFO_KEYS.imei);
      if (reported && digits(describeValue(reported)) === digits(imei)) return session;
      wrong = true;
    } catch {
      broken = true;
    }
    await session.close().catch(() => undefined);
  }
  throw new BluetoothError(wrong ? 'wrong_device' : broken ? 'failed' : 'not_found');
}

// ---------- one connection per device, used by one setting at a time ----------

type Link = { session: Session; idle?: ReturnType<typeof setTimeout> };
const links = new Map<string, Link>();
const turns = new Map<string, Promise<unknown>>();

function drop(imei: string) {
  const link = links.get(imei);
  if (!link) return;
  clearTimeout(link.idle);
  links.delete(imei);
  void link.session.close().catch(() => undefined);
}

/** Closes every open connection (sign-out, tests). */
export const closeBluetoothLinks = () => [...links.keys()].forEach(drop);

function exclusive<T>(imei: string, work: () => Promise<T>): Promise<T> {
  const next = (turns.get(imei) ?? Promise.resolve()).then(work);
  turns.set(imei, next.catch(() => undefined));
  return next;
}

async function withLink<T>(imei: string, work: (session: Session) => Promise<T>): Promise<T> {
  return exclusive(imei, async () => {
    for (let attempt = 0; ; attempt++) {
      const cached = links.get(imei);
      const link: Link = cached ?? { session: await connect(imei) };
      links.set(imei, link);
      clearTimeout(link.idle);
      try {
        return await work(link.session);
      } catch (e) {
        drop(imei);
        // An open connection may have gone stale since the last setting: connect again once before giving up.
        if (cached && attempt === 0 && e instanceof BluetoothError && e.reason === 'failed') continue;
        throw e;
      } finally {
        const current = links.get(imei);
        if (current === link) link.idle = setTimeout(() => drop(imei), IDLE_MS);
      }
    }
  });
}

// ---------- writing ----------

async function readCurrent(session: Session, command: CommandName): Promise<BleRead> {
  const keys = bleReadKeys(command);
  const firsts = new Map<number, number[] | null>();
  const alls = new Map<number, number[][] | null>();
  let silent = true;
  for (const key of keys.first) {
    const frame = await session.read([key], READ_MS).catch(() => null);
    if (frame) silent = false;
    firsts.set(key, answered(frame, key));
  }
  for (const key of keys.all) {
    const frame = await session.read([key], READ_MS).catch(() => null);
    if (frame) silent = false;
    alls.set(key, answeredAll(frame, key));
  }
  // A device that answers nothing at all is out of range or has dropped the connection; one that refuses a key is a model without it.
  if (silent && (keys.first.length || keys.all.length)) throw new BluetoothError('failed', 'no answer');
  return { first: k => firsts.get(k) ?? null, all: k => alls.get(k) ?? null };
}

/**
 * Sends one settings command to the device over Bluetooth: reads what the device holds, builds the same bytes the server
 * would, writes them and reads each back. Resolves when the device shows the change; otherwise throws a `BluetoothError`.
 */
export async function sendOverBluetooth<C extends CommandName>(device: string, command: C, args: CommandArgs[C], serverTs?: string | null): Promise<'ok'> {
  if (!canSendOverBluetooth(command)) throw new BluetoothError('unsupported', command);
  if (!lastFour(device)) throw new BluetoothError('invalid', 'device id');
  return withLink(device, async session => {
    const read = await readCurrent(session, command);
    let writes;
    try {
      writes = buildBleWrites(command, args, read);
    } catch (e) {
      if (e instanceof BleBuildError) throw new BluetoothError(e.reason, e.message);
      throw e;
    }
    for (const w of writes) {
      let reply;
      try {
        reply = await session.send(sid => configWrite(w.key, w.value, sid), WRITE_MS);
      } catch (e) {
        throw new BluetoothError('failed', message(e));
      }
      if (!reply) throw new BluetoothError('failed', 'no answer');
      if (!isAccepted(reply)) throw new BluetoothError('refused', `0x${w.key.toString(16)}`);
      const frame = await session.read([w.key], WRITE_MS).catch(() => null);
      const shows = w.holds
        ? (() => { const now = answeredAll(frame, w.key); return !!now && w.holds!(now); })()
        : sameBytes(answered(frame, w.key), w.value);
      if (!shows) throw new BluetoothError('mismatch', `0x${w.key.toString(16)}`);
    }
    // The server does not know yet: keep what the device now holds on screen until the server's copy changes.
    if (serverTs !== undefined) rememberBluetoothWrite(device, command, args, serverTs ?? '');
    return 'ok' as const;
  });
}

// ---------- after a write ----------

const lastNudge = new Map<string, number>();
/**
 * The server only learns a new value when the device reports its settings. Asking it to (when the device is online) makes
 * the screen show what was just written. An offline device is not asked: that would queue a request for later.
 */
export async function nudgeServerRead(api: ApiClient, device: string, now = Date.now()): Promise<void> {
  if (now - (lastNudge.get(device) ?? 0) < 20_000) return;
  lastNudge.set(device, now);
  try {
    const online = (await api.devices()).find(d => d.id === device)?.online;
    if (online) await api.command(device, 'config_read', {});
  } catch {
    // best effort: the settings screen refreshes when the device next reports
  }
}

export type BluetoothRetry = { sent: number; failed: number; reason: BluetoothReason | null };

/** Sends the settings that the server could not confirm, over Bluetooth, one after another. Stops at the first setting that cannot be reached at all. */
export async function sendStagedOverBluetooth(api: ApiClient, device: string, items: StagedItem[]): Promise<BluetoothRetry> {
  let sent = 0;
  let failed = 0;
  let reason: BluetoothReason | null = null;
  const serverTs = (await api.settings(device).catch(() => null))?.ts ?? null;
  for (const item of items) {
    if (!item.command) { failed++; continue; }
    try {
      await sendOverBluetooth(device, item.command as CommandName, item.args as never, serverTs);
      unstage(item.key);
      sent++;
    } catch (e) {
      failed++;
      reason = e instanceof BluetoothError ? e.reason : 'failed';
      // Out of range, off or the wrong device: the rest would fail the same way, and each try costs a scan.
      if (reason === 'denied' || reason === 'off' || reason === 'not_found' || reason === 'wrong_device') {
        failed = items.length - sent;
        break;
      }
    }
  }
  if (sent) void nudgeServerRead(api, device);
  return { sent, failed, reason };
}
