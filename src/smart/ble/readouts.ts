// What a device reports for the settings the server cannot drive yet. These are read-only: each decoder follows the
// value tables in EView General Function v2.32 (section 3.2) and returns null for a value it does not understand,
// so a device with a different layout shows "not reported" instead of a wrong number.
//
// Multi-byte values are little-endian. Only the facts in the protocol are decoded; nothing here is sent to a device.
import { isSafetyVariant, isSmartFakeVariant } from '@/config/variant';
import type { TileKey } from '../tiles';

/** What to show: a string key from smartStrings and its values. */
export type Summary = { text: string; values?: Record<string, string | number>; lines?: Summary[] };
export type Readout = { tile: TileKey; key: number; label: string; read: (value: readonly number[]) => Summary | null };

const le = (v: readonly number[], from = 0, bytes = 2) => v.slice(from, from + bytes).reduce((n, b, i) => n + b * 2 ** (8 * i), 0);
const onOff = (on: boolean) => (on ? 'sm_ro_in_on' : 'sm_ro_in_off');

/** Voice prompt volume (0x1C): one byte, 0 to 100. */
export const promptVolume = (v: readonly number[]): Summary | null => (v.length === 1 && v[0]! <= 100 ? { text: 'sm_ro_percent', values: { n: v[0]! } } : null);

/** A side button (0x20 to 0x22): two bytes. Feedback bits 0-1, time bits 2-8, task bits 9-12, trigger bit 13, enable bit 15. */
export function button(v: readonly number[], isSos: boolean): Summary | null {
  if (v.length !== 2) return null;
  const word = le(v);
  if (!(word & 0x8000)) return { text: 'sm_ro_button_off' };
  const task = (word >> 9) & 0x0f;
  const double = (word & 0x2000) !== 0;
  const tenths = (word >> 2) & 0x7f;
  const kind = task === 0 ? 'none' : task === 15 && isSos ? 'sos' : task >= 1 && task <= 10 ? 'dial' : null;
  if (!kind) return null;
  return { text: `sm_ro_btn_${kind}_${double ? 'double' : 'long'}`, values: { n: task, seconds: (tenths / 10).toFixed(1) } };
}

/** SOS option (0x32): talk time (s, 2 bytes), ring time (s), cycles (0 = until answered), optional cycle interval (s). */
export function sosOption(v: readonly number[]): Summary | null {
  if (v.length < 4) return null;
  return { text: 'sm_ro_sos', values: { talk: le(v, 0), ring: v[2]!, cycles: v[3] === 0 ? '∞' : v[3]! } };
}

/** Phone switches (0x33): 32 bits. Bits 0-6 rings before answering, 7 auto answer, 8 only listed callers, 9 button hang-up, 11 only listed SMS. */
export function phoneSwitches(v: readonly number[]): Summary | null {
  if (v.length < 4) return null;
  const word = le(v, 0, 4);
  return { text: 'sm_ro_phone', values: { rings: word & 0x7f, auto: onOff((word & 0x80) !== 0), callers: onOff((word & 0x100) !== 0), hangup: onOff((word & 0x200) !== 0), sms: onOff((word & 0x800) !== 0) } };
}

/** Continue Locate (0x45): interval (s, 10-600) and how long it runs (s, 60-1800). */
export function continuousLocate(v: readonly number[]): Summary | null {
  if (v.length < 4) return null;
  return { text: 'sm_ro_locate', values: { interval: le(v, 0), time: le(v, 2) } };
}

/** Heart rate (0x46) and SpO2 (0x7A) intervals: 32 bits, bit 31 enable, the rest seconds. */
export function measureInterval(v: readonly number[]): Summary | null {
  if (v.length < 4) return null;
  const word = le(v, 0, 4);
  const on = word >= 2 ** 31;
  const seconds = word % 2 ** 31;
  if (!on) return { text: 'sm_ro_disabled' };
  return seconds % 60 === 0 ? { text: 'sm_ro_every_min', values: { n: seconds / 60 } } : { text: 'sm_ro_every_sec', values: { n: seconds } };
}

/** Beacon scan time (0x70): seconds scanning, then seconds asleep. */
export function beaconScan(v: readonly number[]): Summary | null {
  if (v.length < 4) return null;
  return { text: 'sm_ro_beacon', values: { scan: le(v, 0), sleep: le(v, 2) } };
}

/** Name in SMS (0x31): bit 7 of the first byte is enable, the rest is the text. */
export function smsPrefix(v: readonly number[]): Summary | null {
  if (v.length < 1) return null;
  const text = v.slice(1).filter(b => b !== 0);
  if (!(v[0]! & 0x80)) return { text: 'sm_ro_off' };
  return text.length && text.every(b => b >= 32 && b < 127) ? { text: 'sm_ro_text', values: { text: String.fromCharCode(...text) } } : { text: 'sm_ro_on' };
}

