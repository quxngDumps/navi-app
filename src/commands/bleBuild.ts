// Navi Safety: the bytes a setting becomes when it is sent over Bluetooth instead of through the server.
//
// The server turns each settings command into one or more configuration keys (web/eview_settings.php, `ev_build_*`). This
// is the same conversion, byte for byte, so a setting means the same thing whichever way it reaches the device. Each
// builder starts from what the device holds now (`read`), as the server does, so bits the app does not know about are kept.
// Commands with no builder here (the radar settings) can only go through the server.
import { asciiBytes, readU32, utf8Encode, writeU16, writeU32 } from '@/smart/ble/codecs';

import type { CommandArgs, CommandName } from '@/api/client';

/** What the device currently holds: the first value of a key, or every record of a multi-slot key. Null when it does not have the key. */
export type BleRead = {
  first(key: number): number[] | null;
  all(key: number): number[][] | null;
};

/** One key to write, and how to recognise the value read back afterwards as the one that was sent. */
export type BleWrite = {
  key: number;
  value: number[];
  /** The device's records for the key after the write (`all`), true when they show this change. Absent: the first value must equal `value`. */
  holds?: (records: number[][]) => boolean;
};

export type BleBuildReason = 'unsupported' | 'unread' | 'invalid';
export class BleBuildError extends Error {
  constructor(readonly reason: BleBuildReason, detail = '') {
    super(detail ? `${reason}: ${detail}` : reason);
    this.name = 'BleBuildError';
  }
}

const KEY = {
  mode: 0x0a, clock: 0x0b, dnd: 0x0c, timezone: 0x0e, switches: 0x0f,
  ring: 0x10, mic: 0x11, speaker: 0x12,
  contacts: 0x30, contactsNamed: 0x34,
  report: 0x44, power: 0x50, motion: 0x52, noMotion: 0x53, overspeed: 0x54, tilt: 0x55, fall: 0x56, welfare: 0x57,
} as const;

/** Enable-control bits of key 0x0F that the app lets a person change (the server's EV_SWITCH_BITS). */
const SWITCH_BITS: Record<string, number> = {
  led: 0, voice: 1, vibration: 2, cell_loc: 3, wifi_loc: 4, sos_speaker: 5, side_speaker: 6,
  ble_stay: 7, ble_loc: 8, sos_voice: 9, ble_always: 10, home_beacon: 14, activity: 15, steps: 16,
  home_wifi: 17, auto_update: 30, agps: 31,
};
/** Working modes that keep the data connection open. 4 and 5 are battery savers: the device would stay offline. */
const MODES_OK = [1, 2, 3, 6];

const bit = (v: unknown): number => (v ? 1 : 0);
const word = (n: number): number => n >>> 0;
const setBit = (v: number, at: number, on: boolean): number => word(on ? v | (2 ** at) : v & ~(2 ** at));
const int = (v: unknown, what: string): number => {
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new BleBuildError('invalid', what);
  return Math.trunc(n);
};

function need(read: BleRead, key: number): number[] {
  const v = read.first(key);
  if (!v) throw new BleBuildError('unread', `0x${key.toString(16)}`);
  return v;
}

function hm(text: string, what: string): [number, number] {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text);
  if (!m) throw new BleBuildError('invalid', what);
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) throw new BleBuildError('invalid', what);
  return [h, mi];
}

// ---------- contacts: key 0x30 holds a number, key 0x34 (the EV05 family) a number, a name and a photo address ----------

type NamedRecord = { flag: number; number: number[]; name: number[]; url: number[] };

/** One 0x34 record: flag, number length, number, name length, name, photo address length, photo address. Lengths running past the data are cut. */
export function parseNamedRecord(b: readonly number[]): NamedRecord | null {
  if (!b.length) return null;
  const nl = b[1] ?? 0;
  const o = 2 + nl;
  const ml = b[o] ?? 0;
  const o2 = o + 1 + ml;
  const ul = b[o2] ?? 0;
  return { flag: b[0]!, number: b.slice(2, 2 + nl), name: ml > 0 ? b.slice(o + 1, o + 1 + ml) : [], url: ul > 0 ? b.slice(o2 + 1, o2 + 1 + ul) : [] };
}

/** A name for the device: no control characters, at most 35 bytes (the spec says "less than 36"), cut between characters. */
export function nameBytes(name: string): number[] {
  let n = name.replace(/\s+/gu, ' ').replace(/[\u0000-\u001f\u007f]/gu, ' ').trim();
  while (utf8Encode(n).length > 35) n = [...n].slice(0, -1).join('');
  return utf8Encode(n);
}

function contactsKey(read: BleRead): { key: number; records: number[][] } {
  const plain = read.all(KEY.contacts);
  if (plain) return { key: KEY.contacts, records: plain };
  const named = read.all(KEY.contactsNamed);
  if (named) return { key: KEY.contactsNamed, records: named };
  throw new BleBuildError('unread', 'contacts');
}

