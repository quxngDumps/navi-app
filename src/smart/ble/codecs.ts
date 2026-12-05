// Binary codecs for every EView General Function v2.32 configuration key used over Bluetooth in NaviCare Smart Fake.
// All multi-byte integers are little-endian. Bitfields use unsigned math so bit 31 never overflows to negative.
// Every encoder preserves unknown/reserved bits from the device's previously reported raw value whenever `base` is passed.

export const BLE_KEYS = {
  model: 0x01,
  firmware: 0x02,
  imei: 0x03,
  iccid: 0x04,
  mac: 0x05,
  runTime: 0x07,
  workingMode: 0x0a,
  alarmClock: 0x0b,
  dnd: 0x0c,
  smsPassword: 0x0d,
  timezone: 0x0e,
  switches: 0x0f,
  ringtone: 0x10,
  mic: 0x11,
  speaker: 0x12,
  battery: 0x14,
  promptVolume: 0x1c,
  sosButton: 0x20,
  call1Button: 0x21,
  call2Button: 0x22,
  contacts: 0x30,
  smsPrefix: 0x31,
  sosOption: 0x32,
  phoneSwitches: 0x33,
  contacts2: 0x34,
  medicalId: 0x35,
  apn: 0x40,
  apnUser: 0x41,
  apnPass: 0x42,
  server: 0x43,
  timeIntervals: 0x44,
  continueLocate: 0x45,
  heartRate: 0x46,
  powerAlert: 0x50,
  motionAlert: 0x52,
  noMotionAlert: 0x53,
  overspeed: 0x54,
  tiltAlert: 0x55,
  fallAlert: 0x56,
  welfare: 0x57,
  homeWifi: 0x62,
  beaconScan: 0x70,
  beaconModeTime: 0x71,
  beaconUuid: 0x72,
  beaconList: 0x73,
  spo2: 0x7a,
} as const;

export const MULTI_SLOT_KEYS: ReadonlySet<number> = new Set([
  BLE_KEYS.contacts,
  BLE_KEYS.contacts2,
  BLE_KEYS.alarmClock,
  BLE_KEYS.homeWifi,
  BLE_KEYS.beaconList,
]);

// ---------- low-level byte helpers ----------

export const readU16 = (v: readonly number[], at = 0): number => (v[at]! | (v[at + 1]! << 8)) >>> 0;
export const readU24 = (v: readonly number[], at = 0): number => (v[at]! | (v[at + 1]! << 8) | (v[at + 2]! << 16)) >>> 0;
export const readU32 = (v: readonly number[], at = 0): number =>
  ((v[at]! | (v[at + 1]! << 8) | (v[at + 2]! << 16) | (v[at + 3]! << 24)) >>> 0);
export const readI32 = (v: readonly number[], at = 0): number =>
  (v[at]! | (v[at + 1]! << 8) | (v[at + 2]! << 16) | (v[at + 3]! << 24)) | 0;

export const writeU16 = (n: number): number[] => [n & 0xff, (n >>> 8) & 0xff];
export const writeU24 = (n: number): number[] => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff];
export const writeU32 = (n: number): number[] => {
  const u = n >>> 0;
  return [u & 0xff, (u >>> 8) & 0xff, (u >>> 16) & 0xff, (u >>> 24) & 0xff];
};
export const writeI32 = (n: number): number[] => writeU32(n | 0);

const getBit = (word: number, bit: number): boolean => ((word >>> bit) & 1) === 1;
const setBit = (word: number, bit: number, on: boolean): number =>
  (on ? (word | (1 << bit)) : (word & ~(1 << bit))) >>> 0;

export const sameBytes = (a: readonly number[] | null | undefined, b: readonly number[]): boolean =>
  !!a && a.length === b.length && a.every((x, i) => x === b[i]);

/** Pure JS UTF-8 encode (no runtime dependency on TextEncoder). */
export function utf8Encode(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  return out;
}