/** Enable control (0x0F): 32 flags. `on` is whether the device counts it as switched on. Bit 22 (long SMS) is inverted: 1 means off. */
const FLAGS: { bit: number; label: string; inverted?: boolean }[] = [
  { bit: 0, label: 'sm_sw_led' },
  { bit: 1, label: 'sm_sw_beep' },
  { bit: 2, label: 'sm_sw_vibrator' },
  { bit: 3, label: 'sm_sw_lbs' },
  { bit: 4, label: 'sm_sw_wifi' },
  { bit: 5, label: 'sm_sw_speaker_sos' },
  { bit: 6, label: 'sm_sw_speaker_side' },
  { bit: 7, label: 'sm_sw_ble_long' },
  { bit: 8, label: 'sm_sw_ble' },
  { bit: 10, label: 'sm_sw_ble_always' },
  { bit: 14, label: 'sm_sw_home_beacon' },
  { bit: 17, label: 'sm_sw_home_wifi' },
  { bit: 22, label: 'sm_sw_long_sms', inverted: true },
  { bit: 31, label: 'sm_sw_agps' },
];

export function enableControl(v: readonly number[]): Summary | null {
  if (v.length < 4) return null;
  const word = le(v, 0, 4);
  const lines = FLAGS.map(({ bit, label, inverted }) => {
    const set = Math.floor(word / 2 ** bit) % 2 === 1;
    return { text: 'sm_ro_flag', values: { label, state: onOff(inverted ? !set : set) } };
  });
  return { text: 'sm_ro_flag', lines };
}

const BLOOD = ['O', 'B', 'A', 'AB'];

/** Medical ID (0x35, EV05/EV06/EV10 only): height cm, weight kg and blood type are in fixed places. The name and links are not shown. */
export function medicalId(v: readonly number[]): Summary | null {
  if (v.length < 8) return null;
  const height = v[3]!;
  const weight = v[4]!;
  const type = v[5]! & 0x0f;
  const blood = BLOOD[type] ? `${BLOOD[type]}${(v[5]! & 0x10) !== 0 ? '+' : '-'}` : '';
  const parts = [height >= 20 ? `${height} cm` : '', weight >= 20 ? `${weight} kg` : '', blood].filter(Boolean);
  return parts.length ? { text: 'sm_ro_text', values: { text: parts.join(', ') } } : { text: 'sm_ro_empty' };
}

/** The settings read over Bluetooth, grouped by the grid tile they belong to. */
export const READOUTS: readonly Readout[] = [
  { tile: 'switches', key: 15, label: 'sm_tile_switches', read: enableControl },
  { tile: 'sos', key: 50, label: 'sm_tile_sos', read: sosOption },
  { tile: 'phoneSwitches', key: 51, label: 'sm_tile_phoneSwitches', read: phoneSwitches },
  { tile: 'buttons', key: 32, label: 'sm_ro_sos_button', read: v => button(v, true) },
  { tile: 'buttons', key: 33, label: 'sm_ro_call1_button', read: v => button(v, false) },
  { tile: 'buttons', key: 34, label: 'sm_ro_call2_button', read: v => button(v, false) },
  { tile: 'volume', key: 28, label: 'sm_ro_prompt_volume', read: promptVolume },
  { tile: 'continueLocate', key: 69, label: 'sm_tile_continueLocate', read: continuousLocate },
  { tile: 'heartRate', key: 70, label: 'sm_tile_heartRate', read: measureInterval },
  { tile: 'spo2', key: 122, label: 'sm_tile_spo2', read: measureInterval },
  { tile: 'beacon', key: 112, label: 'sm_tile_beacon', read: beaconScan },
  { tile: 'nameInSms', key: 49, label: 'sm_tile_nameInSms', read: smsPrefix },
  { tile: 'medicalId', key: 53, label: 'sm_tile_medicalId', read: medicalId },
];

/** Tiles the server cannot drive but a device can show over Bluetooth. */
export const BLE_TILES: ReadonlySet<TileKey> = new Set(READOUTS.map(r => r.tile));

/** What the Bluetooth grid can do with a tile: change it (verified writes), only show it, or nothing (the tile is dimmed). */
export type BleSupport = 'write' | 'read';
export const BLE_SUPPORT: Partial<Record<TileKey, BleSupport>> = {
  ...Object.fromEntries(READOUTS.map(r => [r.tile, 'read' as const])),
  deviceInfo: 'read',
  internet: 'write',
  fall: 'write',
  volume: 'write',
};

/** Full BLE read/write mode is enabled for `smart-fake` and `safety` (Navi Safety). */
export const hasFullBle = (): boolean => isSmartFakeVariant() || isSafetyVariant();

/** Effective BLE support for a tile: full BLE enables all tiles; prod `smart` keeps only verified `BLE_SUPPORT`. */
export const bleSupportFor = (tile: TileKey): BleSupport | undefined =>
  hasFullBle() ? (tile === 'deviceInfo' ? 'read' : 'write') : BLE_SUPPORT[tile];

/** Turns a summary into text. Values that are themselves string keys (on/off) are translated first. */
export function renderSummary(t: (key: string, values?: Record<string, string | number>) => string, summary: Summary): string {
  if (summary.lines) return summary.lines.map(line => renderSummary(t, line)).join('\n');
  const values = Object.fromEntries(Object.entries(summary.values ?? {}).map(([k, v]) => [k, typeof v === 'string' && v.startsWith('sm_') ? t(v) : v]));
  return t(summary.text, values);
}