const textOf = (bytes: readonly number[]): string => String.fromCharCode(...bytes);

function buildContact(a: CommandArgs['set_contact'], read: BleRead): BleWrite[] {
  const slot = int(a.slot, 'slot');
  if (slot < 1 || slot > 10) throw new BleBuildError('invalid', 'slot');
  if (!a.number) throw new BleBuildError('invalid', 'number');
  const { key, records } = contactsKey(read);
  if (key === KEY.contactsNamed) {
    if (a.number.length > 19) throw new BleBuildError('invalid', 'number');
    const existing = records.map(r => parseNamedRecord(r)).find(r => r && (r.flag & 15) === slot - 1) ?? null;
    const name = a.name !== undefined ? nameBytes(a.name) : existing?.name ?? [];
    const url = (existing?.url ?? []).slice(0, 255);
    const number = asciiBytes(a.number);
    const flag = (slot - 1) | ((existing?.flag ?? 0) & 0x10) | (bit(a.call) << 5) | (bit(a.sms) << 6) | 0x80;
    return [{
      key,
      value: [flag, number.length, ...number, name.length, ...name, url.length, ...url],
      // The device may keep its own photo address, so what is compared is the number, the name and the two switches.
      holds: now => now.some(r => {
        const got = parseNamedRecord(r);
        return !!got && (got.flag & 15) === slot - 1 && textOf(got.number) === a.number && textOf(got.name) === textOf(name)
          && ((got.flag >> 5) & 1) === bit(a.call) && ((got.flag >> 6) & 1) === bit(a.sms);
      }),
    }];
  }
  const existing = records.find(r => r.length && (r[0]! & 15) === slot - 1);
  const flag = (slot - 1) | ((existing?.[0] ?? 0) & 0x10) | (bit(a.call) << 5) | (bit(a.sms) << 6) | 0x80;
  const value = [flag, ...asciiBytes(a.number)];
  return [{ key, value, holds: now => now.some(r => r.length === value.length && r.every((x, i) => x === value[i])) }];
}

function buildClearContact(a: CommandArgs['clear_contact'], read: BleRead): BleWrite[] {
  const slot = int(a.slot, 'slot');
  if (slot < 1 || slot > 10) throw new BleBuildError('invalid', 'slot');
  const { key } = contactsKey(read);
  if (key === KEY.contactsNamed) {
    return [{ key, value: [slot - 1, 0, 0, 0], holds: now => !now.some(r => (r[0]! & 15) === slot - 1 && (parseNamedRecord(r)?.number.length ?? 0) > 0) }];
  }
  return [{ key, value: [slot - 1], holds: now => !now.some(r => r.length > 1 && (r[0]! & 15) === slot - 1) }];
}

// ---------- the rest ----------

function buildWelfare(a: CommandArgs['set_welfare'], read: BleRead): BleWrite[] {
  const b = need(read, KEY.welfare);
  if (b.length !== 4 && b.length < 8) throw new BleBuildError('unread', 'welfare');
  const v = readU32(b);
  const on = a.on !== undefined ? bit(a.on) : (v >>> 31) & 1;
  const interval = a.interval_s !== undefined ? int(a.interval_s, 'interval_s') : v & 0x7fffffff;
  if (interval < 0 || interval > 360000 || (interval < 600 && (on || interval !== 0))) throw new BleBuildError('invalid', 'interval_s');
  let body = writeU32(interval | (on ? 0x80000000 : 0));
  if (b.length === 4) {
    if (a.warning_s !== undefined || a.call !== undefined) throw new BleBuildError('unread', 'welfare warning');
  } else {
    const w = readU32(b, 4);
    const warning = a.warning_s !== undefined ? int(a.warning_s, 'warning_s') : w & 0x7fffffff;
    const call = a.call !== undefined ? bit(a.call) : (w >>> 31) & 1;
    if (warning < 120 || warning > 600) throw new BleBuildError('invalid', 'warning_s');
    if (interval !== 0 && interval - warning < 120) throw new BleBuildError('invalid', 'welfare interval');
    body = [...body, ...writeU32(warning | (call ? 0x80000000 : 0)), ...b.slice(8)];
  }
  return [{ key: KEY.welfare, value: body }];
}

function buildFall(a: CommandArgs['set_fall'], read: BleRead): BleWrite[] {
  const cur = need(read, KEY.fall)[0]!;
  const sens = int(a.sens, 'sens');
  if (sens < 1 || sens > 9) throw new BleBuildError('invalid', 'sens');
  const f = (cur & 0x30) | sens | (bit(a.call) << 6) | (bit(a.on) << 7);
  // The top two bits and the level are what the app sets; the middle bits are the device's own.
  return [{ key: KEY.fall, value: [f], holds: now => now.some(r => ((r[0] ?? -1) & 0xcf) === (f & 0xcf)) }];
}

