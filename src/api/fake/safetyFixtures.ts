// Synthetic lone-worker sample fixtures for Navi Safety.
import { DEMO_IDS, isoAgo, type RawRow } from './fixtures';
import { DEMO_SUPERVISOR, type Event, type State } from './fakeIncidents';

const MIN = 60_000;
const HOUR = 60 * MIN;

export function initialSafetyData(now: number) {
  const ago = (ms: number) => isoAgo(now, ms);

  const devices: RawRow[] = [
    {
      id: DEMO_IDS.grandpa,
      name: 'BV. Hùng',
      person_id: 1,
      company_id: 1,
      team_id: 1,
      team: 'Team 1',
      role: 'Bảo vệ ca đêm',
      site: 'Kho vật tư A',
      first_seen: ago(15 * 24 * HOUR),
      setup_at: ago(30 * 24 * HOUR),
      last_seen: ago(3 * MIN),
      battery: '72',
      steps: '3200',
      imei: null,
      model: null,
      firmware: null,
      protocol: 'eview',
      position: {
        ts: ago(5 * MIN),
        source: 'lbs',
        provider: 'beacon',
        lat: '21.0287',
        lon: '105.8545',
        accuracy: '10',
      },
      online: true,
    },
    {
      id: DEMO_IDS.nana,
      name: 'GS. Lan',
      person_id: 2,
      company_id: 1,
      team_id: 2,
      team: 'Team 2',
      role: 'Giám sát an toàn',
      site: 'KCN Bắc Thăng Long',
      first_seen: ago(12 * 24 * HOUR),
      setup_at: ago(30 * 24 * HOUR),
      last_seen: ago(4 * HOUR),
      battery: '45',
      steps: '0',
      imei: null,
      model: null,
      firmware: null,
      protocol: 'eview',
      position: {
        ts: ago(4 * HOUR),
        source: 'lbs',
        provider: 'here',
        lat: '21.0250',
        lon: '105.8580',
        accuracy: '100',
      },
      online: false,
    },
    // A device that was set up before and then released by its person: unassigned, but the wizard has nothing to do for it.
    {
      id: '860000000000098',
      name: null,
      person_id: null,
      company_id: 1,
      first_seen: ago(12 * 24 * HOUR),
      setup_at: ago(10 * 24 * HOUR),
      last_seen: ago(3 * HOUR),
      battery: '55',
      steps: null,
      imei: null,
      model: null,
      firmware: null,
      protocol: 'eview',
      position: null,
      online: false,
    },
    // A device that reported in after its server SMS and is still nobody's (the "new devices" inbox).
    {
      id: '860000000000099',
      name: null,
      person_id: null,
      company_id: null,
      first_seen: ago(8 * MIN),
      setup_at: null,
      last_seen: ago(2 * MIN),
      battery: '88',
      steps: null,
      imei: null,
      model: null,
      firmware: null,
      protocol: 'eview',
      position: null,
      online: true,
    },
    // Two more that connected for the first time the same day: a batch of new devices, so the picker has something to choose from.
    {
      id: '860000000000097',
      name: null,
      person_id: null,
      company_id: null,
      first_seen: ago(25 * MIN),
      setup_at: null,
      last_seen: ago(6 * MIN),
      battery: '64',
      steps: null,
      imei: null,
      model: null,
      firmware: null,
      protocol: 'eview',
      position: null,
      online: true,
    },
    {
      id: '860000000000096',
      name: null,
      person_id: null,
      company_id: null,
      first_seen: ago(40 * MIN),
      setup_at: null,
      last_seen: ago(11 * MIN),
      battery: '31',
      steps: null,
      imei: null,
      model: null,
      firmware: null,
      protocol: 'eview',
      position: null,
      online: false,
    },
  ];

  // Patrol breadcrumb trail for KS. Minh over the shift (last 12 hours)
  const positions: RawRow[] = [];
  for (let i = 0; i < 48; i++) {
    const t = 12 * HOUR - i * 15 * MIN;
    const a = (i / 48) * Math.PI * 2;
    const gps = i % 3 === 0;
    positions.push({
      device: DEMO_IDS.grandma,
      ts: ago(t),
      source: gps ? 'gps' : 'lbs',
      provider: gps ? null : 'here',
      lat: (21.0315 + Math.sin(a) * 0.003).toFixed(6),
      lon: (105.8512 + Math.cos(a) * 0.004).toFixed(6),
      accuracy: gps ? null : String(15 + ((i * 23) % 150)),
    });
  }

  const alarms: RawRow[] = [
    {
      id: '105',
      device: DEMO_IDS.grandpa,
      ts: ago(18 * MIN),
      kind: 'NO_MOTION',
      lat: '21.0287',
      lon: '105.8545',
      status: '00000000',
      historical: 0,
    },
    {
      id: '104',
      device: DEMO_IDS.child,
      ts: ago(2 * HOUR + 10 * MIN),
      kind: 'LOW_BATTERY,OUT_OF_FENCE',
      lat: '21.0340',
      lon: '105.8465',
      status: '00000001',
      historical: 0,
    },
    {
      id: '103',
      device: DEMO_IDS.grandma,
      ts: ago(4 * HOUR),
      kind: 'WELFARE_CHECKIN',
      lat: '21.0315',
      lon: '105.8512',
      status: '00000000',
      historical: 0,
    },
    {
      id: '102',
      device: DEMO_IDS.grandpa,
      ts: ago(6 * HOUR),
      kind: 'WELFARE_CHECKIN',
      lat: '21.0287',
      lon: '105.8545',
      status: '00000000',
      historical: 0,
    },
    // The device itself reported this worker's check-in as overdue (server-reported, not inferred).
    {
      id: '120',
      device: '860000000000006',
      ts: ago(35 * MIN),
      kind: 'WELFARE',
      lat: null,
      lon: null,
      status: '00000000',
      historical: 0,
    },
  ];

  const zones: RawRow[] = [
    {
      id: '1',
      name: 'Công trường Tây Hồ',
      lat: '21.0315',
      lon: '105.8512',
      radius: '250',
      device: '',
      active: '1',
    },
    {
      id: '2',
      name: 'Kho vật tư A',
      lat: '21.0287',
      lon: '105.8545',
      radius: '300',
      device: '',
      active: '1',
    },
    {
      id: '3',
      name: 'Tuyến cáp kỹ thuật B1',
      lat: '21.0340',
      lon: '105.8465',
      radius: '200',
      device: DEMO_IDS.child,
      active: '1',
    },
    {
      id: '4',
      name: 'KCN Bắc Thăng Long',
      lat: '21.0262',
      lon: '105.8571',
      radius: '300',
      device: '',
      active: '1',
    },
  ];

  const zoneEvents: RawRow[] = [
    {
      id: '201',
      zone_id: '1',
      zone_name: 'Công trường Tây Hồ',
      device: DEMO_IDS.grandma,
      ts: ago(25 * MIN),
      kind: 'enter',
      lat: '21.0315',
      lon: '105.8512',
      accuracy: '8',
    },
    {
      id: '202',
      zone_id: '3',
      zone_name: 'Tuyến cáp kỹ thuật B1',
      device: DEMO_IDS.child,
      ts: ago(2 * HOUR + 10 * MIN),
      kind: 'exit',
      lat: '21.0340',
      lon: '105.8465',
      accuracy: null,
    },
  ];

  const health: RawRow[] = [
    { id: '301', device: DEMO_IDS.grandma, ts: ago(1 * HOUR), kind: 'bphrt', v1: '122', v2: '78', v3: '76' },
    { id: '302', device: DEMO_IDS.grandma, ts: ago(3 * HOUR), kind: 'spo2', v1: '98', v2: '0', v3: '0' },
  ];

  const state: Record<string, { latest: Record<string, RawRow>; phonebook: RawRow[] }> = {
    [DEMO_IDS.grandma]: {
      latest: {
        FALLDOWN: { args: ['1', '1'], ts: ago(24 * HOUR), source: 'dashboard' },
        LK: { args: [], ts: ago(1 * MIN), source: 'watch' },
      },
      phonebook: [
        { slot: '1', name: 'Điều độ viên', number: '0901234567', ts: ago(24 * HOUR) },
        { slot: '2', name: 'Đội trưởng An toàn', number: '0907654321', ts: ago(24 * HOUR) },
      ],
    },
    [DEMO_IDS.child]: { latest: {}, phonebook: [] },
  };

  const contacts = (filled: RawRow[]) =>
    Array.from({ length: 10 }, (_, i) => filled[i] ?? { slot: i + 1, enabled: 0, sms: 0, call: 0, number: '' });

  const eview: Record<string, { ts: string | null; settings: RawRow; queue: RawRow[]; queue_done: RawRow[] }> = {
    [DEMO_IDS.grandpa]: {
      ts: ago(1 * HOUR),
      settings: {
        fall: { on: 1, call: 1, sens: 5 },
        no_motion: { on: 1, call: 1, minutes: 15 },
        tilt: { on: 1, dial: 1, angle: 45, seconds: 30 },
        overspeed: { on: 0, kmh: 80 },
        low_battery: { on: 1, level: 20 },
        power: { alert_on: 1, alert_off: 1, sms_on: 0, sms_off: 0, voice: 1 },
        report: { heartbeat_on: 1, heartbeat_s: 300, moving_s: 300, still_s: 1800, mode: 2 },
        volume: { ring: 100, speaker: 90, mic: 14 },
        dnd: { on: 0, start: '22:00', end: '06:00' },
        switches: { led: 1, voice: 1, vibration: 1, sos_speaker: 1, side_speaker: 1, sos_voice: 0, cell_loc: 1, wifi_loc: 1, ble_loc: 1, home_beacon: 1, home_wifi: 1, ble_stay: 1, ble_always: 1, activity: 1, steps: 1, auto_update: 0, agps: 1 },
        welfare: { on: 1, interval_s: 3600, warning_s: 300, call: 1 },
        gps: 1,
        contacts: contacts([
          { slot: 1, enabled: 1, sms: 1, call: 1, number: '0901234567' },
          { slot: 2, enabled: 1, sms: 0, call: 1, number: '0907654321' },
        ]),
      },
      queue: [],
      queue_done: [],
    },
    [DEMO_IDS.nana]: {
      ts: ago(10 * HOUR),
      settings: {
        fall: { on: 1, call: 1, sens: 4 },
        no_motion: { on: 1, call: 0, minutes: 30 },
        tilt: { on: 1, dial: 0, angle: 45, seconds: 30 },
        welfare: { on: 0, interval_s: 0 },
        low_battery: { on: 1, level: 20 },
        power: { alert_on: 1, alert_off: 1, sms_on: 0, sms_off: 0, voice: 1 },
        report: { heartbeat_on: 1, heartbeat_s: 600, moving_s: 600, still_s: 3600, mode: 2 },
        dnd: { on: 0, start: '22:00', end: '06:00' },
        contacts: contacts([{ slot: 1, enabled: 1, sms: 1, call: 1, number: '0901234567' }]),
      },
      queue: [],
      queue_done: [],
    },
  };

  // Navi Safety has no AeroSense room sensors, so there is no radar data.
  const radar: Record<string, { ts: string | null; settings: RawRow; live: RawRow }> = {};

  const welfareEvents: RawRow[] = [];

  // More workers so lists, groups and the map have something to scroll (all invented).
  const extra: { id: string; name: string; role: string; site: string; team: 1 | 2; seen: number; battery: string; online: boolean; lat: number; lon: number; phone: string | null }[] = [
    { id: '860000000000003', name: 'KS. Quân', role: 'Kỹ sư hiện trường', site: 'Công trường Tây Hồ', team: 1, seen: 2 * MIN, battery: '88', online: true, lat: 21.0315, lon: 105.8512, phone: '0912000003' },
    { id: '860000000000004', name: 'CN. Thảo', role: 'Công nhân vận hành', site: 'KCN Bắc Thăng Long', team: 2, seen: 6 * MIN, battery: '64', online: true, lat: 21.0262, lon: 105.8571, phone: '0912000004' },
    { id: '860000000000005', name: 'BV. Dũng', role: 'Bảo vệ cổng chính', site: 'Kho vật tư A', team: 1, seen: 1 * MIN, battery: '17', online: true, lat: 21.0291, lon: 105.8538, phone: '0912000005' },
    { id: '860000000000006', name: 'KT. Phúc', role: 'Kỹ thuật viên cáp', site: 'Tuyến cáp kỹ thuật B1', team: 2, seen: 2 * HOUR + 20 * MIN, battery: '52', online: false, lat: 21.0338, lon: 105.8470, phone: '0912000006' },
    { id: '860000000000007', name: 'GS. Hạnh', role: 'Giám sát ca', site: 'Khu kỹ thuật B2', team: 1, seen: 4 * MIN, battery: '9', online: true, lat: 21.0268, lon: 105.8488, phone: null },
  ];
  extra.forEach((w, i) => {
    devices.push({
      id: w.id, name: w.name, person_id: 10 + i, company_id: 1, team_id: w.team, team: `Team ${w.team}`, role: w.role, site: w.site, phone: w.phone,
      first_seen: ago(14 * 24 * HOUR), setup_at: ago(30 * 24 * HOUR), last_seen: ago(w.seen), battery: w.battery, steps: String(900 + i * 700),
      imei: null, model: null, firmware: null, protocol: 'eview',
      position: { ts: ago(w.seen + 2 * MIN), source: 'lbs', provider: 'beacon', lat: String(w.lat), lon: String(w.lon), accuracy: '20' },
      online: w.online,
    });
    eview[w.id] = { ...JSON.parse(JSON.stringify(eview[DEMO_IDS.grandpa])), ts: ago(2 * HOUR) };
  });

  // Only EView workers remain. Rows that referenced the removed g601x watches go with them.
  const removed = new Set<string>([DEMO_IDS.grandma, DEMO_IDS.child]);
  const keep = (rows: RawRow[]) => rows.filter(r => !removed.has(String(r.device)));
  const keepState = Object.fromEntries(Object.entries(state).filter(([id]) => !removed.has(id)));
  return { devices, positions: keep(positions), alarms: keep(alarms), zones: zones.filter(z => !removed.has(String(z.device))), zoneEvents: keep(zoneEvents), health: keep(health), state: keepState, eview, radar, welfareEvents: keep(welfareEvents) };
}

