// Shared Bluetooth plumbing: permission, adapter state, and a connected session that sends read requests.
// The native library loads on first use, so app builds that do not include it are unaffected until it is needed.
import { PermissionsAndroid, Platform } from 'react-native';

import { CMD_NEGATIVE, readRequest, takeFrames, type Frame } from './frame';

export type Ble = (typeof import('react-native-ble-manager'))['default'];
// eslint-disable-next-line @typescript-eslint/no-require-imports -- must not load until used; builds without the native module would crash at import.
export const loadBle = async (): Promise<Ble> => (require('react-native-ble-manager') as typeof import('react-native-ble-manager')).default;

export const SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
export const WRITE = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
export const NOTIFY = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';
export const EVIEW_MANUFACTURER_KEY = '1234';
const CONNECT_MS = 20_000;

export const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function timeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
    work.then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
  });
}

export async function permitted(): Promise<boolean> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 31) return true;
  const { BLUETOOTH_SCAN, BLUETOOTH_CONNECT } = PermissionsAndroid.PERMISSIONS;
  const result = await PermissionsAndroid.requestMultiple([BLUETOOTH_SCAN, BLUETOOTH_CONNECT]);
  return Object.values(result).every(v => v === PermissionsAndroid.RESULTS.GRANTED);
}

export async function ready(ble: Ble): Promise<boolean> {
  await ble.start({ showAlert: false });
  const initial = await ble.checkState();
  if (initial === 'on') return true;
  // On iOS, CBCentralManager often reports 'unknown' or 'resetting' right after start() until CoreBluetooth settles.
  if (Platform.OS === 'ios' && (initial === 'unknown' || initial === 'resetting') && typeof ble.onDidUpdateState === 'function') {
    const settled = await new Promise<string>(resolve => {
      let done = false;
      let sub: { remove(): void } | undefined;
      const finish = (next: string) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        sub?.remove();
        resolve(next);
      };
      const timer = setTimeout(() => finish(initial), 2_000);
      sub = ble.onDidUpdateState(e => {
        if (e.state !== 'unknown' && e.state !== 'resetting') finish(e.state);
      });
      void ble.checkState().then(next => {
        if (next !== 'unknown' && next !== 'resetting') finish(next);
      }).catch(() => finish(initial));
    });
    if (settled === 'on') return true;
  }
  if (Platform.OS !== 'android') return false;
  try {
    await ble.enableBluetooth();
    return true;
  } catch {
    return false;
  }
}

export type Session = {
  /** Sends a read request for the keys; null when the device stays silent. */
  read(keys: number[], ms: number): Promise<Frame | null>;
  /** Sends a request built by frame.ts (a write) and returns the reply; null when the device stays silent. */
  send(build: (sid: number) => number[], ms: number): Promise<Frame | null>;
  close(): Promise<void>;
};

/** Connects, finds the data service and starts listening. Only read requests can be sent through it. */
export async function openSession(ble: Ble, id: string): Promise<Session> {
  await ble.stopScan().catch(() => undefined);
  await timeout(ble.connect(id), CONNECT_MS, 'Connect');
  let replies: { remove(): void } | null = null;
  const close = async () => {
    replies?.remove();
    replies = null;
    await ble.disconnect(id).catch(() => undefined);
  };
  try {
    const found = await ble.retrieveServices(id);
    const writer = found.characteristics?.find(c => same(c.service, SERVICE) && same(c.characteristic, WRITE));
    const notifier = found.characteristics?.find(c => same(c.service, SERVICE) && same(c.characteristic, NOTIFY));
    if (!writer || !notifier) throw new Error('This device does not have the Nordic UART service');
    const withResponse = 'Write' in (writer.properties ?? {});
    const packet = (await ble.requestMTU(id, 247).catch(() => 23)) - 3;
    await timeout(ble.startNotification(id, SERVICE, NOTIFY), CONNECT_MS, 'Notify');

    let received: number[] = [];
    let waiting: { sid: number; done: (f: Frame) => void } | null = null;
    replies = ble.onDidUpdateValueForCharacteristic(update => {
      if (update.peripheral !== id || !same(update.characteristic, NOTIFY)) return;
      const parsed = takeFrames([...received, ...update.value]);
      received = parsed.rest;
      const pending = waiting as { sid: number; done: (f: Frame) => void } | null;
      const mine = parsed.frames.find(f => f.sid === pending?.sid);
      if (mine && pending) pending.done(mine);
    });
    let sid = 512;
    const exchange = (build: (sid: number) => number[], ms: number) => new Promise<Frame | null>((resolve, reject) => {
        sid += 1;
        const mySid = sid;
        const clearWaiting = () => {
          if (waiting?.sid === mySid) waiting = null;
        };
        const timer = setTimeout(() => { clearWaiting(); resolve(null); }, ms);
        waiting = { sid: mySid, done: frame => { clearTimeout(timer); clearWaiting(); resolve(frame); } };
        const request = build(mySid);
        const send = withResponse ? ble.write(id, SERVICE, WRITE, request, packet) : ble.writeWithoutResponse(id, SERVICE, WRITE, request, packet);
        send.catch((e: unknown) => { clearTimeout(timer); clearWaiting(); reject(e instanceof Error ? e : new Error(String(e))); });
    });
    return { read: (keys, ms) => exchange(s => readRequest(keys, s), ms), send: exchange, close };
  } catch (e) {
    await close();
    throw e;
  }
}

/** A key counts as supported when the device answered it with a value rather than a refusal. */
export const answered = (frame: Frame | null, key: number) =>
  frame && !frame.failed && frame.cmd !== CMD_NEGATIVE ? frame.elements.find(e => e.key === key)?.value ?? null : null;

/** All values for a multi-slot key (contacts, alarm clocks, Wi-Fi/beacon lists). Null when refused or silent. */
export const answeredAll = (frame: Frame | null, key: number): number[][] | null =>
  frame && !frame.failed && frame.cmd !== CMD_NEGATIVE ? frame.elements.filter(e => e.key === key).map(e => e.value) : null;