function buildNoMotion(a: CommandArgs['set_no_motion'], read: BleRead): BleWrite[] {
  need(read, KEY.noMotion);
  const minutes = int(a.minutes, 'minutes');
  return [{ key: KEY.noMotion, value: writeU32(minutes * 60 | (bit(a.call) ? 0x40000000 : 0) | (bit(a.on) ? 0x80000000 : 0)) }];
}

function buildLowBattery(a: CommandArgs['set_low_battery'], read: BleRead): BleWrite[] {
  const cur = readU32(need(read, KEY.power));
  const level = int(a.level, 'level');
  let v = word((cur & ~0xff & ~(2 ** 29)) | level | (bit(a.on) ? 2 ** 29 : 0));
  // Power alerts live in the same key.
  const extra: [keyof typeof a, number][] = [['alert_on', 30], ['alert_off', 31], ['sms_on', 26], ['sms_off', 27], ['voice', 28]];
  for (const [name, at] of extra) if (a[name] !== undefined) v = setBit(v, at, !!a[name]);
  return [{ key: KEY.power, value: writeU32(v) }];
}

function buildReport(a: CommandArgs['set_report'], read: BleRead): BleWrite[] {
  const b = need(read, KEY.report);
  if (b.length < 12) throw new BleBuildError('unread', 'report');
  let hb = readU32(b, 0);
  if (a.heartbeat_s !== undefined) hb = word((hb & 0x80000000) | int(a.heartbeat_s, 'heartbeat_s'));
  if (a.heartbeat_on !== undefined) hb = a.heartbeat_on ? word(hb | 0x80000000) : word(hb & 0x7fffffff);
  const moving = a.moving_s !== undefined ? int(a.moving_s, 'moving_s') : readU32(b, 4);
  const still = a.still_s !== undefined ? int(a.still_s, 'still_s') : readU32(b, 8);
  if (still < moving) throw new BleBuildError('invalid', 'still interval shorter than moving');
  return [{ key: KEY.report, value: [...writeU32(hb), ...writeU32(moving), ...writeU32(still)] }];
}

function buildVolume(a: CommandArgs['set_volume'], read: BleRead): BleWrite[] {
  const writes: BleWrite[] = [];
  // Only what this model has: a volume the device does not report is left alone.
  for (const [name, key] of [['ring', KEY.ring], ['mic', KEY.mic], ['speaker', KEY.speaker]] as const) {
    if (a[name] === undefined || !read.first(key)) continue;
    writes.push({ key, value: [int(a[name], name) & 0xff] });
  }
  if (!writes.length) throw new BleBuildError('unread', 'volume');
  return writes;
}

function buildDnd(a: CommandArgs['set_dnd'], read: BleRead): BleWrite[] {
  const cur = need(read, KEY.dnd)[0]!;
  const [sh, sm] = hm(a.start, 'start');
  const [eh, em] = hm(a.end, 'end');
  return [{ key: KEY.dnd, value: [(cur & 0x7f) | (bit(a.on) << 7), sh, sm, eh, em] }];
}

function buildTimezone(a: CommandArgs['set_timezone'], read: BleRead): BleWrite[] {
  need(read, KEY.timezone);
  const minutes = int(a.minutes, 'minutes');
  if (minutes % 15 !== 0 || minutes < -720 || minutes > 840) throw new BleBuildError('invalid', 'time zone');
  return [{ key: KEY.timezone, value: [(minutes / 15) & 0xff] }];
}

function buildMode(a: CommandArgs['set_mode'], read: BleRead): BleWrite[] {
  const b = need(read, KEY.mode);
  if (!MODES_OK.includes(a.mode)) throw new BleBuildError('invalid', 'mode');
  if (b.length < 4) throw new BleBuildError('unread', 'mode');
  // The interval bytes stay as they are; only the mode (the last byte) changes.
  return [{ key: KEY.mode, value: [...b.slice(0, -1), a.mode] }];
}

function buildSwitches(a: CommandArgs['set_switches'], read: BleRead): BleWrite[] {
  let v = readU32(need(read, KEY.switches));
  let n = 0;
  for (const [name, at] of Object.entries(SWITCH_BITS)) {
    const on = (a as Record<string, unknown>)[name];
    if (on === undefined) continue;
    v = setBit(v, at, !!on);
    n++;
  }
  if (!n) throw new BleBuildError('invalid', 'no switch given');
  return [{ key: KEY.switches, value: writeU32(v) }];
}

function buildMotion(a: CommandArgs['set_motion'], read: BleRead): BleWrite[] {
  need(read, KEY.motion);
  const v = (int(a.cooldown_s, 'cooldown_s') & 0xffff) | ((int(a.active_s, 'active_s') & 0x3fff) << 16) | (bit(a.dial) ? 0x40000000 : 0) | (bit(a.on) ? 0x80000000 : 0);
  return [{ key: KEY.motion, value: writeU32(v) }];
}