/**
 * A week of already handled incidents for the demo, so the HSE summary has something to summarise (all invented).
 * Each: worker, kind, days ago, minutes to accept, minutes to close, outcome.
 */
const HISTORY: [string, string, number, number, number, string][] = [
  ['860000000000003', 'FALL', 5.0, 2, 25, 'assisted'],
  ['860000000000004', 'SOS', 4.2, 1, 40, 'assisted'],
  ['860000000000005', 'FALL', 4.0, 9, 30, 'false_alarm'],
  ['860000000000005', 'NO_MOTION', 3.1, 3, 20, 'false_alarm'],
  ['860000000000003', 'FALL', 2.3, 4, 50, 'handed_over'],
  ['860000000000006', 'TILT', 2.0, 12, 80, 'no_help_needed'],
  ['860000000000007', 'SOS', 1.1, 1, 35, 'assisted'],
  ['860000000000004', 'FALL', 0.8, 2, 15, 'false_alarm'],
];

// Where each worker usually is (their site), so an old alarm has a believable place.
const HOME: Record<string, [number, number]> = {
  '860000000000003': [21.0315, 105.8512],
  '860000000000004': [21.0262, 105.8571],
  '860000000000005': [21.0291, 105.8538],
  '860000000000006': [21.0338, 105.8470],
  '860000000000007': [21.0268, 105.8488],
};
// Alarms raised without a fix of their own (indoors): the app looks for the nearest recorded position instead.
const NO_FIX = new Set([3, 7]);

