// Synthetic fleet for NaviCare Smart (fake build, demo mode, tests): EView locators like an installer or reseller would
// manage. Everything here is invented: IDs, names and coordinates (offsets from a generic spot in central Hanoi).
// Never paste data from the live server into this file.
import { BASE, isoAgo, type RawRow } from './fixtures';

export const SMART_IDS = {
  /** EV07BA: online, GPS fix, every settings group. */
  kim: '862596085932717',
  /** EV04: offline for a day, only the groups that model reports. */
  tay: '860000000010002',
  /** EV07BA: online, low battery. */
  long: '860000000010003',
  /** EV04: online, fully charged, home Wi-Fi position. */
  cau: '860000000010004',
  /** EV06A: online on Wi-Fi/cell, has the medicine-clock model quirks. */
  dong: '860000000010005',
  /** EV07BA: offline, no position and settings never read (a new device). */
  thanh: '860000000010006',
  /** EV04: online, beacon position, a change waiting in the queue. */
  ba: '860000000010007',
  /** ReachFar watch: online, GPS fix, fall alarm on, two SOS numbers. */
  mai: '860000000010008',
  /** AeroSense room sensor: no position, battery or steps. */
  room: '860000000010009',
} as const;

const MIN = 60_000;
const HOUR = 60 * MIN;

const contacts = (filled: RawRow[]) =>
  Array.from({ length: 10 }, (_, i) => filled[i] ?? { slot: i + 1, enabled: 0, sms: 0, call: 0, number: '' });

const SWITCHES = {
  led: 1, voice: 1, vibration: 1, sos_speaker: 1, side_speaker: 1, sos_voice: 0, cell_loc: 1, wifi_loc: 1, ble_loc: 1,
  home_beacon: 1, home_wifi: 1, ble_stay: 1, ble_always: 0, activity: 1, steps: 1, auto_update: 0, agps: 1,
};

function fullSettings(over: RawRow = {}): RawRow {
  return {
    fall: { on: 1, call: 1, sens: 5 },
    no_motion: { on: 0, call: 0, minutes: 30 },
    motion: { on: 0, dial: 0, active_s: 10, cooldown_s: 600 },
    tilt: { on: 0, dial: 0, angle: 45, seconds: 30 },
    overspeed: { on: 0, kmh: 80 },
    low_battery: { on: 1, level: 20 },
    power: { alert_on: 1, alert_off: 1, sms_on: 0, sms_off: 0, voice: 1 },
    report: { heartbeat_on: 1, heartbeat_s: 600, moving_s: 600, still_s: 3600, mode: 1 },
    volume: { ring: 100, speaker: 80, mic: 12 },
    dnd: { on: 0, start: '22:00', end: '06:00' },
    timezone: { minutes: 420 },
    switches: { ...SWITCHES },
    welfare: { on: 1, interval_s: 3600, warning_s: 300, call: 1 },
    gps: 1,
    clocks: [],
    contacts: contacts([
      { slot: 1, enabled: 1, sms: 1, call: 1, number: '0900000001' },
      { slot: 2, enabled: 1, sms: 0, call: 1, number: '0900000002' },
    ]),
    ...over,
  };
}

