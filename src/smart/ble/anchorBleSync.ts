import {
  BLE_KEYS,
  decodeBeaconListEntry,
  decodeHomeWifiEntry,
  encodeBeaconListEntry,
  encodeHomeWifiEntry,
  type BleAnchorSlot,
} from './codecs';
import { configWrite, isAccepted } from './frame';
import { answeredAll, loadBle, openSession, permitted, ready } from './session';

const WRITE_MS = 10_000;
const READ_MS = 4_000;

export type BleSyncResult =
  | { ok: true; verified: boolean; slots: BleAnchorSlot[] }
  | { ok: false; reason: 'denied' | 'off' | 'refused' | 'mismatch' | 'failed'; detail?: string };

export async function readDeviceAnchorsBle(
  peripheralId: string,
  kind: 'beacon' | 'wifi',
): Promise<BleSyncResult> {
  try {
    if (!(await permitted())) return { ok: false, reason: 'denied' };
    const ble = await loadBle();
    if (!(await ready(ble))) return { ok: false, reason: 'off' };
    const key = kind === 'beacon' ? BLE_KEYS.beaconList : BLE_KEYS.homeWifi;
    const decode = kind === 'beacon' ? decodeBeaconListEntry : decodeHomeWifiEntry;
    const session = await openSession(ble, peripheralId);
    try {
      const frame = await session.read([key], READ_MS);
      const rows = answeredAll(frame, key) ?? [];
      const slots = rows.map(r => decode(r)).filter((x): x is BleAnchorSlot => Boolean(x && x.enabled));
      return { ok: true, verified: true, slots };
    } finally {
      await session.close().catch(() => undefined);
    }
  } catch (e) {
    return { ok: false, reason: 'failed', detail: e instanceof Error ? e.message : String(e) };
  }
}

export async function writeDeviceAnchorBle(
  peripheralId: string,
  kind: 'beacon' | 'wifi',
  slot: BleAnchorSlot,
): Promise<BleSyncResult> {
  try {
    if (!(await permitted())) return { ok: false, reason: 'denied' };
    const ble = await loadBle();
    if (!(await ready(ble))) return { ok: false, reason: 'off' };
    const key = kind === 'beacon' ? BLE_KEYS.beaconList : BLE_KEYS.homeWifi;
    const encode = kind === 'beacon' ? encodeBeaconListEntry : encodeHomeWifiEntry;
    const decode = kind === 'beacon' ? decodeBeaconListEntry : decodeHomeWifiEntry;
    const payload = encode(slot);
    const session = await openSession(ble, peripheralId);
    try {
      const reply = await session.send(sid => configWrite(key, payload, sid), WRITE_MS);
      if (!reply || !isAccepted(reply)) return { ok: false, reason: 'refused' };
      const check = await session.read([key], WRITE_MS);
      const rows = answeredAll(check, key) ?? [];
      const slots = rows.map(r => decode(r)).filter((x): x is BleAnchorSlot => Boolean(x && x.enabled));
      const matched = slot.enabled
        ? slots.some(s => s.index === slot.index && s.mac.toLowerCase() === slot.mac.toLowerCase())
        : !slots.some(s => s.index === slot.index && s.enabled);
      return matched ? { ok: true, verified: true, slots } : { ok: false, reason: 'mismatch' };
    } finally {
      await session.close().catch(() => undefined);
    }
  } catch (e) {
    return { ok: false, reason: 'failed', detail: e instanceof Error ? e.message : String(e) };
  }
}