export function safetyIncidentHistory(now: number) {
  const positions: RawRow[] = [];
  const alarms: RawRow[] = [];
  const entries: { id: string; state: State; events: Event[] }[] = [];
  HISTORY.forEach(([device, kind, days, accept, close, outcome], i) => {
    const id = String(300 + i);
    const t0 = now - days * 86400_000;
    const iso = (ms: number) => isoAgo(now, now - ms);
    const [baseLat, baseLon] = HOME[device] ?? [21.0285, 105.8542];
    const jitter = ((i * 37) % 9) * 0.0002;
    const here = { lat: (baseLat + jitter).toFixed(6), lon: (baseLon - jitter).toFixed(6) };
    const noFix = NO_FIX.has(i);
    alarms.push({ id, device, ts: iso(t0), kind, lat: noFix ? null : here.lat, lon: noFix ? null : here.lon, status: '00000000', historical: 0 });
    // The device still reported a position a few minutes before such an alarm.
    if (noFix) positions.push({ device, ts: iso(t0 - 4 * 60_000), source: 'gps', provider: null, lat: here.lat, lon: here.lon, accuracy: null });
    const ackAt = iso(t0 + accept * 60_000);
    const doneAt = iso(t0 + close * 60_000);
    entries.push({
      id,
      state: { ack_at: ackAt, ack_by: DEMO_SUPERVISOR, owner: DEMO_SUPERVISOR, resolved_at: doneAt, resolved_by: DEMO_SUPERVISOR, outcome },
      events: [
        { id: String(9000 + i * 2), ts: ackAt, actor: DEMO_SUPERVISOR, type: 'ack', data: null },
        { id: String(9001 + i * 2), ts: doneAt, actor: DEMO_SUPERVISOR, type: 'resolve', data: { outcome, note: null } },
      ],
    });
  });
  return { alarms, entries, positions };
}