function buildOverspeed(a: CommandArgs['set_overspeed'], read: BleRead): BleWrite[] {
  need(read, KEY.overspeed);
  return [{ key: KEY.overspeed, value: writeU16((bit(a.on) << 15) | int(a.kmh, 'kmh')) }];
}

function buildTilt(a: CommandArgs['set_tilt'], read: BleRead): BleWrite[] {
  need(read, KEY.tilt);
  const v = (int(a.seconds, 'seconds') & 0xffff) | ((int(a.angle, 'angle') & 0xff) << 16) | (bit(a.dial) ? 0x40000000 : 0) | (bit(a.on) ? 0x80000000 : 0);
  return [{ key: KEY.tilt, value: writeU32(v) }];
}

function buildClock(a: CommandArgs['set_clock'], read: BleRead): BleWrite[] {
  const records = read.all(KEY.clock);
  if (!records) throw new BleBuildError('unread', 'alarm clock');
  const index = int(a.index, 'index');
  const cur = records.find(r => r.length >= 6 && (r[0]! & 3) === index - 1);
  if (!cur) throw new BleBuildError('unread', 'alarm clock slot');
  const [h, m] = hm(a.time, 'time');
  // The medicine-reminder bit and any text on the slot are kept.
  const flag = (bit(a.on) << 7) | (cur[0]! & 0x40) | (index - 1);
  const body = [flag, h, m, int(a.days, 'days') & 0x7f, int(a.seconds, 'seconds') & 0xff, int(a.ring, 'ring') & 0xff, ...cur.slice(6)];
  return [{ key: KEY.clock, value: body, holds: now => now.some(r => r.length === body.length && r.every((x, i) => x === body[i])) }];
}

type Builder = (args: never, read: BleRead) => BleWrite[];
const BUILDERS: Partial<Record<CommandName, Builder>> = {
  set_fall: buildFall as Builder,
  set_no_motion: buildNoMotion as Builder,
  set_tilt: buildTilt as Builder,
  set_motion: buildMotion as Builder,
  set_overspeed: buildOverspeed as Builder,
  set_low_battery: buildLowBattery as Builder,
  set_report: buildReport as Builder,
  set_volume: buildVolume as Builder,
  set_dnd: buildDnd as Builder,
  set_timezone: buildTimezone as Builder,
  set_mode: buildMode as Builder,
  set_switches: buildSwitches as Builder,
  set_clock: buildClock as Builder,
  set_welfare: buildWelfare as Builder,
  set_contact: buildContact as Builder,
  clear_contact: buildClearContact as Builder,
};

/** The settings that can be sent over Bluetooth. Everything else (the radar settings) only goes through the server. */
export const BLE_SETTING_COMMANDS: ReadonlySet<string> = new Set(Object.keys(BUILDERS));

export const canSendOverBluetooth = (command: string): boolean => BLE_SETTING_COMMANDS.has(command);

/** The writes for one settings command, starting from what the device holds now. Throws `BleBuildError` when it cannot be sent this way. */
export function buildBleWrites<C extends CommandName>(command: C, args: CommandArgs[C], read: BleRead): BleWrite[] {
  const build = BUILDERS[command];
  if (!build) throw new BleBuildError('unsupported', command);
  return build(args as never, read);
}

/** The keys a command needs to read first. */
export function bleReadKeys(command: CommandName): { first: number[]; all: number[] } {
  switch (command) {
    case 'set_contact':
    case 'clear_contact': return { first: [], all: [KEY.contacts, KEY.contactsNamed] };
    case 'set_clock': return { first: [], all: [KEY.clock] };
    case 'set_volume': return { first: [KEY.ring, KEY.mic, KEY.speaker], all: [] };
    case 'set_fall': return { first: [KEY.fall], all: [] };
    case 'set_no_motion': return { first: [KEY.noMotion], all: [] };
    case 'set_tilt': return { first: [KEY.tilt], all: [] };
    case 'set_motion': return { first: [KEY.motion], all: [] };
    case 'set_overspeed': return { first: [KEY.overspeed], all: [] };
    case 'set_low_battery': return { first: [KEY.power], all: [] };
    case 'set_report': return { first: [KEY.report], all: [] };
    case 'set_dnd': return { first: [KEY.dnd], all: [] };
    case 'set_timezone': return { first: [KEY.timezone], all: [] };
    case 'set_mode': return { first: [KEY.mode], all: [] };
    case 'set_switches': return { first: [KEY.switches], all: [] };
    case 'set_welfare': return { first: [KEY.welfare], all: [] };
    default: return { first: [], all: [] };
  }
}
