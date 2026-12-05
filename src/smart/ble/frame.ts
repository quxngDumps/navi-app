// The EView Bluetooth packet format, worked out from the Smart-Locator app (see docs/VENDOR_APK_FINDINGS.md).
//   byte 0      0xAB
//   byte 1      flags: version (bits 0-3), ack (bit 4), error (bit 5), crypto (bit 6)
//   bytes 2-3   body length, little-endian
//   bytes 4-5   CRC-16 of the body, little-endian
//   bytes 6-7   sequence id, little-endian; a reply carries its request's id
//   body        command byte, then elements: [length of key + value, key, ...value]
//
// It builds read requests, the Find Me command and three writes: the ringtone volume and the fall alarm (both checked on a real device) and the
// server address (built and unit tested; not yet sent to any real device).

const START = 0xab;
const HEADER = 8;
const FLAG_ACK = 0x10;
const FLAG_ERROR = 0x20;
const CMD_CONFIG = 2;
const OP_READ = 0xf0;
export const CMD_NEGATIVE = 127;

export const INFO_KEYS = { model: 1, firmware: 2, imei: 3 } as const;

/** Every configuration key the test reads. Keys holding passwords or mobile-network credentials are left out on purpose. */
export const SETTING_KEYS: readonly (readonly [number, string])[] = [
  [4, 'ICCID'], [5, 'MAC'], [6, 'Setting time'], [7, 'Run time'], [8, 'Firmware information'], [9, 'Initial mileage'],
  [10, 'Working mode'], [11, 'Alarm clock'], [12, 'Quiet hours'], [14, 'Time zone'], [15, 'Switches'], [16, 'Ringtone volume'],
  [17, 'Mic volume'], [18, 'Speaker volume'], [19, 'Device name'], [28, 'Prompt volume'], [32, 'SOS button'], [33, 'Call 1 button'],
  [34, 'Call 2 button'], [48, 'Contacts'], [49, 'SMS prefix'], [50, 'SOS option'], [51, 'Phone switches'], [52, 'Contacts 2'],
  [53, 'Medical ID'], [68, 'Reporting time'], [69, 'Continuous locate'], [70, 'Heart rate'], [80, 'Power alert'], [81, 'Geofence alert'],
  [82, 'Motion alert'], [83, 'No-motion alert'], [84, 'Overspeed alert'], [85, 'Tilt alert'], [86, 'Fall alert'], [87, 'Welfare'],
  [98, 'Home Wi-Fi'], [112, 'Beacon scan'], [113, 'BLE scan time'], [114, 'Beacon UUID'], [115, 'Beacon list'], [117, 'Extra switches'],
  [122, 'SpO2'],
];

/** Personal values kept out of development logs. */
export const PRIVATE_KEYS: ReadonlySet<number> = new Set([4, 48, 52, 53]);

const EVIEW_MANUFACTURER = 0x1234;

/**
 * Whether a broadcast is from an EView device: manufacturer 0x1234, and the data ends with a CRC-16 of the manufacturer
 * id plus everything before it. `data` is the manufacturer-specific payload without the id.
 */
export function isEviewAdvert(data: readonly number[] | null | undefined): boolean {
  if (!data || data.length < 2) return false;
  const signed = [EVIEW_MANUFACTURER & 0xff, EVIEW_MANUFACTURER >> 8, ...data.slice(0, -2)];
  return crc16(signed) === (data.at(-2)! | (data.at(-1)! << 8));
}

/** CRC-16/XMODEM: polynomial 0x1021, starting from 0. */
export function crc16(bytes: readonly number[]): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

/** A request asking the device to report the given read-only configuration keys. */
export function readRequest(keys: readonly number[], sid: number): number[] {
  return frameBody([CMD_CONFIG, keys.length + 1, OP_READ, ...keys], sid);
}

function frameBody(body: number[], sid: number): number[] {
  const crc = crc16(body);
  return [START, FLAG_ACK, body.length & 0xff, body.length >> 8, crc & 0xff, crc >> 8, sid & 0xff, sid >> 8, ...body];
}

export const RINGTONE_KEY = 16;
/** Ringtone volume: one byte, 0 to 100 percent (the vendor app uses the same range). */
export function ringtoneWrite(percent: number, sid: number): number[] {
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) throw new Error('The ringtone volume must be 0 to 100');
  return frameBody([CMD_CONFIG, 2, RINGTONE_KEY, percent], sid);
}

export const FALL_KEY = 86;

export type FallAlarm = { on: boolean; call: boolean; level: number };

/** Fall alarm is one byte: bit 7 on, bit 6 call, low four bits the sensitivity level 1 to 9. */
export const encodeFall = ({ on, call, level }: FallAlarm): number => (on ? 0x80 : 0) | (call ? 0x40 : 0) | (level & 0x0f);
export const decodeFall = (value: readonly number[]): FallAlarm | null =>
  value.length === 1 ? { on: (value[0]! & 0x80) !== 0, call: (value[0]! & 0x40) !== 0, level: value[0]! & 0x0f } : null;

/** The fall alarm write: the second write this module can build. Only levels 1 to 9 are allowed. */
export function fallAlarmWrite(fall: FallAlarm, sid: number): number[] {
  if (!Number.isInteger(fall.level) || fall.level < 1 || fall.level > 9) throw new Error('The fall alarm level must be 1 to 9');
  return frameBody([CMD_CONFIG, 2, FALL_KEY, encodeFall(fall)], sid);
}

/** Server address (key 0x43): flag byte (bit 7 mobile data on, bit 0 UDP instead of TCP), port, then the host or IP as text. */
export const SERVER_KEY = 0x43;
export type ServerAddress = { gprs: boolean; udp: boolean; port: number; host: string };

