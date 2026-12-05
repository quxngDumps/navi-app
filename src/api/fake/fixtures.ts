// Synthetic sample data for the fake API (development, tests, demo mode). Everything here is invented: device IDs,
// IMEI/ICCID/IMSI, phone numbers and coordinates (a generic spot in central Hanoi, not anyone's home). Never paste
// payloads from the live server into this file. Values mimic the server's quirks: numbers as strings, nulls.

export const DEMO_IDS = {
  grandma: '1000000001',
  child: '1000000002',
  /** EView pendant (EVIEW.md): online, at home by its beacon, every settings group. */
  grandpa: '860000000000001',
  /** EView device: offline, no volume group, one change waiting in the queue. */
  nana: '860000000000002',
  /** AeroSense room radar (RADAR.md): hex ID, no position or battery. */
  room: 'A1B2C3D4E5F6',
} as const;

/** A point in central Hanoi; positions are small offsets from it. */
export const BASE = { lat: 21.0285, lon: 105.8542 };

const MIN = 60_000;
const HOUR = 60 * MIN;

export const isoAgo = (now: number, ms: number) => new Date(now - ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

export type RawRow = Record<string, unknown>;

export function initialData(now: number) {
  const ago = (ms: number) => isoAgo(now, ms);
  const devices: RawRow[] = [
    {
      id: DEMO_IDS.grandma, name: 'Bà nội', first_seen: ago(40 * 24 * HOUR), last_seen: ago(2 * MIN),
      battery: '81', steps: '2345', imei: '860000000000101', iccid: '8984000000000000001', imsi: '452000000000001',
      model: 'g601x', firmware: 'FAKE_FIRMWARE_V1',
      position: { ts: ago(5 * MIN), source: 'lbs', provider: 'here', lat: '21.0291', lon: '105.8536', accuracy: '16.0' },
      online: true,
    },
    {
      id: DEMO_IDS.child, name: null, first_seen: ago(10 * 24 * HOUR), last_seen: ago(2 * HOUR + 5 * MIN),
      battery: '17', steps: '0', imei: '860000000000102', iccid: '8984000000000000002', imsi: '452000000000002',
      model: 'g601x', firmware: 'FAKE_FIRMWARE_V1',
      position: { ts: ago(2 * HOUR + 10 * MIN), source: 'gps', provider: null, lat: '21.0312', lon: '105.8490', accuracy: null },
      online: false,
    },
    {
      id: DEMO_IDS.grandpa, name: 'Ông nội', first_seen: ago(20 * 24 * HOUR), last_seen: ago(3 * MIN),
      battery: '64', steps: '0', imei: null, model: null, firmware: null, protocol: 'eview',
      position: { ts: ago(12 * MIN), source: 'lbs', provider: 'beacon', lat: '21.0287', lon: '105.8545', accuracy: '10' },
      online: true,
    },
    {
      id: DEMO_IDS.nana, name: 'Bà ngoại', first_seen: ago(5 * 24 * HOUR), last_seen: ago(3 * HOUR),
      battery: '38', steps: '0', imei: null, model: null, firmware: null, protocol: 'eview',
      position: { ts: ago(3 * HOUR), source: 'lbs', provider: 'here', lat: '21.0262', lon: '105.8571', accuracy: '120' },
      online: false,
    },
    {
      id: DEMO_IDS.room, name: 'Phòng ngủ của bà', first_seen: ago(10 * 24 * HOUR), last_seen: ago(1 * MIN),
      battery: null, steps: null, imei: null, model: 'AeroSense radar', firmware: '01.02.03.04', protocol: 'radar',
      position: null, online: true,
    },
  ];

  // A walk around the base point over the last 24 h for the history screen.
  const positions: RawRow[] = [];
  for (let i = 0; i < 48; i++) {
    const t = 24 * HOUR - i * 30 * MIN;
    const a = (i / 48) * Math.PI * 2;
    const gps = i % 5 === 0;
    positions.push({
      device: DEMO_IDS.grandma, ts: ago(t), source: gps ? 'gps' : 'lbs', provider: gps ? null : 'here',
      lat: (BASE.lat + Math.sin(a) * 0.004).toFixed(6), lon: (BASE.lon + Math.cos(a) * 0.005).toFixed(6),
      accuracy: gps ? null : String(20 + ((i * 37) % 300)),
    });
  }

  const alarms: RawRow[] = [
    { id: '41', device: DEMO_IDS.grandma, ts: ago(3 * HOUR), kind: 'REMOVED', lat: null, lon: null, status: '00000000' },
    { id: '40', device: DEMO_IDS.grandma, ts: ago(26 * HOUR), kind: 'SOS,LOW_BATTERY', lat: '21.0290', lon: '105.8540', status: '00010001' },
    { id: '39', device: DEMO_IDS.child, ts: ago(5 * HOUR), kind: 'LOW_BATTERY', lat: null, lon: null, status: '00000001' },
    { id: '38', device: DEMO_IDS.grandma, ts: ago(3 * 24 * HOUR), kind: 'FALL_or_HR_bit22', lat: null, lon: null, status: '00400000' },
    // EView: an SOS that was ended on the device, and a record uploaded late (historical: never a live alert).
    { id: '52', device: DEMO_IDS.grandpa, ts: ago(47 * MIN), kind: 'SOS_END', lat: null, lon: null, historical: 0 },
    { id: '51', device: DEMO_IDS.grandpa, ts: ago(50 * MIN), kind: 'SOS', lat: '21.0287', lon: '105.8545', historical: 0 },
    { id: '50', device: DEMO_IDS.grandpa, ts: ago(9 * HOUR), kind: 'NO_MOTION', lat: null, lon: null, historical: 1 },
    { id: '49', device: DEMO_IDS.nana, ts: ago(3 * HOUR), kind: 'LOW_BATTERY', lat: null, lon: null, historical: 0 },
  ];

  // AeroSense radar detects falls only: one the person cancelled by standing up.
  alarms.unshift(
    { id: '61', device: DEMO_IDS.room, ts: ago(3 * 24 * HOUR - 2 * MIN), kind: 'FALL_CANCEL', lat: null, lon: null, historical: 0 },
    { id: '60', device: DEMO_IDS.room, ts: ago(3 * 24 * HOUR), kind: 'FALL', lat: null, lon: null, historical: 0 },
  );

  const zones: RawRow[] = [
    { id: '1', name: 'Nhà', lat: '21.0289', lon: '105.8540', radius: '150', device: '', active: '1' },
    { id: '2', name: 'Công viên', lat: '21.0330', lon: '105.8500', radius: '300', device: DEMO_IDS.grandma, active: '1' },
  ];

  const zoneEvents: RawRow[] = [
    { id: '12', zone_id: '1', zone_name: 'Nhà', device: DEMO_IDS.grandma, ts: ago(40 * MIN), kind: 'enter', lat: '21.0291', lon: '105.8536', accuracy: '16' },
    { id: '11', zone_id: '1', zone_name: 'Nhà', device: DEMO_IDS.grandma, ts: ago(2 * HOUR), kind: 'exit', lat: '21.0310', lon: '105.8520', accuracy: null },
    { id: '10', zone_id: '1', zone_name: 'Nhà', device: DEMO_IDS.child, ts: ago(6 * HOUR), kind: 'exit', lat: '21.0312', lon: '105.8490', accuracy: null },
  ];

  const health: RawRow[] = [
    { id: '7', device: DEMO_IDS.grandma, ts: ago(4 * HOUR), kind: 'bphrt', v1: '128', v2: '82', v3: '74' },
    { id: '6', device: DEMO_IDS.grandma, ts: ago(5 * HOUR), kind: 'bphrt', v1: '0', v2: '0', v3: '0' },
    { id: '5', device: DEMO_IDS.grandma, ts: ago(20 * HOUR), kind: 'spo2', v1: '97', v2: '0', v3: '0' },
  ];

  const state: Record<string, { latest: Record<string, RawRow>; phonebook: RawRow[] }> = {
    [DEMO_IDS.grandma]: {
      latest: {
        FALLDOWN: { args: ['1', '1'], ts: ago(2 * 24 * HOUR), source: 'dashboard' },
        REMOVE: { args: ['1'], ts: ago(2 * 24 * HOUR), source: 'dashboard' },
        PROFILE: { args: ['1'], ts: ago(5 * HOUR), source: 'vendor app' },
        UPLOAD: { args: ['600'], ts: ago(6 * 24 * HOUR), source: 'vendor app' },
        SOS: { args: ['0900000001', '0900000002', ''], ts: ago(9 * 24 * HOUR), source: 'vendor app' },
        REMIND: { args: ['07:30-1-2', '12:00-0-1', '20:00-1-3-0111110'], ts: ago(9 * 24 * HOUR), source: 'vendor app' },
        PEDO: { args: ['1'], ts: ago(9 * 24 * HOUR), source: 'vendor app' },
        LK: { args: [], ts: ago(2 * MIN), source: 'watch' },
      },
      phonebook: [
        { slot: '1', name: 'Con trai', number: '0900000001', ts: ago(9 * 24 * HOUR) },
        { slot: '2', name: 'Con gái', number: '0900000002', ts: ago(9 * 24 * HOUR) },
      ],
    },
    [DEMO_IDS.child]: { latest: {}, phonebook: [] },
  };

  const contacts = (filled: RawRow[]) =>
    Array.from({ length: 10 }, (_, i) => filled[i] ?? { slot: i + 1, enabled: 0, sms: 0, call: 0, number: '' });

  // EView settings as GET /api/settings returns them (EVIEW.md §4); a missing group = not supported by the model.
  const eview: Record<string, { ts: string | null; settings: RawRow; queue: RawRow[]; queue_done: RawRow[] }> = {
    [DEMO_IDS.grandpa]: {
      ts: ago(2 * HOUR),
      settings: {
        fall: { on: 1, call: 1, sens: 5 },
        no_motion: { on: 0, call: 0, minutes: 30 },
        tilt: { on: 0, dial: 0, angle: 45, seconds: 30 },
        overspeed: { on: 0, kmh: 80 },
        low_battery: { on: 1, level: 20 },
        power: { alert_on: 1, alert_off: 1, sms_on: 0, sms_off: 0, voice: 1 },
        report: { heartbeat_on: 1, heartbeat_s: 600, moving_s: 600, still_s: 3600, mode: 2 },
        volume: { ring: 100, speaker: 80, mic: 12 },
        dnd: { on: 0, start: '22:00', end: '06:00' },
        switches: { led: 1, voice: 1, vibration: 1, sos_speaker: 1, side_speaker: 1, sos_voice: 0, cell_loc: 1, wifi_loc: 1, ble_loc: 1, home_beacon: 1, home_wifi: 1, ble_stay: 1, ble_always: 1, activity: 1, steps: 1, auto_update: 0, agps: 1 },
        welfare: { on: 1, interval_s: 3600, warning_s: 300, call: 1 },
        gps: 1,
        clocks: [
          { index: 1, on: 1, time: '07:30', days: 127, seconds: 30, ring: 1 },
          { index: 2, on: 0, time: '12:00', days: 127, seconds: 30, ring: 1 },
          { index: 3, on: 1, time: '20:00', days: 127, seconds: 30, ring: 1 },
        ],
        contacts: contacts([
          { slot: 1, enabled: 1, sms: 1, call: 1, number: '0900000001' },
          { slot: 2, enabled: 1, sms: 0, call: 1, number: '0900000002' },
        ]),
      },
      queue: [],
      queue_done: [],
    },
    [DEMO_IDS.nana]: {
      ts: ago(26 * HOUR),
      settings: {
        fall: { on: 1, call: 0, sens: 3 },
        low_battery: { on: 1, level: 15 },
        report: { heartbeat_on: 1, heartbeat_s: 600, moving_s: 600, still_s: 3600, mode: 2 },
        dnd: { on: 0, start: '22:00', end: '06:00' },
        welfare: { on: 0, interval_s: 0 },
        contacts: contacts([{ slot: 1, enabled: 1, sms: 1, call: 1, number: '0900000003' }]),
      },
      queue: [{ key: 'set_low_battery', name: 'set_low_battery', args: { on: true, level: 30 }, at: ago(40 * MIN), expires: ago(40 * MIN - 24 * HOUR) }],
      queue_done: [
        { key: 'set_fall', name: 'set_fall', args: { on: true, sens: 3, call: false }, result: 0, at: ago(27 * HOUR), done_at: ago(26 * HOUR) },
      ],
    },
  };

  // Radar settings and live data as GET /api/settings returns them (RADAR.md).
  const radar: Record<string, { ts: string | null; settings: RawRow; live: RawRow }> = {
    [DEMO_IDS.room]: {
      ts: ago(20 * MIN),
      settings: { install_height: 1.8, work_range: 5, fall_timer: 60, fall_mode: 0, invade_enable: 1, heatmap_enable: 0 },
      live: { info: { version: '01.02.03.04' }, presence: { present: true, time: ago(1 * MIN) }, headcount: 1, wifi_dbm: -58 },
    },
  };

  const welfareEvents: RawRow[] = [];

  return { devices, positions, alarms, zones, zoneEvents, health, state, eview, radar, welfareEvents };
}