export function initialSmartData(now: number) {
  const ago = (ms: number) => isoAgo(now, ms);
  const at = (dLat: number, dLon: number) => ({ lat: (BASE.lat + dLat).toFixed(6), lon: (BASE.lon + dLon).toFixed(6) });

  const devices: RawRow[] = [
    {
      id: SMART_IDS.kim, name: 'EV07BA Kim Quan', first_seen: ago(60 * 24 * HOUR), last_seen: ago(2 * MIN),
      battery: '90', steps: '3240', imei: SMART_IDS.kim, model: 'EV07BA', firmware: 'V1.05', protocol: 'eview', gsm: '87', sats: '9',
      position: { ts: ago(4 * MIN), source: 'gps', provider: null, ...at(0.0042, 0.0031), accuracy: null }, online: true,
    },
    {
      id: SMART_IDS.tay, name: 'EV04 Tay Ho', first_seen: ago(45 * 24 * HOUR), last_seen: ago(26 * HOUR),
      battery: '38', steps: '0', imei: SMART_IDS.tay, model: null, firmware: null, protocol: 'eview', gsm: '52', sats: '0',
      position: { ts: ago(26 * HOUR), source: 'lbs', provider: 'here', ...at(0.0123, -0.0061), accuracy: '120' }, online: false,
    },
    {
      id: SMART_IDS.long, name: 'EV07BA Long Bien', first_seen: ago(30 * 24 * HOUR), last_seen: ago(7 * MIN),
      battery: '12', steps: '0', imei: SMART_IDS.long, model: 'EV07BA', firmware: 'V1.05', protocol: 'eview', gsm: '61', sats: '6',
      position: { ts: ago(9 * MIN), source: 'gps', provider: null, ...at(0.0021, 0.0188), accuracy: null }, online: true,
    },
    {
      id: SMART_IDS.cau, name: 'EV04 Cau Giay', first_seen: ago(90 * 24 * HOUR), last_seen: ago(1 * MIN),
      battery: '100', steps: '0', imei: SMART_IDS.cau, model: null, firmware: null, protocol: 'eview', gsm: '94', sats: '0',
      position: { ts: ago(3 * MIN), source: 'lbs', provider: 'home-wifi', ...at(-0.0011, -0.0205), accuracy: '10' }, online: true,
    },
    {
      id: SMART_IDS.dong, name: 'EV06A Dong Da', first_seen: ago(12 * 24 * HOUR), last_seen: ago(5 * MIN),
      battery: '96', steps: '0', imei: SMART_IDS.dong, model: 'EV06A', firmware: null, protocol: 'eview', gsm: '74', sats: '0',
      position: { ts: ago(14 * MIN), source: 'lbs', provider: 'here', ...at(-0.0052, -0.0098), accuracy: '35' }, online: true,
    },
    {
      id: SMART_IDS.thanh, name: 'EV07BA Thanh Xuan', first_seen: ago(2 * 24 * HOUR), last_seen: ago(2 * 24 * HOUR),
      battery: null, steps: '0', imei: SMART_IDS.thanh, model: null, firmware: null, protocol: 'eview',
      position: null, online: false,
    },
    {
      id: SMART_IDS.ba, name: 'EV04 Ba Dinh', first_seen: ago(75 * 24 * HOUR), last_seen: ago(3 * MIN),
      battery: '64', steps: '0', imei: SMART_IDS.ba, model: null, firmware: null, protocol: 'eview', gsm: '80', sats: '0',
      position: { ts: ago(12 * MIN), source: 'lbs', provider: 'beacon', ...at(0.0061, -0.0014), accuracy: '15' }, online: true,
    },
    {
      id: SMART_IDS.mai, name: 'Watch Mai Dich', first_seen: ago(20 * 24 * HOUR), last_seen: ago(3 * MIN),
      battery: '71', steps: '1850', imei: SMART_IDS.mai, model: null, firmware: null, protocol: null, gsm: '80', sats: '8',
      position: { ts: ago(6 * MIN), source: 'gps', provider: null, ...at(-0.0031, 0.0102), accuracy: null }, online: true,
    },
    {
      id: SMART_IDS.room, name: 'Room B2 sensor', first_seen: ago(15 * 24 * HOUR), last_seen: ago(1 * MIN),
      battery: null, steps: null, imei: null, model: 'AeroSense radar', firmware: '02.04.01.00', protocol: 'radar',
      position: null, online: true,
    },
  ];

  // Two days of movement for the first device (a loop with a stop), one day for the second.
  const positions: RawRow[] = [];
  const trail = (device: string, centre: { dLat: number; dLon: number }, count: number, stepMs: number) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const gps = i % 4 !== 3;
      positions.push({
        device, ts: ago((count - i) * stepMs + 6 * MIN),
        source: gps ? 'gps' : 'lbs', provider: gps ? null : 'here',
        ...at(centre.dLat + Math.sin(a) * 0.004, centre.dLon + Math.cos(a) * 0.005),
        accuracy: gps ? null : String(25 + ((i * 41) % 200)),
      });
    }
  };
  trail(SMART_IDS.kim, { dLat: 0.0042, dLon: 0.0031 }, 192, 15 * MIN);
  trail(SMART_IDS.long, { dLat: 0.0021, dLon: 0.0188 }, 96, 15 * MIN);

  const alarms: RawRow[] = [
    { id: '91', device: SMART_IDS.ba, ts: ago(4 * MIN), kind: 'SOS', lat: null, lon: null, historical: 0 },
    { id: '90', device: SMART_IDS.long, ts: ago(35 * MIN), kind: 'LOW_BATTERY', lat: null, lon: null, historical: 0 },
    { id: '89', device: SMART_IDS.kim, ts: ago(3 * HOUR), kind: 'GEO_OUT', lat: at(0.0042, 0.0031).lat, lon: at(0.0042, 0.0031).lon, historical: 0 },
    { id: '88', device: SMART_IDS.kim, ts: ago(5 * HOUR), kind: 'GEO_IN', lat: at(0.0042, 0.0031).lat, lon: at(0.0042, 0.0031).lon, historical: 0 },
    { id: '87', device: SMART_IDS.dong, ts: ago(20 * HOUR), kind: 'SOS', lat: null, lon: null, historical: 0 },
    { id: '86', device: SMART_IDS.dong, ts: ago(20 * HOUR - 2 * MIN), kind: 'SOS_END', lat: null, lon: null, historical: 0 },
    { id: '85', device: SMART_IDS.tay, ts: ago(26 * HOUR), kind: 'POWER_OFF', lat: null, lon: null, historical: 0 },
    { id: '84', device: SMART_IDS.ba, ts: ago(2 * 24 * HOUR), kind: 'NO_MOTION', lat: null, lon: null, historical: 1 },
  ];

  const zones: RawRow[] = [
    { id: '1', name: 'Warehouse', lat: at(0.0040, 0.0030).lat, lon: at(0.0040, 0.0030).lon, radius: '300', device: '', active: '1' },
    { id: '2', name: 'Depot', lat: at(0.0020, 0.0190).lat, lon: at(0.0020, 0.0190).lon, radius: '150', device: SMART_IDS.long, active: '1' },
  ];
  const zoneEvents: RawRow[] = [
    { id: '4', zone_id: '1', zone_name: 'Warehouse', device: SMART_IDS.kim, ts: ago(3 * HOUR), kind: 'exit', lat: at(0.0042, 0.0031).lat, lon: at(0.0042, 0.0031).lon, accuracy: null },
  ];

  const eview: Record<string, { ts: string | null; settings: RawRow; queue: RawRow[]; queue_done: RawRow[] }> = {
    [SMART_IDS.kim]: { ts: ago(3 * HOUR), settings: fullSettings({ report: { heartbeat_on: 1, heartbeat_s: 600, moving_s: 300, still_s: 1800, mode: 1 } }), queue: [], queue_done: [] },
    // EV04: no volume, motion, tilt, overspeed or clocks.
    [SMART_IDS.tay]: {
      ts: ago(30 * HOUR),
      settings: {
        fall: { on: 1, call: 0, sens: 3 }, no_motion: { on: 1, call: 1, minutes: 60 },
        low_battery: { on: 1, level: 15 }, report: { heartbeat_on: 1, heartbeat_s: 600, moving_s: 600, still_s: 3600, mode: 2 },
        dnd: { on: 0, start: '22:00', end: '06:00' }, timezone: { minutes: 420 },
        switches: { ...SWITCHES, agps: 0 }, welfare: { on: 0, interval_s: 0 },
        contacts: contacts([{ slot: 1, enabled: 1, sms: 1, call: 1, number: '0900000003' }]),
      },
      queue: [], queue_done: [],
    },
    [SMART_IDS.long]: { ts: ago(6 * HOUR), settings: fullSettings({ low_battery: { on: 1, level: 30 }, report: { heartbeat_on: 1, heartbeat_s: 600, moving_s: 600, still_s: 3600, mode: 3 }, timezone: { minutes: 480 } }), queue: [], queue_done: [] },
    [SMART_IDS.cau]: { ts: ago(1 * HOUR), settings: fullSettings({ report: { heartbeat_on: 1, heartbeat_s: 1800, moving_s: 900, still_s: 7200, mode: 2 } }), queue: [], queue_done: [] },
    [SMART_IDS.dong]: { ts: ago(2 * HOUR), settings: fullSettings({ report: { heartbeat_on: 1, heartbeat_s: 600, moving_s: 600, still_s: 3600, mode: 6 } }), queue: [], queue_done: [] },
    // A new device: never read, so every setting says "read the device first".
    [SMART_IDS.thanh]: { ts: null, settings: {}, queue: [], queue_done: [] },
    [SMART_IDS.ba]: {
      ts: ago(4 * HOUR),
      settings: {
        fall: { on: 1, call: 1, sens: 6 }, no_motion: { on: 0, call: 0, minutes: 30 },
        low_battery: { on: 1, level: 20 }, power: { alert_on: 0, alert_off: 1, sms_on: 0, sms_off: 0, voice: 1 },
        report: { heartbeat_on: 1, heartbeat_s: 600, moving_s: 600, still_s: 3600, mode: 1 },
        dnd: { on: 1, start: '23:00', end: '05:30' }, timezone: { minutes: 420 }, switches: { ...SWITCHES },
        welfare: { on: 1, interval_s: 7200, warning_s: 300, call: 0 },
        contacts: contacts([{ slot: 1, enabled: 1, sms: 1, call: 1, number: '0900000004' }]),
      },
      queue: [{ key: 'set_low_battery', name: 'set_low_battery', args: { on: true, level: 30 }, at: ago(40 * MIN), expires: ago(40 * MIN - 24 * HOUR) }],
      queue_done: [{ key: 'set_fall', name: 'set_fall', args: { on: true, sens: 6, call: true }, result: 0, at: ago(5 * HOUR), done_at: ago(4 * HOUR) }],
    },
  };

  return { devices, positions, alarms, zones, zoneEvents, health: [
    { id: '2', device: SMART_IDS.kim, ts: ago(18 * MIN), kind: 'bphrt', v1: null, v2: null, v3: '72' },
    { id: '1', device: SMART_IDS.kim, ts: ago(40 * MIN), kind: 'spo2', v1: '97', v2: null, v3: null },
  ] as RawRow[], state: {
    [SMART_IDS.mai]: {
      latest: {
        FALLDOWN: { args: ['1', '0'], ts: ago(2 * HOUR), source: 'dashboard' },
        SOS: { args: ['0900000005', '0900000006', ''], ts: ago(2 * HOUR), source: 'dashboard' },
      },
      phonebook: [] as RawRow[],
    },
  } as Record<string, { latest: Record<string, RawRow>; phonebook: RawRow[] }>, eview, radar: {
    [SMART_IDS.room]: {
      ts: ago(10 * MIN),
      settings: { install_height: 2.2, work_range: 6, fall_timer: 45, fall_mode: 0, heatmap_enable: 0 },
      live: { info: { version: '02.04.01.00' }, presence: { present: true, time: ago(1 * MIN) }, wifi_dbm: -52 },
    },
  } as Record<string, { ts: string | null; settings: RawRow; live: RawRow }>, welfareEvents: [] as RawRow[] };
}