const HOST = /^[A-Za-z0-9][A-Za-z0-9.-]{0,48}$/;

export function decodeServer(value: readonly number[] | null | undefined): ServerAddress | null {
  if (!value || value.length < 4) return null;
  const host = value.slice(3).filter(b => b !== 0);
  if (!host.length || !host.every(b => b >= 32 && b < 127)) return null;
  return { gprs: (value[0]! & 0x80) !== 0, udp: (value[0]! & 1) !== 0, port: value[1]! | (value[2]! << 8), host: String.fromCharCode(...host) };
}

export const sameServer = (a: ServerAddress | null, b: ServerAddress) =>
  !!a && a.gprs === b.gprs && a.udp === b.udp && a.port === b.port && a.host.toLowerCase() === b.host.toLowerCase();

/** Whether a host and port could be written: a plain name or IP of at most 49 characters, and a port from 1 to 65535. */
export const validServer = (server: Pick<ServerAddress, 'host' | 'port'>): boolean =>
  Number.isInteger(server.port) && server.port >= 1 && server.port <= 65535 && HOST.test(server.host);

/** The value bytes of a server address, as the device stores and reports them. */
export function encodeServer(server: ServerAddress): number[] {
  if (!Number.isInteger(server.port) || server.port < 1 || server.port > 65535) throw new Error('The server port must be 1 to 65535');
  if (!HOST.test(server.host)) throw new Error('The server address is not a valid host name or IP');
  return [(server.gprs ? 0x80 : 0) | (server.udp ? 1 : 0), server.port & 0xff, server.port >> 8, ...[...server.host].map(ch => ch.charCodeAt(0))];
}

/** Writes the server address. */
export function serverWrite(server: ServerAddress, sid: number): number[] {
  const value = encodeServer(server);
  return frameBody([CMD_CONFIG, value.length + 1, SERVER_KEY, ...value], sid);
}

/** Writes one configuration key and its value bytes (command 0x02). */
export function configWrite(key: number, value: readonly number[], sid: number): number[] {
  if (value.length + 1 > 255) throw new Error('Configuration element exceeds maximum length');
  return frameBody([CMD_CONFIG, value.length + 1, key, ...value], sid);
}

/** Find Me: a system command (type 4, key 0x13, no value). The device rings or vibrates so it can be told apart from others. */
const CMD_DATA = 1;
const CMD_SYSTEM = 4;
export const CONTINUE_LOCATE_ACTION_KEY = 0x13;
export const RESET_RECORDS_KEY = 0x10;
export const REBOOT_KEY = 0x12;
export const FIND_KEY = 0x13;
export const POWER_OFF_KEY = 0x14;
export const systemRequest = (key: number, sid: number): number[] => frameBody([CMD_SYSTEM, 1, key], sid);
export const dataRequest = (key: number, sid: number): number[] => frameBody([CMD_DATA, 1, key], sid);
export const findRequest = (sid: number): number[] => systemRequest(FIND_KEY, sid);

export type Element = { key: number; value: number[] };
export type Frame = { sid: number; failed: boolean; cmd: number; elements: Element[] };

function parseBody(body: number[]): { cmd: number; elements: Element[] } {
  const elements: Element[] = [];
  let i = 1;
  while (i + 1 < body.length) {
    const length = body[i]!;
    if (length === 0 || i + 1 + length > body.length) break;
    elements.push({ key: body[i + 1]!, value: body.slice(i + 2, i + 1 + length) });
    i += length + 1;
  }
  return { cmd: body[0] ?? 0, elements };
}

/** Pulls every complete, valid frame out of received bytes. Replies can arrive split across notifications. */
export function takeFrames(input: readonly number[]): { frames: Frame[]; rest: number[] } {
  const frames: Frame[] = [];
  let bytes = [...input];
  while (bytes.length) {
    if (bytes[0] !== START) {
      bytes = bytes.slice(1);
      continue;
    }
    if (bytes.length < HEADER) break;
    const total = HEADER + bytes[2]! + (bytes[3]! << 8);
    if (bytes.length < total) break;
    const body = bytes.slice(HEADER, total);
    if (crc16(body) !== (bytes[4]! | (bytes[5]! << 8))) {
      bytes = bytes.slice(1);
      continue;
    }
    frames.push({ sid: bytes[6]! | (bytes[7]! << 8), failed: (bytes[1]! & FLAG_ERROR) !== 0, ...parseBody(body) });
    bytes = bytes.slice(total);
  }
  return { frames, rest: bytes };
}

/** Module number: a little-endian 32-bit value shown in hex, as the vendor app does. */
export const moduleNumber = (v: readonly number[]) => ((v[0]! | (v[1]! << 8) | (v[2]! << 16) | (v[3]! << 24)) >>> 0).toString(16);

/** Firmware version: four bytes, most significant last. */
export const firmwareVersion = (v: readonly number[]) => `v${v[3]}.${v[2]}.${v[1]}.${v[0]}`;

/** A device acknowledges a write with the negative-response command carrying return code 0. */
export const isAccepted = (frame: Frame) => (frame.cmd === CMD_NEGATIVE ? frame.elements[0]?.key === 0 : !frame.failed);

export const toHex = (bytes: readonly number[]) => bytes.map(b => b.toString(16).padStart(2, '0')).join(' ');

/** A reply value as text when it is readable, otherwise as hex. */
export function describeValue(value: readonly number[]): string {
  const text = value.filter(b => b !== 0);
  return text.length && text.every(b => b >= 32 && b < 127) ? String.fromCharCode(...text) : toHex(value);
}
