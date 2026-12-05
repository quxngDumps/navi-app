// Adding a device: look at what a device reports to, and point it at our server, over Bluetooth. Each call opens its own
// connection and closes it again, so nothing stays connected while the watch restarts and reports in.
//
// Reading changes nothing. `pointAt` writes the server address (key 0x43) and reads it back. The previous address is kept
// on this phone first (`PREF.serverBackup`), so `restore` can put it back.
import Constants from 'expo-constants';

import { PREF, prefsStore } from '@/storage/kv';

import { decodeServer, describeValue, findRequest, INFO_KEYS, isAccepted, SERVER_KEY, sameServer, serverWrite, type ServerAddress } from './frame';
import { answered, loadBle, openSession, permitted, ready, type Session } from './session';

const READ_MS = 3_000;
const WRITE_MS = 10_000;

export type SetupProblem = 'denied' | 'off';
export class SetupError extends Error {
  constructor(readonly problem: SetupProblem) {
    super(problem);
  }
}

export type Inspection = { imei: string | null; server: ServerAddress | null };
/** saved: the device shows the new address. refused/mismatch: nothing changed. unconfirmed: accepted, but it could not be read back. */
export type PointOutcome = 'saved' | 'refused' | 'mismatch' | 'unconfirmed';

/** Where our devices report (TCP). From app.config extra; the same address every device is pointed at. */
export function ourServer(): ServerAddress {
  const extra = Constants.expoConfig?.extra as { deviceServerHost?: string; deviceServerPort?: number } | undefined;
  return { gprs: true, udp: false, host: extra?.deviceServerHost ?? '', port: Number(extra?.deviceServerPort ?? 0) };
}

/** The device maker's own server, where a new device reports until it is pointed elsewhere. Seen on a real EV07BA that had never been moved.
 * From app.config extra (VENDOR_SERVER_HOST and VENDOR_SERVER_PORT in .env). */
export function vendorServer(): ServerAddress {
  const extra = Constants.expoConfig?.extra as { vendorServerHost?: string; vendorServerPort?: number } | undefined;
  return { gprs: true, udp: false, host: extra?.vendorServerHost ?? '', port: Number(extra?.vendorServerPort ?? 0) };
}

export async function withSession<T>(peripheral: string, work: (session: Session) => Promise<T>): Promise<T> {
  if (!(await permitted())) throw new SetupError('denied');
  const ble = await loadBle();
  if (!(await ready(ble))) throw new SetupError('off');
  // A connection right after another one often drops once, so connecting gets a second try.
  let opened: Session | null = null;
  for (let n = 0; n < 2 && !opened; n++) {
    try {
      opened = await openSession(ble, peripheral);
    } catch (e) {
      if (n === 1) throw e;
    }
  }
  if (!opened) throw new Error('Could not connect');
  try {
    return await work(opened);
  } finally {
    await opened.close();
  }
}

export const inspect = (peripheral: string): Promise<Inspection> =>
  withSession(peripheral, async link => {
    const id = answered(await link.read([INFO_KEYS.imei], READ_MS), INFO_KEYS.imei);
    const server = decodeServer(answered(await link.read([SERVER_KEY], READ_MS), SERVER_KEY));
    return { imei: id ? describeValue(id) : null, server };
  });

type Backups = Record<string, ServerAddress>;
const backups = (): Backups => {
  try {
    const parsed: unknown = JSON.parse(prefsStore().getString(PREF.serverBackup) ?? '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Backups) : {};
  } catch {
    return {};
  }
};
export const backupFor = (imei: string): ServerAddress | null => backups()[imei] ?? null;

async function write(peripheral: string, target: ServerAddress): Promise<PointOutcome> {
  return withSession(peripheral, async link => {
    const reply = await link.send(sid => serverWrite(target, sid), WRITE_MS);
    if (!reply || !isAccepted(reply)) return 'refused';
    // The device may restart as soon as it accepts the address, so a missing answer here is not a failure.
    const now = await link.read([SERVER_KEY], WRITE_MS).then(f => decodeServer(answered(f, SERVER_KEY)), () => null);
    return now ? (sameServer(now, target) ? 'saved' : 'mismatch') : 'unconfirmed';
  });
}

/** Keeps the old address on this phone, then writes ours. Only the first change is kept as the backup. */
export function pointAt(peripheral: string, imei: string, current: ServerAddress | null, target: ServerAddress): Promise<PointOutcome> {
  // Never write an empty address: that would cut the device off. app.config refuses such builds, so this is a backstop.
  if (!target.host || !target.port) return Promise.resolve('refused');
  if (current) keepBackup(imei, current);
  return write(peripheral, target);
}

/** Keeps the address a device reported before this app first changes it. Only the first one is kept. */
export function keepBackup(imei: string, current: ServerAddress): void {
  if (!backups()[imei]) prefsStore().set(PREF.serverBackup, JSON.stringify({ ...backups(), [imei]: current }));
}

export const forgetBackup = (imei: string): void => forget(imei);

const forget = (imei: string) => prefsStore().set(PREF.serverBackup, JSON.stringify(Object.fromEntries(Object.entries(backups()).filter(([key]) => key !== imei))));

/** Points the device back at the maker's server. The saved address is dropped once the device shows it. */
export async function revertToVendor(peripheral: string, imei: string): Promise<PointOutcome> {
  const outcome = await write(peripheral, vendorServer());
  if (outcome === 'saved') forget(imei);
  return outcome;
}

/** Puts back the address the device had before this app changed it. Null when there is nothing saved. */
export async function restore(peripheral: string, imei: string): Promise<PointOutcome | null> {
  const old = backupFor(imei);
  if (!old) return null;
  const outcome = await write(peripheral, old);
  if (outcome === 'saved') forget(imei);
  return outcome;
}

/** ringing: the device acknowledged. sent: the command went out but the device said nothing back. */
export type RingOutcome = 'ringing' | 'sent' | 'refused';

/** Connects, sends Find Me so the device rings, and disconnects. Changes no setting. */
export const ringDevice = (peripheral: string): Promise<RingOutcome> =>
  withSession(peripheral, async link => {
    const reply = await link.send(findRequest, READ_MS);
    return !reply ? 'sent' : isAccepted(reply) ? 'ringing' : 'refused';
  });