/** Pure JS UTF-8 decode, trimming trailing NUL bytes. */
export function utf8Decode(bytes: readonly number[]): string {
  let end = bytes.length;
  while (end > 0 && bytes[end - 1] === 0) end--;
  let out = '';
  let i = 0;
  while (i < end) {
    const b0 = bytes[i++]!;
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0 && i < end) {
      const b1 = bytes[i++]!;
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < end) {
      const b1 = bytes[i++]!;
      const b2 = bytes[i++]!;
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < end) {
      const b1 = bytes[i++]!;
      const b2 = bytes[i++]!;
      const b3 = bytes[i++]!;
      const cp = (((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)) - 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out;
}

export function asciiBytes(text: string): number[] {
  return [...text].map(c => c.charCodeAt(0));
}

export function decodeAscii(v: readonly number[] | null | undefined): string {
  if (!v) return '';
  const clean = v.filter(b => b !== 0);
  if (!clean.every(b => b >= 32 && b < 127)) return '';
  return String.fromCharCode(...clean);
}

export function formatMac(bytes: readonly number[]): string {
  if (bytes.length < 6) return '';
  return bytes.slice(0, 6).map(b => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
}

export function parseMac(text: string): number[] | null {
  const hex = text.trim().replace(/[:-]/g, '');
  if (!/^[0-9a-fA-F]{12}$/.test(hex)) return null;
  const out: number[] = [];
  for (let i = 0; i < 12; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return out;
}

export function formatRunTime(v: readonly number[]): string | null {
  if (v.length < 4) return null;
  const total = readU32(v, 0);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function decodeBatteryInfo(v: readonly number[]): { level: number; mv: number } | null {
  if (v.length < 3 || v[0]! > 100) return null;
  return { level: v[0]!, mv: readU16(v, 1) };
}

// ---------- 0x0A Working Mode ----------

export type BleWorkingMode = { mode: number; workTime: number };

export function decodeWorkingMode(v: readonly number[] | null | undefined): BleWorkingMode | null {
  if (!v || v.length < 4) return null;
  const mode = v[3]!;
  if (mode < 1 || mode > 6) return null;
  return { workTime: readU24(v, 0), mode };
}

export function encodeWorkingMode(m: BleWorkingMode): number[] {
  if (!Number.isInteger(m.mode) || m.mode < 1 || m.mode > 6) throw new Error('Mode must be 1 to 6');
  const t = Math.max(0, Math.min(604800, Math.round(m.workTime)));
  return [...writeU24(t), m.mode];
}

// ---------- 0x44 Time Intervals (Heartbeat + Auto Upload + Lazy) ----------

export type BleTimeIntervals = { heartbeatOn: boolean; heartbeatSec: number; movingSec: number; stillSec: number };

export function decodeTimeIntervals(v: readonly number[] | null | undefined): BleTimeIntervals | null {
  if (!v || v.length < 12) return null;
  const hb = readU32(v, 0);
  return {
    heartbeatOn: getBit(hb, 31),
    heartbeatSec: (hb & 0x7fffffff) >>> 0,
    movingSec: readU32(v, 4),
    stillSec: readU32(v, 8),
  };
}

export function encodeTimeIntervals(t: BleTimeIntervals): number[] {
  const hb = ((t.heartbeatOn ? 0x80000000 : 0) | (Math.max(60, Math.min(86400, Math.round(t.heartbeatSec))) & 0x7fffffff)) >>> 0;
  const moving = Math.max(10, Math.min(86400, Math.round(t.movingSec)));
  const still = Math.max(300, Math.min(86400, Math.round(t.stillSec)));
  return [...writeU32(hb), ...writeU32(moving), ...writeU32(still)];
}

// ---------- 0x0B Alarm Clock (multi-slot 0..3) ----------

export type BleAlarmClock = {
  index: number; // 0..3
  on: boolean;
  hour: number; // 0..23
  minute: number; // 0..59
  days: number; // bit 0 Mon .. bit 6 Sun
  seconds: number; // 1..120
  ring: number; // 1..3
  medicine: boolean;
  label: string;
};

export function decodeAlarmClock(v: readonly number[]): BleAlarmClock | null {
  if (v.length < 6) return null;
  const head = v[0]!;
  const index = head & 0x3f;
  if (index > 3 || v[1]! > 23 || v[2]! > 59) return null;
  return {
    index,
    on: (head & 0x80) !== 0,
    medicine: (head & 0x40) !== 0,
    hour: v[1]!,
    minute: v[2]!,
    days: v[3]! & 0x7f,
    seconds: Math.max(1, Math.min(120, v[4]! || 30)),
    ring: Math.max(1, Math.min(3, v[5]! || 1)),
    label: v.length > 6 ? utf8Decode(v.slice(6)) : '',
  };
}

export function encodeAlarmClock(c: BleAlarmClock, base?: readonly number[]): number[] {
  if (c.index < 0 || c.index > 3) throw new Error('Alarm index must be 0 to 3');
  const head = (c.on ? 0x80 : 0) | (c.medicine ? 0x40 : 0) | (c.index & 0x3f);
  const out = [
    head,
    Math.max(0, Math.min(23, Math.round(c.hour))),
    Math.max(0, Math.min(59, Math.round(c.minute))),
    c.days & 0x7f,
    Math.max(1, Math.min(120, Math.round(c.seconds))),
    Math.max(1, Math.min(3, Math.round(c.ring))),
  ];
  const labelBytes = c.label ? utf8Encode(c.label).slice(0, 32) : base && base.length > 6 ? [...base.slice(6)] : [];
  return labelBytes.length ? [...out, ...labelBytes] : out;
}

// ---------- 0x0C Do Not Disturb ----------

export type BleDnd = { on: boolean; startHour: number; startMinute: number; endHour: number; endMinute: number };

export function decodeDnd(v: readonly number[] | null | undefined): BleDnd | null {
  if (!v || v.length < 5) return null;
  if (v[1]! > 23 || v[2]! > 59 || v[3]! > 23 || v[4]! > 59) return null;
  return { on: (v[0]! & 0x80) !== 0, startHour: v[1]!, startMinute: v[2]!, endHour: v[3]!, endMinute: v[4]! };
}

export function encodeDnd(d: BleDnd, base?: readonly number[]): number[] {
  const flag = ((base?.[0] ?? 0) & 0x7f) | (d.on ? 0x80 : 0);
  return [flag, d.startHour, d.startMinute, d.endHour, d.endMinute];
}

// ---------- 0x0D SMS Password ----------

export type BleSmsPassword = { on: boolean; code: string };

export function decodeSmsPassword(v: readonly number[] | null | undefined): BleSmsPassword | null {
  if (!v || v.length < 4) return null;
  const word = readU32(v, 0);
  const num = (word & 0x7fffffff) >>> 0;
  if (num > 999999) return null;
  return { on: getBit(word, 31), code: String(num) };
}

export function encodeSmsPassword(p: BleSmsPassword): number[] {
  if (!/^\d{1,6}$/.test(p.code)) throw new Error('Password must be 1 to 6 digits');
  const num = Number(p.code);
  const word = ((p.on ? 0x80000000 : 0) | (num & 0x7fffffff)) >>> 0;
  return writeU32(word);
}

// ---------- 0x0E Timezone ----------

export function decodeTimezone(v: readonly number[] | null | undefined): number | null {
  if (!v || v.length < 1) return null;
  const signed = v[0]! > 127 ? v[0]! - 256 : v[0]!;
  if (signed < -48 || signed > 56) return null;
  return signed * 15;
}

export function encodeTimezone(minutes: number): number[] {
  const quarters = Math.round(minutes / 15);
  if (quarters < -48 || quarters > 56) throw new Error('Timezone must be between UTC-12:00 and UTC+14:00');
  return [quarters < 0 ? 256 + quarters : quarters];
}

// ---------- 0x0F Function Switches (Enable Control) ----------

export type SwitchDef = { bit: number; key: string; label: string; inverted?: boolean };

export const BLE_SWITCH_DEFS: readonly SwitchDef[] = [
  { bit: 4, key: 'wifi', label: 'sm_sw_wifi' },
  { bit: 17, key: 'homeWifi', label: 'sm_sw_home_wifi' },
  { bit: 14, key: 'homeBeacon', label: 'sm_sw_home_beacon' },
  { bit: 3, key: 'lbs', label: 'sm_sw_lbs' },
  { bit: 8, key: 'ble', label: 'sm_sw_ble' },
  { bit: 7, key: 'bleLong', label: 'sm_sw_ble_long' },
  { bit: 10, key: 'bleAlways', label: 'sm_sw_ble_always' },
  { bit: 11, key: 'gps', label: 'sm_sw_gps' },
  { bit: 0, key: 'led', label: 'sm_sw_led' },
  { bit: 1, key: 'beep', label: 'sm_sw_beep' },
  { bit: 2, key: 'vibrator', label: 'sm_sw_vibrator' },
  { bit: 5, key: 'speakerSos', label: 'sm_sw_speaker_sos' },
  { bit: 6, key: 'speakerSide', label: 'sm_sw_speaker_side' },
  { bit: 22, key: 'longSms', label: 'sm_sw_long_sms', inverted: true },
  { bit: 31, key: 'agps', label: 'sm_sw_agps' },
];

export function decodeEnableSwitches(v: readonly number[] | null | undefined): Record<string, boolean> | null {
  if (!v || v.length < 4) return null;
  const word = readU32(v, 0);
  const out: Record<string, boolean> = {};
  for (const s of BLE_SWITCH_DEFS) {
    const bitOn = getBit(word, s.bit);
    out[s.key] = s.inverted ? !bitOn : bitOn;
  }
  return out;
}

export function encodeEnableSwitches(state: Record<string, boolean>, base: readonly number[]): number[] {
  let word = base.length >= 4 ? readU32(base, 0) : 0;
  for (const s of BLE_SWITCH_DEFS) {
    if (state[s.key] === undefined) continue;
    const rawBit = s.inverted ? !state[s.key] : !!state[s.key];
    word = setBit(word, s.bit, rawBit);
  }
  return writeU32(word);
}

// ---------- 0x10 / 0x11 / 0x12 / 0x1C Volume ----------

export const decodeByteRange = (v: readonly number[] | null | undefined, max: number): number | null =>
  v && v.length === 1 && v[0]! <= max ? v[0]! : null;

export function encodeByteRange(n: number, max: number): number[] {
  if (!Number.isInteger(n) || n < 0 || n > max) throw new Error(`Value must be 0 to ${max}`);
  return [n];
}

// ---------- 0x20 / 0x21 / 0x22 Side & SOS Buttons ----------

export type BleButton = {
  on: boolean;
  doublePress: boolean;
  task: number; // 0 = none, 1..10 = dial slot, 15 = SOS (SOS button only)
  tenths: number; // 0.1s units: long press 10..100, double press 1..20
  feedback: number; // 0 none, 1 vibrate, 2 voice, 3 both
};

export function decodeButtonConfig(v: readonly number[] | null | undefined, isSos: boolean): BleButton | null {
  if (!v || v.length !== 2) return null;
  const word = readU16(v, 0);
  const task = (word >> 9) & 0x0f;
  if (task > 10 && !(isSos && task === 15)) return null;
  return {
    on: (word & 0x8000) !== 0,
    doublePress: (word & 0x2000) !== 0,
    task,
    tenths: (word >> 2) & 0x7f,
    feedback: word & 0x03,
  };
}

export function encodeButtonConfig(b: BleButton, isSos: boolean, base?: readonly number[]): number[] {
  if (b.task < 0 || (b.task > 10 && !(isSos && b.task === 15))) throw new Error('Invalid button task');
  const minT = b.doublePress ? 1 : 10;
  const maxT = b.doublePress ? 20 : 100;
  const tenths = Math.max(minT, Math.min(maxT, Math.round(b.tenths)));
  const reserved = base && base.length === 2 ? readU16(base, 0) & 0x4000 : 0;
  const word =
    (b.on ? 0x8000 : 0) |
    reserved |
    (b.doublePress ? 0x2000 : 0) |
    ((b.task & 0x0f) << 9) |
    ((tenths & 0x7f) << 2) |
    (b.feedback & 0x03);
  return writeU16(word);
}

// ---------- 0x30 / 0x34 Authorized Contacts ----------

export type BleContact = {
  slot: number; // 1..10
  enabled: boolean;
  sms: boolean;
  call: boolean;
  noSim: boolean;
  number: string;
  name: string;
  photo: number[];
};

export function decodeContact30(v: readonly number[]): BleContact | null {
  if (v.length < 1) return null;
  const flag = v[0]!;
  const idx = flag & 0x0f;
  if (idx > 9) return null;
  return {
    slot: idx + 1,
    enabled: (flag & 0x80) !== 0,
    sms: (flag & 0x40) !== 0,
    call: (flag & 0x20) !== 0,
    noSim: (flag & 0x10) !== 0,
    number: decodeAscii(v.slice(1)),
    name: '',
    photo: [],
  };
}

export function encodeContact30(c: Pick<BleContact, 'slot' | 'enabled' | 'sms' | 'call' | 'noSim' | 'number'>): number[] {
  if (c.slot < 1 || c.slot > 10) throw new Error('Contact slot must be 1 to 10');
  const clean = c.number.trim();
  if (clean && !/^\+?[0-9]{1,19}$/.test(clean)) throw new Error('Invalid phone number');
  const flag =
    (c.enabled && clean ? 0x80 : 0) |
    (c.sms && clean ? 0x40 : 0) |
    (c.call && clean ? 0x20 : 0) |
    (c.noSim && clean ? 0x10 : 0) |
    ((c.slot - 1) & 0x0f);
  return clean ? [flag, ...asciiBytes(clean)] : [flag];
}

export function decodeContact34(v: readonly number[]): BleContact | null {
  if (v.length < 2) return null;
  const flag = v[0]!;
  const idx = flag & 0x0f;
  if (idx > 9) return null;
  const numLen = v[1]!;
  const numEnd = 2 + numLen;
  if (numEnd > v.length) return null;
  const number = decodeAscii(v.slice(2, numEnd));
  let name = '';
  let photo: number[] = [];
  if (numEnd < v.length) {
    const nameLen = v[numEnd]!;
    const nameEnd = numEnd + 1 + nameLen;
    if (nameEnd <= v.length) {
      name = utf8Decode(v.slice(numEnd + 1, nameEnd));
      if (nameEnd < v.length) {
        const photoLen = v[nameEnd]!;
        const photoEnd = nameEnd + 1 + photoLen;
        if (photoEnd <= v.length) photo = [...v.slice(nameEnd + 1, photoEnd)];
      }
    }
  }
  return {
    slot: idx + 1,
    enabled: (flag & 0x80) !== 0,
    sms: (flag & 0x40) !== 0,
    call: (flag & 0x20) !== 0,
    noSim: (flag & 0x10) !== 0,
    number,
    name,
    photo,
  };
}

export function encodeContact34(c: BleContact): number[] {
  if (c.slot < 1 || c.slot > 10) throw new Error('Contact slot must be 1 to 10');
  const clean = c.number.trim();
  if (clean && !/^\+?[0-9]{1,19}$/.test(clean)) throw new Error('Invalid phone number');
  const flag =
    (c.enabled && clean ? 0x80 : 0) |
    (c.sms && clean ? 0x40 : 0) |
    (c.call && clean ? 0x20 : 0) |
    (c.noSim && clean ? 0x10 : 0) |
    ((c.slot - 1) & 0x0f);
  if (!clean) return [flag, 0, 0, 0];
  const numBytes = asciiBytes(clean);
  const nameBytes = utf8Encode(c.name.trim()).slice(0, 35);
  return [flag, numBytes.length, ...numBytes, nameBytes.length, ...nameBytes, c.photo.length, ...c.photo];
}

// ---------- 0x31 Name in SMS ----------

export type BleSmsPrefix = { on: boolean; text: string };

export function decodeSmsPrefixConfig(v: readonly number[] | null | undefined): BleSmsPrefix | null {
  if (!v || v.length < 1) return null;
  return { on: (v[0]! & 0x80) !== 0, text: decodeAscii(v.slice(1)) };
}

export function encodeSmsPrefixConfig(p: BleSmsPrefix, base?: readonly number[]): number[] {
  const clean = p.text.trim();
  if (clean.length > 19 || ![...clean].every(ch => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) < 127)) {
    throw new Error('SMS prefix must be ASCII and at most 19 characters');
  }
  const flag = ((base?.[0] ?? 0) & 0x7f) | (p.on ? 0x80 : 0);
  return [flag, ...asciiBytes(clean)];
}

// ---------- 0x32 SOS Option ----------

export type BleSosOption = { talk: number; ring: number; cycles: number; cycleInterval: number | null };

export function decodeSosOptionConfig(v: readonly number[] | null | undefined): BleSosOption | null {
  if (!v || v.length < 4) return null;
  return {
    talk: readU16(v, 0),
    ring: v[2]!,
    cycles: v[3]!,
    cycleInterval: v.length >= 6 ? readU16(v, 4) : null,
  };
}

export function encodeSosOptionConfig(s: BleSosOption, base?: readonly number[]): number[] {
  const talk = Math.max(0, Math.min(65535, Math.round(s.talk)));
  const ring = Math.max(1, Math.min(60, Math.round(s.ring)));
  const cycles = Math.max(0, Math.min(10, Math.round(s.cycles)));
  const head = [...writeU16(talk), ring, cycles];
  if (s.cycleInterval !== null) {
    const ci = Math.max(0, Math.min(600, Math.round(s.cycleInterval)));
    const tail = base && base.length > 6 ? [...base.slice(6)] : [];
    return [...head, ...writeU16(ci), ...tail];
  }
  return head;
}

// ---------- 0x33 Phone Switches ----------

export type BlePhoneSwitches = {
  rings: number; // 0..10
  autoAnswer: boolean;
  callWhitelist: boolean;
  buttonHangup: boolean;
  smsWhitelist: boolean;
  incomingRing: boolean;
  incomingVibrate: boolean;
};

export function decodePhoneSwitchesConfig(v: readonly number[] | null | undefined): BlePhoneSwitches | null {
  if (!v || v.length < 4) return null;
  const word = readU32(v, 0);
  return {
    rings: Math.min(10, word & 0x7f),
    autoAnswer: getBit(word, 7),
    callWhitelist: getBit(word, 8),
    buttonHangup: getBit(word, 9),
    smsWhitelist: getBit(word, 11),
    incomingRing: getBit(word, 16),
    incomingVibrate: getBit(word, 17),
  };
}

export function encodePhoneSwitchesConfig(p: BlePhoneSwitches, base?: readonly number[]): number[] {
  let word = base && base.length >= 4 ? readU32(base, 0) : 0;
  word = ((word & ~0x7f) | (Math.max(0, Math.min(10, Math.round(p.rings))) & 0x7f)) >>> 0;
  word = setBit(word, 7, p.autoAnswer);
  word = setBit(word, 8, p.callWhitelist);
  word = setBit(word, 9, p.buttonHangup);
  word = setBit(word, 11, p.smsWhitelist);
  word = setBit(word, 16, p.incomingRing);
  word = setBit(word, 17, p.incomingVibrate);
  return writeU32(word);
}

// ---------- 0x35 Medical ID (EV05/EV06/EV10) ----------

export type BleMedicalId = {
  name: string;
  height: number; // 0 = unset, or 20..255
  weight: number; // 0 = unset, or 20..255
  bloodType: number; // 0 O, 1 B, 2 A, 3 AB, 15 empty
  rhPositive: boolean;
  gender: number; // 0 male, 1 female, 2 empty
  birthday: number; // UTC unix timestamp (seconds), 0 = unset
  url: number[];
  headUrl: number[];
};

export function decodeMedicalIdConfig(v: readonly number[] | null | undefined): BleMedicalId | null {
  if (!v || v.length < 10) return null;
  const nameLen = v[0]!;
  const urlLen = v[1]!;
  const headLen = v[2]!;
  const height = v[3]!;
  const weight = v[4]!;
  const bg = v[5]!;
  const birthday = readU32(v, 6);
  const nameEnd = Math.min(v.length, 10 + nameLen);
  const urlEnd = Math.min(v.length, nameEnd + urlLen);
  const headEnd = Math.min(v.length, urlEnd + headLen);
  return {
    name: utf8Decode(v.slice(10, nameEnd)),
    height,
    weight,
    bloodType: bg & 0x0f,
    rhPositive: (bg & 0x10) !== 0,
    gender: (bg >> 6) & 0x03,
    birthday,
    url: [...v.slice(nameEnd, urlEnd)],
    headUrl: [...v.slice(urlEnd, headEnd)],
  };
}

export function encodeMedicalIdConfig(m: BleMedicalId, base?: readonly number[]): number[] {
  const nameBytes = utf8Encode(m.name.trim()).slice(0, 31);
  const height = m.height === 0 ? 0 : Math.max(20, Math.min(255, Math.round(m.height)));
  const weight = m.weight === 0 ? 0 : Math.max(20, Math.min(255, Math.round(m.weight)));
  const reserved = base && base.length > 5 ? base[5]! & 0x20 : 0;
  const bg = ((m.gender & 0x03) << 6) | reserved | (m.rhPositive ? 0x10 : 0) | (m.bloodType & 0x0f);
  return [nameBytes.length, m.url.length, m.headUrl.length, height, weight, bg, ...writeU32(m.birthday), ...nameBytes, ...m.url, ...m.headUrl];
}

// ---------- 0x40 / 0x41 / 0x42 APN ----------

export function encodeAsciiConfig(text: string, maxLen: number): number[] {
  const clean = text.trim();
  if (clean.length > maxLen || ![...clean].every(ch => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) < 127)) {
    throw new Error(`Value must be ASCII and at most ${maxLen} characters`);
  }
  return asciiBytes(clean);
}

// ---------- 0x45 Continue Locate ----------

export type BleContinueLocate = { interval: number; time: number };

export function decodeContinueLocateConfig(v: readonly number[] | null | undefined): BleContinueLocate | null {
  if (!v || v.length < 4) return null;
  return { interval: readU16(v, 0), time: readU16(v, 2) };
}

export function encodeContinueLocateConfig(c: BleContinueLocate): number[] {
  const interval = Math.max(10, Math.min(600, Math.round(c.interval)));
  const time = Math.max(60, Math.min(1800, Math.round(c.time)));
  return [...writeU16(interval), ...writeU16(time)];
}

// ---------- 0x46 Heart Rate & 0x7A SpO2 ----------

export type BleMeasureInterval = { on: boolean; seconds: number };

export function decodeMeasureIntervalConfig(v: readonly number[] | null | undefined): BleMeasureInterval | null {
  if (!v || v.length < 4) return null;
  const word = readU32(v, 0);
  return { on: getBit(word, 31), seconds: Math.max(60, Math.min(86400, (word & 0x7fffffff) >>> 0 || 600)) };
}

export function encodeMeasureIntervalConfig(m: BleMeasureInterval): number[] {
  const sec = Math.max(60, Math.min(86400, Math.round(m.seconds)));
  const word = ((m.on ? 0x80000000 : 0) | (sec & 0x7fffffff)) >>> 0;
  return writeU32(word);
}

// ---------- 0x50 Power / Low Battery Alert ----------

export type BlePowerAlert = {
  lowThreshold: number; // 10..50
  voiceThreshold: number; // 10..50
  lowAlert: boolean;
  voicePrompt: boolean;
  powerOnAlert: boolean;
  powerOffAlert: boolean;
  powerOnSms: boolean;
  powerOffSms: boolean;
};

export function decodePowerAlert(v: readonly number[] | null | undefined): BlePowerAlert | null {
  if (!v || v.length < 4) return null;
  const word = readU32(v, 0);
  return {
    lowThreshold: Math.max(10, Math.min(50, v[0]! || 15)),
    voiceThreshold: Math.max(10, Math.min(50, v[1]! || 20)),
    powerOnSms: getBit(word, 26),
    powerOffSms: getBit(word, 27),
    voicePrompt: getBit(word, 28),
    lowAlert: getBit(word, 29),
    powerOnAlert: getBit(word, 30),
    powerOffAlert: getBit(word, 31),
  };
}

export function encodePowerAlert(p: BlePowerAlert, base?: readonly number[]): number[] {
  let word = base && base.length >= 4 ? readU32(base, 0) : 0;
  const low = Math.max(10, Math.min(50, Math.round(p.lowThreshold)));
  const voice = Math.max(10, Math.min(50, Math.round(p.voiceThreshold)));
  word = ((word & 0xffff0000) | (voice << 8) | low) >>> 0;
  word = setBit(word, 26, p.powerOnSms);
  word = setBit(word, 27, p.powerOffSms);
  word = setBit(word, 28, p.voicePrompt);
  word = setBit(word, 29, p.lowAlert);
  word = setBit(word, 30, p.powerOnAlert);
  word = setBit(word, 31, p.powerOffAlert);
  return writeU32(word);
}

// ---------- 0x52 Motion, 0x53 No-Motion, 0x55 Tilt ----------

export type BleMotionAlert = { on: boolean; dial: boolean; cooldown: number; active: number };

export function decodeMotionAlert(v: readonly number[] | null | undefined): BleMotionAlert | null {
  if (!v || v.length < 4) return null;
  const word = readU32(v, 0);
  return {
    cooldown: Math.max(60, Math.min(36000, word & 0xffff || 120)),
    active: Math.max(1, Math.min(60, ((word >>> 16) & 0x3fff) || 3)),
    dial: getBit(word, 30),
    on: getBit(word, 31),
  };
}

export function encodeMotionAlert(m: BleMotionAlert): number[] {
  const cooldown = Math.max(60, Math.min(36000, Math.round(m.cooldown)));
  const active = Math.max(1, Math.min(60, Math.round(m.active)));
  const word = ((m.on ? 0x80000000 : 0) | (m.dial ? 0x40000000 : 0) | ((active & 0x3fff) << 16) | (cooldown & 0xffff)) >>> 0;
  return writeU32(word);
}

export type BleNoMotionAlert = { on: boolean; dial: boolean; seconds: number };

export function decodeNoMotionAlert(v: readonly number[] | null | undefined): BleNoMotionAlert | null {
  if (!v || v.length < 4) return null;
  const word = readU32(v, 0);
  return {
    seconds: Math.max(60, Math.min(36000, (word & 0x3fffffff) || 300)),
    dial: getBit(word, 30),
    on: getBit(word, 31),
  };
}

export function encodeNoMotionAlert(m: BleNoMotionAlert): number[] {
  const sec = Math.max(60, Math.min(36000, Math.round(m.seconds)));
  const word = ((m.on ? 0x80000000 : 0) | (m.dial ? 0x40000000 : 0) | (sec & 0x3fffffff)) >>> 0;
  return writeU32(word);
}

export type BleTiltAlert = { on: boolean; dial: boolean; seconds: number; angle: number };

export function decodeTiltAlert(v: readonly number[] | null | undefined): BleTiltAlert | null {
  if (!v || v.length < 4) return null;
  const word = readU32(v, 0);
  return {
    seconds: Math.max(10, Math.min(180, (word & 0xffff) || 30)),
    angle: Math.max(30, Math.min(90, ((word >>> 16) & 0xff) || 45)),
    dial: getBit(word, 30),
    on: getBit(word, 31),
  };
}

export function encodeTiltAlert(t: BleTiltAlert, base?: readonly number[]): number[] {
  const reserved = base && base.length >= 4 ? (readU32(base, 0) & 0x3f000000) >>> 0 : 0;
  const sec = Math.max(10, Math.min(180, Math.round(t.seconds)));
  const angle = Math.max(30, Math.min(90, Math.round(t.angle)));
  const word = ((t.on ? 0x80000000 : 0) | (t.dial ? 0x40000000 : 0) | reserved | ((angle & 0xff) << 16) | (sec & 0xffff)) >>> 0;
  return writeU32(word);
}

// ---------- 0x54 Overspeed ----------

export type BleOverspeed = { on: boolean; kmh: number };

export function decodeOverspeed(v: readonly number[] | null | undefined): BleOverspeed | null {
  if (!v || v.length < 2) return null;
  const word = readU16(v, 0);
  return { on: (word & 0x8000) !== 0, kmh: Math.max(20, Math.min(400, (word & 0x7fff) || 80)) };
}

export function encodeOverspeed(o: BleOverspeed): number[] {
  const kmh = Math.max(20, Math.min(400, Math.round(o.kmh)));
  return writeU16((o.on ? 0x8000 : 0) | (kmh & 0x7fff));
}

// ---------- 0x57 Welfare Check ----------

export type BleWelfare = { on: boolean; intervalSec: number; warningSec: number | null; call: boolean | null };

export function decodeWelfare(v: readonly number[] | null | undefined): BleWelfare | null {
  if (!v || v.length < 4) return null;
  const first = readU32(v, 0);
  const second = v.length >= 8 ? readU32(v, 4) : null;
  return {
    on: getBit(first, 31),
    intervalSec: Math.max(600, Math.min(360000, ((first & 0x7fffffff) >>> 0) || 3600)),
    warningSec: second !== null ? Math.max(120, Math.min(600, ((second & 0x7fffffff) >>> 0) || 300)) : null,
    call: second !== null ? getBit(second, 31) : null,
  };
}

export function encodeWelfare(w: BleWelfare): number[] {
  const interval = Math.max(600, Math.min(360000, Math.round(w.intervalSec)));
  const first = ((w.on ? 0x80000000 : 0) | (interval & 0x7fffffff)) >>> 0;
  if (w.warningSec !== null) {
    const warn = Math.max(120, Math.min(600, Math.round(w.warningSec)));
    if (w.on && interval - warn < 120) throw new Error('Warning must end at least 120 seconds before next check');
    const second = ((w.call ? 0x80000000 : 0) | (warn & 0x7fffffff)) >>> 0;
    return [...writeU32(first), ...writeU32(second)];
  }
  return writeU32(first);
}

// ---------- 0x62 Home Wi-Fi Whitelist & 0x73 Beacon Location List ----------

export type BleLocationItem = {
  index: number;
  enabled: boolean;
  mac: string;
  lat: number;
  lon: number;
  description: string;
};

export function decodeLocationItem(v: readonly number[]): BleLocationItem | null {
  if (v.length < 15) return null;
  const flag = v[0]!;
  return {
    index: flag & 0x7f,
    enabled: (flag & 0x80) !== 0,
    mac: formatMac(v.slice(1, 7)),
    lat: readI32(v, 7) / 1e7,
    lon: readI32(v, 11) / 1e7,
    description: utf8Decode(v.slice(15)),
  };
}

export function encodeLocationItem(item: BleLocationItem, maxIndex: number): number[] {
  if (item.index < 0 || item.index > maxIndex) throw new Error(`Index must be 0 to ${maxIndex}`);
  const macBytes = parseMac(item.mac);
  if (!macBytes) throw new Error('Invalid MAC address');
  const desc = utf8Encode(item.description.trim()).slice(0, 15);
  return [
    (item.enabled ? 0x80 : 0) | (item.index & 0x7f),
    ...macBytes,
    ...writeI32(Math.round(item.lat * 1e7)),
    ...writeI32(Math.round(item.lon * 1e7)),
    ...desc,
    0,
  ];
}

// ---------- 0x70 / 0x71 / 0x72 Beacon Settings ----------

export type BleBeaconScan = { scan: number; sleep: number };

export function decodeBeaconScanConfig(v: readonly number[] | null | undefined): BleBeaconScan | null {
  if (!v || v.length < 4) return null;
  return { scan: readU16(v, 0), sleep: readU16(v, 2) };
}

export function encodeBeaconScanConfig(b: BleBeaconScan): number[] {
  return [...writeU16(Math.max(1, Math.min(300, Math.round(b.scan)))), ...writeU16(Math.max(1, Math.min(3600, Math.round(b.sleep))))];
}

export function decodeBeaconModeTime(v: readonly number[] | null | undefined): number | null {
  if (!v || v.length < 2) return null;
  return readU16(v, 0);
}

export function encodeBeaconModeTime(seconds: number): number[] {
  return writeU16(Math.max(1, Math.min(300, Math.round(seconds))));
}

export type BleBeaconUuid = { on: boolean; companyId: number; uuid: string; major: number | null; minor: number | null };

export function decodeBeaconUuid(v: readonly number[] | null | undefined): BleBeaconUuid | null {
  if (!v || v.length < 19) return null;
  const hex = v.slice(3, 19).map(b => b.toString(16).padStart(2, '0')).join('');
  const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  return {
    on: (v[0]! & 0x80) !== 0,
    companyId: readU16(v, 1),
    uuid,
    major: v.length >= 23 ? readU16(v, 19) : null,
    minor: v.length >= 23 ? readU16(v, 21) : null,
  };
}

export function encodeBeaconUuid(b: BleBeaconUuid): number[] {
  const clean = b.uuid.trim().replace(/-/g, '');
  if (!/^[0-9a-fA-F]{32}$/.test(clean)) throw new Error('UUID must be 32 hex characters');
  const uuidBytes: number[] = [];
  for (let i = 0; i < 32; i += 2) uuidBytes.push(parseInt(clean.slice(i, i + 2), 16));
  const out = [b.on ? 0x80 : 0x00, ...writeU16(b.companyId & 0xffff), ...uuidBytes];
  if (b.major !== null && b.minor !== null) {
    return [...out, ...writeU16(b.major & 0xffff), ...writeU16(b.minor & 0xffff)];
  }
  return out;
}

// ─── Per-device BeaconList (0x73 / 115, up to 20 slots) & HomeWIFI (0x62 / 98, up to 10 slots) ────

export type BleAnchorSlot = {
  index: number;
  enabled: boolean;
  mac: string;
  lat: number;
  lon: number;
  name: string;
};

function macToLittleEndianBytes(mac: string): number[] {
  const hex = mac.replace(/[^0-9a-fA-F]/g, '');
  if (hex.length !== 12) return [0, 0, 0, 0, 0, 0];
  const bytes: number[] = [];
  for (let i = 10; i >= 0; i -= 2) bytes.push(parseInt(hex.slice(i, i + 2), 16));
  return bytes;
}

function littleEndianBytesToMac(b: readonly number[]): string {
  if (b.length < 6) return '';
  return [...b.slice(0, 6)]
    .reverse()
    .map(x => (x & 0xff).toString(16).padStart(2, '0'))
    .join(':');
}

function encodeCoord1e7(val: number): number[] {
  const n = Math.round(val * 1e7) | 0;
  return [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
}

function decodeCoord1e7(b: readonly number[], offset: number): number {
  if (b.length < offset + 4) return 0;
  const n = (b[offset]! | (b[offset + 1]! << 8) | (b[offset + 2]! << 16) | (b[offset + 3]! << 24)) | 0;
  return n / 1e7;
}

export function decodeAnchorSlot(v: readonly number[] | null | undefined, maxNameBytes?: number): BleAnchorSlot | null {
  if (!v || v.length < 15) return null;
  const flag = v[0]!;
  const enabled = ((flag >> 7) & 1) === 1;
  const index = flag & 0x7f;
  const mac = littleEndianBytesToMac(v.slice(1, 7));
  const lat = decodeCoord1e7(v, 7);
  const lon = decodeCoord1e7(v, 11);
  const rawName = v.slice(15, maxNameBytes ? Math.min(v.length, 15 + maxNameBytes) : v.length);
  const nul = rawName.indexOf(0);
  const name = utf8Decode(nul >= 0 ? rawName.slice(0, nul) : rawName).trim();
  return { index, enabled, mac, lat, lon, name };
}

export function encodeBeaconListEntry(slot: BleAnchorSlot): number[] {
  const flag = ((slot.enabled ? 1 : 0) << 7) | (slot.index & 0x7f);
  const macBytes = slot.enabled ? macToLittleEndianBytes(slot.mac) : [0, 0, 0, 0, 0, 0];
  const latBytes = slot.enabled ? encodeCoord1e7(slot.lat) : [0, 0, 0, 0];
  const lonBytes = slot.enabled ? encodeCoord1e7(slot.lon) : [0, 0, 0, 0];
  const nameBytes = slot.enabled ? [...utf8Encode(slot.name.trim()), 0] : [0];
  return [flag, ...macBytes, ...latBytes, ...lonBytes, ...nameBytes];
}

export function decodeBeaconListEntry(v: readonly number[] | null | undefined): BleAnchorSlot | null {
  return decodeAnchorSlot(v);
}

export function encodeHomeWifiEntry(slot: BleAnchorSlot): number[] {
  const flag = ((slot.enabled ? 1 : 0) << 7) | (slot.index & 0x7f);
  if (!slot.enabled) {
    return [flag, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  const macBytes = macToLittleEndianBytes(slot.mac);
  const latBytes = encodeCoord1e7(slot.lat);
  const lonBytes = encodeCoord1e7(slot.lon);
  const nameBytes = [...utf8Encode(slot.name.trim()).slice(0, 15), 0];
  return [flag, ...macBytes, ...latBytes, ...lonBytes, ...nameBytes];
}

export function decodeHomeWifiEntry(v: readonly number[] | null | undefined): BleAnchorSlot | null {
  return decodeAnchorSlot(v, 16);
}
