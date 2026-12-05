// In-memory stand-in for the tracker server, used by APP_VARIANT=fake, demo mode and tests. It returns raw rows in
// the server's shape (numbers as strings) and parses them with the same schemas as HttpApi, so the lenient parsing
// is exercised too. Watch replies are scheduled a few seconds after a command and become visible through
// events() once the clock passes them, like the real watch answering over TCP.
import type { Account } from '../account';
import type { AnchorInput, ApiClient, CommandArgs, CommandName, DeviceSetupInput, EventsQuery, IncidentEventInput, InviteInput, IncidentOutcome, PersonInput, Range, ZoneInput } from '../client';
import { ApiError } from '../errors';
import {
  alarmsSchema,
  commandResultSchema,
  deviceSetupResultSchema,
  inviteSchema,
  deviceDetailSchema,
  devicesSchema,
  eventsSchema,
  healthListSchema,
  incidentDetailSchema,
  peopleSchema,
  positionsSchema,
  reportsSchema,
  serverIncidentsSchema,
  settingsSchema,
  stateSchema,
  stepsDailySchema,
  welfareEventsResponseSchema,
  assigneesSchema,
  zoneEventsSchema,
  zonesSchema,
  type LocationAnchor,
  type Person,
} from '../schemas';
import { BASE, DEMO_IDS, initialData, isoAgo, type RawRow } from './fixtures';
import { DEMO_ROLES, type DemoRole } from './demoAccounts';
import { FakeIncidents } from './fakeIncidents';
import { initialSafetyData, safetyIncidentHistory } from './safetyFixtures';
import { initialSmartData } from './smartFixtures';
import { isSafetyVariant, isSmartVariant } from '@/config/variant';

type Pending = { at: number; apply: () => void };

export type FakeOptions = {
  now?: () => number;
  /** Simulated network delay per call (ms). */
  latency?: number;
  /** Seconds until the watch answers a command. */
  replyAfter?: number;
};

// First token of the frame each command sends (mirrors command_defs() in web/api.php).
const FRAME: Record<CommandName, string> = {
  locate: 'CR', find: 'FIND', upload: 'UPLOAD', profile: 'profile', fall: 'FALLDOWN', remove: 'REMOVE',
  safe_mode: 'DEVREFUSEPHONESWITCH', sos: 'SOS', alarms: 'REMIND', phonebook_set: 'PHBX', phonebook_del: 'DPHBX',
  pedo: 'PEDO', sedentary: 'SEDENTARY', heart: 'hrtstart', temp_once: 'BODYTEMP2',
  // EView commands have no frame text; the server reports the command name as `content` (EVIEW.md §5).
  track: 'track', config_read: 'config_read', set_fall: 'set_fall', set_no_motion: 'set_no_motion',
  set_tilt: 'set_tilt', set_motion: 'set_motion', set_overspeed: 'set_overspeed',
  set_low_battery: 'set_low_battery', set_report: 'set_report', set_volume: 'set_volume', set_dnd: 'set_dnd', set_timezone: 'set_timezone', set_mode: 'set_mode',
  set_switches: 'set_switches', set_clock: 'set_clock', set_welfare: 'set_welfare',
  set_sos: 'set_sos', set_continue_locate: 'set_continue_locate', set_phone_switches: 'set_phone_switches',
  set_buttons: 'set_buttons', set_name_in_sms: 'set_name_in_sms', set_heart_rate: 'set_heart_rate',
  set_spo2: 'set_spo2', set_medical_id: 'set_medical_id', set_beacon_list: 'set_beacon_list',
  clear_beacon_slot: 'clear_beacon_slot', set_home_wifi: 'set_home_wifi', clear_home_wifi: 'clear_home_wifi',
  set_contact: 'set_contact', clear_contact: 'clear_contact',
  set_install_height: 'set_install_height', set_work_range: 'set_work_range', set_fall_timer: 'set_fall_timer',
  set_fall_mode: 'set_fall_mode', set_invade_enable: 'set_invade_enable', set_heatmap_enable: 'set_heatmap_enable',
  reboot: 'reboot', shutdown: 'shutdown', clear_gps: 'clear_gps', scan_wifi: 'scan_wifi',
};

/** EView settings commands: queued while the device is offline, need a settings read first. */
const EVIEW_SETTINGS = new Set<CommandName>([
  'set_fall', 'set_no_motion', 'set_tilt', 'set_motion', 'set_overspeed',
  'set_low_battery', 'set_report', 'set_volume', 'set_dnd', 'set_timezone', 'set_mode', 'set_switches', 'set_clock', 'set_welfare',
  'set_sos', 'set_continue_locate', 'set_phone_switches', 'set_buttons', 'set_name_in_sms', 'set_heart_rate', 'set_spo2', 'set_medical_id',
  'set_beacon_list', 'clear_beacon_slot', 'set_home_wifi', 'clear_home_wifi',
  'set_contact', 'clear_contact',
]);

/**
 * How the fake EView device answers (EVIEW.md §6): 0 = accepted. Ông nội refuses no-motion changes (22: setting not
 * supported on this model) and never answers do-not-disturb changes, so both outcomes can be tried in demo mode.
 */
function eviewAnswer(device: string, command: CommandName, args?: Record<string, unknown>, currentSettings?: RawRow): number | 'timeout' {
  if (command === 'set_no_motion' && device === DEMO_IDS.grandpa && !isSafetyVariant()) return 22;
  if (command === 'set_dnd' && !isSmartVariant()) return 'timeout';
  if (command === 'set_welfare' && currentSettings?.welfare) {
    const w = currentSettings.welfare as RawRow;
    if (w.warning_s === undefined && w.call === undefined && (args?.warning_s !== undefined || args?.call !== undefined)) {
      return 22; // legacy timer-only devices reject warning/call writes (§Welfare settings update)
    }
  }
  return 0;
}

/** AeroSense radar setters (RADAR.md): never queued; an accepted change is read back, then shows in /api/settings. */
const RADAR_SETTINGS: Partial<Record<CommandName, { key: string; arg: string }>> = {
  set_install_height: { key: 'install_height', arg: 'meters' },
  set_work_range: { key: 'work_range', arg: 'meters' },
  set_fall_timer: { key: 'fall_timer', arg: 'value' },
  set_fall_mode: { key: 'fall_mode', arg: 'value' },
  set_invade_enable: { key: 'invade_enable', arg: 'on' },
  set_heatmap_enable: { key: 'heatmap_enable', arg: 'on' },
};

const queueKey = (command: CommandName, args: Record<string, unknown>) =>
  command === 'set_contact' || command === 'clear_contact'
    ? `contact:${String(args.slot)}`
    : command === 'set_clock'
      ? `clock:${String(args.index)}`
      : command;

function frameArgs<C extends CommandName>(command: C, a: CommandArgs[C]): string[] {
  const x = a as Record<string, string | number>;
  switch (command) {
    case 'upload': return [String(x.seconds)];
    case 'profile': return [String(x.mode)];
    case 'fall': return [String(x.on), String(x.call)];
    case 'remove': case 'safe_mode': case 'pedo': return [String(x.on)];
    case 'sedentary': return [String(x.on), String(x.minutes)];
    case 'sos': return [String(x.n1), String(x.n2), String(x.n3)];
    case 'alarms': return [`${x.t1}-${x.on1}-1`, `${x.t2}-${x.on2}-2`, `${x.t3}-${x.on3}-3-${x.mask}`];
    case 'phonebook_set': return [String(x.slot), String(x.name), String(x.number)];
    case 'phonebook_del': return [String(x.slot)];
    case 'heart': return [String(x.mode)];
    default: return [];
  }
}

export class FakeApi implements ApiClient {
  private readonly now: () => number;
  private readonly latency: number;
  private readonly replyAfterMs: number;
  private data: ReturnType<typeof initialData>;
  private events_: (RawRow & { id: string; device: string; at: number })[] = [];
  private pending: Pending[] = [];
  private nextId = 1000;
  private readonly workflow: FakeIncidents;
  private people_: Person[] = [];
  private nextPerson = 100;

  constructor(opts: FakeOptions = {}) {
    this.now = opts.now ?? Date.now;
    this.latency = opts.latency ?? 250;
    this.replyAfterMs = (opts.replyAfter ?? 3) * 1000;
    this.data = isSafetyVariant() ? initialSafetyData(this.now()) : isSmartVariant() ? initialSmartData(this.now()) : initialData(this.now());
    this.people_ = this.data.devices.filter(d => typeof d.person_id === 'number').map(d => ({
      id: Number(d.person_id), name: String(d.name ?? ''), company_id: Number(d.company_id ?? 1), team_id: d.team_id == null ? null : Number(d.team_id),
      team: d.team == null ? null : String(d.team), phone: d.phone == null ? null : String(d.phone), notes: null, devices: [{ id: String(d.id) }],
    }));
    this.workflow = new FakeIncidents(() => this.data.alarms, () => this.data.devices, this.now);
    if (isSafetyVariant()) {
      const history = safetyIncidentHistory(this.now());
      this.data.alarms.push(...history.alarms);
      this.data.positions.push(...history.positions);
      this.workflow.seed(history.entries);
    }
  }

  // ---- helpers ----
  private async tick<T>(fn: () => T): Promise<T> {
    if (this.latency > 0) await new Promise(r => setTimeout(r, this.latency));
    const t = this.now();
    const due = this.pending.filter(p => p.at <= t);
    this.pending = this.pending.filter(p => p.at > t);
    due.forEach(p => p.apply());
    return fn();
  }
  private iso(msAgo = 0) {
    return isoAgo(this.now(), msAgo);
  }
  private findDevice(id: string) {
    const d = this.data.devices.find(x => x.id === id);
    if (!d) throw new ApiError('http', 'unknown device', 404);
    return d;
  }
  private addEvent(device: string, type: string, cmd: string | null, raw = '"fake"') {
    const id = String(++this.nextId);
    this.events_.push({ id, device, ts: this.iso(), type, cmd, raw, at: this.now() });
    return id;
  }
  private isEview(d: RawRow) {
    return d.protocol === 'eview';
  }
  private isRadar(d: RawRow) {
    return d.protocol === 'radar';
  }
  private inRange(ts: string, r: Range) {
    const from = r.from?.getTime() ?? this.now() - 24 * 3600_000;
    const to = r.to?.getTime() ?? this.now();
    const t = Date.parse(ts);
    return t >= from && t <= to;
  }

  // ---- test / demo hooks ----
  /** Adds an alarm row as if the device had just sent it (EView: `historical` = stored offline, uploaded late). */
  injectAlarm(device: string, kind: string, { historical = false, msAgo = 0 }: { historical?: boolean; msAgo?: number } = {}) {
    const id = String(Math.max(0, ...this.data.alarms.map(a => Number(a.id))) + 1);
    this.data.alarms.unshift({ id, device, ts: this.iso(msAgo), kind, lat: null, lon: null, status: '0', historical: historical ? 1 : 0 });
    return id;
  }
  /** Demo only: the watch reports a fresh position and then the alarm, as a real one would. Returns the incident id. */
  simulateIncident(device: string, kind: 'FALL' | 'SOS' | 'NO_MOTION' | 'LOW_BATTERY') {
    const d = this.data.devices.find(x => x.id === device);
    if (!d) throw new ApiError('http', 'unknown device', 404);
    const at = (d.position ?? null) as { lat?: string; lon?: string } | null;
    const lat = at?.lat ?? '21.0287';
    const lon = at?.lon ?? '105.8545';
    d.position = { ts: this.iso(), source: 'gps', provider: 'gps', lat, lon, accuracy: '8' };
    d.last_seen = this.iso();
    d.online = true;
    const id = this.injectAlarm(device, kind);
    const row = this.data.alarms.find(a => a.id === id);
    if (row) { row.lat = lat; row.lon = lon; }
    return id;
  }
  /** Adds a zone event as if the server had just recorded it. */
  injectZoneEvent(device: string, kind: 'enter' | 'exit', zoneName = 'Nhà') {
    const id = String(Math.max(0, ...this.data.zoneEvents.map(e => Number(e.id))) + 1);
    this.data.zoneEvents.unshift({ id, zone_id: '1', zone_name: zoneName, device, ts: this.iso(), kind, lat: null, lon: null, accuracy: null });
    return id;
  }
  /** Adds a welfare event (checkin / checkout) as if received from the live feed. */
  injectWelfareEvent(device: string, kind: 'WELFARE_CHECKIN' | 'WELFARE_CHECKOUT', { msAgo = 0, name }: { msAgo?: number; name?: string } = {}) {
    const d = this.data.devices.find(x => x.id === device);
    const list = (this.data.welfareEvents ??= []);
    const id = String(Math.max(0, ...list.map(e => Number(e.id))) + 1);
    list.push({ id, device, name: name ?? d?.name ?? device, ts: this.iso(msAgo), kind });
    return id;
  }
  /** EView: as if the device had never reported its settings (settings commands answer 409). */
  forgetSettings(device: string) {
    const ev = this.data.eview[device];
    if (ev) ev.ts = null;
  }
  setOnline(device: string, online: boolean, lastSeenMsAgo = 0) {
    const d = this.findDevice(device);
    d.online = online;
    d.last_seen = this.iso(lastSeenMsAgo);
    // An EView device that reconnects receives the waiting changes, oldest first (EVIEW.md §7).
    const ev = this.data.eview[device];
    if (online && ev?.queue.length) {
      for (const q of ev.queue) {
        this.applyEviewSetting(device, q.name as CommandName, q.args as Record<string, unknown>);
        ev.queue_done.unshift({ ...q, result: 0, done_at: this.iso() });
      }
      ev.queue = [];
      ev.queue_done = ev.queue_done.slice(0, 20);
      ev.ts = this.iso();
    }
  }

  // ---- reads ----
  devices() {
    return this.tick(() =>
      devicesSchema.parse(this.data.devices.filter(d => this.visible(d)).sort((a, b) => String(b.last_seen).localeCompare(String(a.last_seen)))),
    );
  }
  device(id: string) {
    return this.tick(() => {
      const d = this.findDevice(id);
      return deviceDetailSchema.parse({
        ...d,
        config: { TY: 'g601x', UL: '600' },
        features: [{ code: 'pb03', name: 'Phone book' }],
        last_report: { ts: d.last_seen, type: 'UD_LTE', battery: d.battery, steps: d.steps, gsm: String(d.gsm ?? '80'), sats: String(d.sats ?? '0'), valid: 'V' },
      });
    });
  }
  positions(id: string, r: Range = {}) {
    return this.tick(() => {
      const d = this.findDevice(id);
      const rows = this.data.positions.filter(p => p.device === id && this.inRange(String(p.ts), r));
      const cur = d.position as RawRow | null;
      if (cur && this.inRange(String(cur.ts), r) && !rows.some(p => p.ts === cur.ts)) rows.push(cur);
      return positionsSchema.parse(rows.sort((a, b) => String(a.ts).localeCompare(String(b.ts))));
    });
  }
  reports(id: string, r: Range = {}) {
    return this.tick(() => {
      const d = this.findDevice(id);
      const rows: RawRow[] = [];
      for (let i = 0; i < 288; i++) {
        const ts = this.iso((287 - i) * 5 * 60_000);
        if (!this.inRange(ts, r)) continue;
        rows.push({ ts, type: i % 2 ? 'LK' : 'UD_LTE', battery: String(Math.max(5, 100 - Math.floor(i / 4))), steps: String(i * 8), gsm: '78', sats: '0' });
      }
      if (rows.length) rows[rows.length - 1]!.battery = d.battery;
      return reportsSchema.parse(rows);
    });
  }
  stepsDaily(id: string, _tz: number, days = 14) {
    return this.tick(() => {
      this.findDevice(id);
      const rows = [];
      for (let i = days - 1; i >= 0; i--) {
        const day = new Date(this.now() - i * 86400_000).toISOString().slice(0, 10);
        rows.push({ day, steps: String(1500 + ((i * 977) % 4000)) });
      }
      return stepsDailySchema.parse(rows);
    });
  }
  alarms(id: string) {
    // Like the current server: ignores since_id (S1 not implemented), newest first, max 200.
    return this.tick(() =>
      alarmsSchema.parse(
        this.data.alarms.filter(a => a.device === id).sort((a, b) => String(b.ts).localeCompare(String(a.ts))).slice(0, 200),
      ),
    );
  }
  health(id: string) {
    return this.tick(() =>
      healthListSchema.parse(this.data.health.filter(h => h.device === id).sort((a, b) => String(b.ts).localeCompare(String(a.ts)))),
    );
  }
  state(id: string) {
    return this.tick(() => {
      this.findDevice(id);
      return stateSchema.parse(this.data.state[id] ?? { latest: {}, phonebook: [] });
    });
  }
  settings(id: string) {
    return this.tick(() => {
      const d = this.findDevice(id);
      const rd = this.data.radar[id];
      if (this.isRadar(d) && rd) return settingsSchema.parse({ protocol: 'radar', ts: rd.ts, online: d.online, settings: rd.settings, live: rd.live });
      const ev = this.data.eview[id];
      if (!this.isEview(d) || !ev) return settingsSchema.parse({ protocol: 'reachfar' });
      return settingsSchema.parse({ protocol: 'eview', ts: ev.ts, online: d.online, settings: ev.settings, queue: ev.queue, queue_done: ev.queue_done });
    });
  }
  queueCancel(id: string, key: string) {
    return this.tick(() => {
      const ev = this.data.eview[id];
      const q = ev?.queue.find(x => x.key === key);
      if (!ev || !q) return false;
      ev.queue = ev.queue.filter(x => x !== q);
      ev.queue_done.unshift({ ...q, result: 'cancelled', done_at: this.iso() });
      return true;
    });
  }
  events(id: string, q: EventsQuery = {}) {
    return this.tick(() => {
      const limit = Math.min(500, Math.max(1, q.limit ?? 100));
      let rows = this.events_.filter(e => e.device === id);
      if (q.hideLk) rows = rows.filter(e => e.type !== 'LK');
      if (q.since) rows = rows.filter(e => Number(e.id) > Number(q.since)).slice(0, limit);
      else rows = [...rows].reverse().slice(0, limit);
      return eventsSchema.parse(rows);
    });
  }
  zones() {
    return this.tick(() => zonesSchema.parse(this.data.zones.filter(z => z.active === '1')));
  }
  zoneEvents(q: { device?: string } = {}) {
    // Like the current server: all devices, newest first, max 100; filtered here as HttpApi does.
    return this.tick(() => {
      const rows = zoneEventsSchema.parse([...this.data.zoneEvents].sort((a, b) => Number(b.id) - Number(a.id)).slice(0, 100));
      return q.device ? rows.filter(e => e.device === q.device) : rows;
    });
  }

  // ---- writes ----
  command<C extends CommandName>(id: string, command: C, args: CommandArgs[C]) {
    return this.tick(() => {
      const d = this.findDevice(id);
      if (this.isRadar(d)) return this.radarCommand(id, d, command, args as Record<string, unknown>);
      if (this.isEview(d) && command !== 'locate') return this.eviewCommand(id, d, command, args as Record<string, unknown>);
      const fargs = frameArgs(command, args);
      const frame = FRAME[command];
      const content = [frame, ...fargs].join(',');
      if (!d.online) {
        return commandResultSchema.parse({ sent: false, content, collector: `device ${id} not connected`, after_event: null });
      }
      const after = String(this.nextId);
      this.recordState(id, command, fargs);
      const at = this.now() + this.replyAfterMs;
      if (command === 'locate') {
        this.pending.push({
          at,
          apply: () => {
            this.addEvent(id, 'UD_LTE', null);
            const p = d.position as RawRow | null;
            const jitter = () => (Math.random() - 0.5) * 0.0006;
            d.position = {
              ts: this.iso(), source: 'lbs', provider: 'here',
              lat: (Number(p?.lat ?? BASE.lat) + jitter()).toFixed(6), lon: (Number(p?.lon ?? BASE.lon) + jitter()).toFixed(6),
              accuracy: String(15 + Math.round(Math.random() * 40)),
            };
            d.last_seen = this.iso();
            this.addEvent(id, 'POSITION', null);
          },
        });
      } else if (command === 'heart') {
        this.pending.push({ at, apply: () => this.addEvent(id, 'OTHER', 'HRTSTART') });
        this.pending.push({
          at: this.now() + 30_000,
          apply: () => this.data.health.unshift({ id: String(++this.nextId), device: id, ts: this.iso(), kind: 'bphrt', v1: '124', v2: '80', v3: '72' }),
        });
      } else {
        this.pending.push({ at, apply: () => this.addEvent(id, 'OTHER', frame.toUpperCase()) });
      }
      return commandResultSchema.parse({ sent: true, content, collector: 'sent', after_event: after });
    });
  }

  /** AeroSense radar (RADAR.md): answers every command with a result code; an offline radar refuses. */
  private radarCommand(id: string, d: RawRow, command: CommandName, args: Record<string, unknown>) {
    const rd = this.data.radar[id];
    const after = String(this.nextId);
    const setting = RADAR_SETTINGS[command];
    if (!d.online || !rd || (!setting && command !== 'config_read' && command !== 'reboot')) {
      return commandResultSchema.parse({ sent: false, queued: false, content: command, collector: `device ${id} not connected`, after_event: after });
    }
    const at = this.now() + this.replyAfterMs;
    if (command === 'config_read') {
      this.pending.push({ at, apply: () => { rd.ts = this.iso(); this.addEvent(id, 'CONFIG_EV', 'config_read', JSON.stringify({ result: 0 })); } });
    } else {
      this.pending.push({ at, apply: () => this.addEvent(id, 'OTHER', command, JSON.stringify({ result: 0 })) });
      if (setting) {
        const raw = args[setting.arg];
        this.pending.push({ at: at + 1500, apply: () => { rd.settings[setting.key] = typeof raw === 'boolean' ? (raw ? 1 : 0) : raw; rd.ts = this.iso(); } });
      } else {
        // reboot: the radar drops off for a few seconds, then reconnects
        this.pending.push({ at: at + 500, apply: () => { d.online = false; } });
        this.pending.push({ at: at + 6000, apply: () => { d.online = true; d.last_seen = this.iso(); } });
      }
    }
    return commandResultSchema.parse({ sent: true, queued: false, content: command, collector: 'sent', after_event: after });
  }

  /** EView (EVIEW.md §5–7): every command gets a result code; settings changes are read back or queued. */
  private eviewCommand(id: string, d: RawRow, command: CommandName, args: Record<string, unknown>) {
    const ev = this.data.eview[id];
    const after = String(this.nextId);
    const isSetting = EVIEW_SETTINGS.has(command);
    if (isSetting && !ev?.ts) throw new ApiError('http', 'The device has not reported this setting yet. Read its settings first.', 409);
    if (!d.online) {
      if (!isSetting || !ev) return commandResultSchema.parse({ sent: false, queued: false, content: command, collector: `device ${id} not connected`, after_event: after });
      const key = queueKey(command, args);
      ev.queue = ev.queue.filter(q => q.key !== key); // the latest value wins
      ev.queue.push({ key, name: command, args, at: this.iso(), expires: this.iso(-24 * 3600_000) });
      return commandResultSchema.parse({ sent: false, queued: true, content: command, collector: 'queued', after_event: after });
    }
    if (command === 'set_welfare') {
      const on = Boolean(args.on);
      const interval = args.interval_s !== undefined ? Number(args.interval_s) : undefined;
      const warning = args.warning_s !== undefined ? Number(args.warning_s) : undefined;
      if (on) {
        if (interval !== undefined && (interval < 600 || interval > 360000)) {
          throw new ApiError('http', 'interval_s must be 600-360000', 400);
        }
      } else {
        if (interval !== undefined && interval !== 0 && (interval < 600 || interval > 360000)) {
          throw new ApiError('http', 'interval_s must be 0 or 600-360000', 400);
        }
      }
      if (warning !== undefined) {
        if (warning < 120 || warning > 600) {
          throw new ApiError('http', 'warning_s must be 120-600', 400);
        }
        if (interval !== undefined && interval - warning < 120) {
          throw new ApiError('http', 'interval_s minus warning_s must be >= 120', 400);
        }
      }
    }
    const at = this.now() + this.replyAfterMs;
    const result = eviewAnswer(id, command, args, ev?.settings);
    if (command === 'config_read') {
      this.pending.push({
        at,
        apply: () => {
          if (ev) ev.ts = this.iso();
          this.addEvent(id, 'CONFIG_EV', 'config_read', JSON.stringify({ result: 0 }));
        },
      });
    } else {
      this.pending.push({ at, apply: () => this.addEvent(id, 'OTHER', command, JSON.stringify({ result })) });
      if (isSetting && result === 0 && ev) {
        // The server reads the changed keys back a moment after the device accepts.
        this.pending.push({
          at: at + 1500,
          apply: () => {
            this.applyEviewSetting(id, command, args);
            ev.ts = this.iso();
          },
        });
      }
    }
    return commandResultSchema.parse({ sent: true, queued: false, content: command, collector: 'sent', after_event: after });
  }

  private applyEviewSetting(id: string, command: CommandName, a: Record<string, unknown>) {
    const s = this.data.eview[id]?.settings;
    if (!s) return;
    const b = (v: unknown) => (v ? 1 : 0);
    switch (command) {
      case 'set_fall': s.fall = { on: b(a.on), call: b(a.call), sens: a.sens }; break;
      case 'set_no_motion': s.no_motion = { on: b(a.on), call: b(a.call), minutes: a.minutes }; break;
      case 'set_tilt': s.tilt = { on: b(a.on), dial: b(a.dial), angle: a.angle, seconds: a.seconds }; break;
      case 'set_motion': s.motion = { on: b(a.on), dial: b(a.dial), active_s: a.active_s, cooldown_s: a.cooldown_s }; break;
      case 'set_overspeed': s.overspeed = { on: b(a.on), kmh: a.kmh }; break;
      case 'set_low_battery': {
        s.low_battery = { on: b(a.on), level: a.level };
        if (s.power && (a.alert_on !== undefined || a.alert_off !== undefined || a.voice !== undefined)) {
          const prevPower = s.power as RawRow;
          s.power = {
            ...prevPower,
            ...(a.alert_on !== undefined ? { alert_on: b(a.alert_on) } : {}),
            ...(a.alert_off !== undefined ? { alert_off: b(a.alert_off) } : {}),
            ...(a.voice !== undefined ? { voice: b(a.voice) } : {}),
          };
        }
        break;
      }
      case 'set_report': {
        const prevReport = (s.report ?? {}) as RawRow;
        s.report = {
          ...prevReport,
          ...(a.moving_s !== undefined ? { moving_s: a.moving_s } : {}),
          ...(a.still_s !== undefined ? { still_s: a.still_s } : {}),
          ...(a.heartbeat_on !== undefined ? { heartbeat_on: b(a.heartbeat_on) } : {}),
          ...(a.heartbeat_s !== undefined ? { heartbeat_s: a.heartbeat_s } : {}),
        };
        break;
      }
      case 'set_volume': if (s.volume) s.volume = { ring: a.ring, speaker: a.speaker, mic: a.mic }; break;
      case 'set_dnd': s.dnd = { on: b(a.on), start: a.start, end: a.end }; break;
      case 'set_timezone': s.timezone = { minutes: a.minutes }; break;
      case 'set_mode': s.report = { ...((s.report ?? {}) as RawRow), mode: a.mode }; break;
      case 'set_welfare': {
        const prev = (s.welfare ?? {}) as RawRow;
        s.welfare = {
          ...prev,
          on: b(a.on),
          ...(a.interval_s !== undefined ? { interval_s: Number(a.interval_s) } : {}),
          ...(a.warning_s !== undefined ? { warning_s: Number(a.warning_s) } : {}),
          ...(a.call !== undefined ? { call: b(a.call) } : {}),
        };
        break;
      }
      case 'set_switches': {
        if (s.switches) {
          const nextSw = { ...(s.switches as RawRow) };
          for (const [k, val] of Object.entries(a)) {
            if (val !== undefined) nextSw[k] = b(val);
          }
          s.switches = nextSw;
        }
        break;
      }
      case 'set_clock': {
        const clocks = (s.clocks as RawRow[] | undefined) ?? [];
        const idx = Number(a.index);
        const updated = { index: idx, on: b(a.on), time: a.time, days: a.days, seconds: a.seconds, ring: a.ring };
        s.clocks = clocks.some(c => Number(c.index) === idx)
          ? clocks.map(c => (Number(c.index) === idx ? updated : c))
          : [...clocks, updated];
        break;
      }
      case 'set_contact':
      case 'clear_contact': {
        const list = s.contacts as RawRow[];
        const slot = Number(a.slot);
        const entry = command === 'set_contact'
          ? { slot, enabled: 1, sms: b(a.sms), call: b(a.call), number: a.number }
          : { slot, enabled: 0, sms: 0, call: 0, number: '' };
        s.contacts = list.map(c => (Number(c.slot) === slot ? entry : c));
        break;
      }
      default: break;
    }
  }

  /** The server derives /api/state from the newest command sent; do the same. */
  private recordState(id: string, command: CommandName, fargs: string[]) {
    const st = (this.data.state[id] ??= { latest: {}, phonebook: [] });
    const entry = (args: string[]) => ({ args, ts: this.iso(), source: 'dashboard' });
    if (command === 'phonebook_set') {
      const [slot, name, number] = fargs;
      st.phonebook = st.phonebook.filter(c => String(c.slot) !== slot);
      st.phonebook.push({ slot, name, number, ts: this.iso() });
      st.phonebook.sort((a, b) => Number(a.slot) - Number(b.slot));
    } else if (command === 'phonebook_del') {
      st.phonebook = st.phonebook.filter(c => String(c.slot) !== fargs[0]);
    } else if (!['locate', 'find', 'heart', 'temp_once'].includes(command)) {
      st.latest[FRAME[command].toUpperCase()] = entry(fargs);
    }
  }

  setDeviceName(id: string, name: string) {
    return this.tick(() => {
      if (name.length > 40) throw new ApiError('http', 'name too long (max 40)', 400);
      const d = this.findDevice(id);
      // The server treats an empty name on an assigned device as "release it".
      if (name.trim() === '' && typeof d.person_id === 'number') this.release(d);
      d.name = name.trim() === '' ? null : name.trim();
    });
  }
  private release(d: RawRow) {
    const holder = this.people_.find(p => p.id === d.person_id);
    if (holder) holder.devices = holder.devices.filter(x => x.id !== d.id);
    d.person_id = null; d.team_id = null; d.team = null; d.phone = null;
  }
  private give(d: RawRow, p: Person) {
    if (d.company_id != null && Number(d.company_id) !== p.company_id) throw new ApiError('http', 'company_mismatch', 409);
    if (typeof d.person_id === 'number' && d.person_id !== p.id) this.release(d);
    d.person_id = p.id; d.company_id = p.company_id; d.team_id = p.team_id; d.team = p.team; d.phone = p.phone; d.name = p.name;
    if (!p.devices.some(x => x.id === d.id)) p.devices.push({ id: String(d.id) });
  }
  people() {
    return this.tick(() => peopleSchema.parse(this.people_.map(p => ({ ...p, devices: [...p.devices] }))));
  }
  personSave(input: PersonInput) {
    return this.tick(() => {
      const name = input.name.trim();
      if (!name || name.length > 40) throw new ApiError('http', 'name required (max 40 characters)', 400);
      if (input.phone && !/^\+?[0-9 ()-]{1,20}$/.test(input.phone)) throw new ApiError('http', 'bad phone', 400);
      const team = input.team_id == null ? null : this.teams_().find(t => t.id === input.team_id);
      if (input.team_id != null && !team) throw new ApiError('http', 'team_not_allowed', 403);
      let person = input.id == null ? undefined : this.people_.find(p => p.id === input.id);
      if (input.id != null && !person) throw new ApiError('http', 'unknown person', 404);
      if (!person) {
        person = { id: ++this.nextPerson, name, company_id: team?.company_id ?? input.company_id ?? 1, team_id: null, team: null, phone: null, notes: null, devices: [] };
        this.people_.push(person);
      }
      person.name = name;
      person.phone = input.phone?.trim() || null;
      person.notes = input.notes?.trim() || null;
      person.team_id = team ? team.id : null;
      person.team = team ? team.name : null;
      for (const id of input.devices ?? []) this.give(this.findDevice(id), person);
      // Device labels mirror the holder, so every device they hold changes with them.
      for (const held of person.devices) {
        const d = this.findDevice(held.id);
        d.name = person.name; d.phone = person.phone; d.team_id = person.team_id; d.team = person.team;
      }
      return peopleSchema.parse([{ ...person, devices: [...person.devices] }])[0]!;
    });
  }
  deviceAssign(device: string, personId: number | null) {
    return this.tick(() => {
      const d = this.findDevice(device);
      if (personId === null) { this.release(d); d.name = null; return; }
      const p = this.people_.find(x => x.id === personId);
      if (!p) throw new ApiError('http', 'unknown person', 404);
      this.give(d, p);
    });
  }
  deviceCompany(device: string, companyId: number | null) {
    return this.tick(() => {
      const d = this.findDevice(device);
      const holder = this.people_.find(p => p.id === d.person_id);
      if (holder) {
        holder.company_id = companyId ?? holder.company_id; holder.team_id = null; holder.team = null;
        for (const h of holder.devices) { const x = this.findDevice(h.id); x.company_id = companyId; x.team_id = null; x.team = null; }
      } else d.company_id = companyId;
    });
  }
  /** The wizard's last step, like web/device_setup.php: company, worker and team, then the device counts as set up. */
  deviceSetup(input: DeviceSetupInput) {
    return this.tick(() => {
      const d = this.findDevice(input.device);
      if (!(input.company_id > 0)) throw new ApiError('http', 'company_required', 400);
      const company = this.companyRows.find(c => c.id === input.company_id);
      if (!company) throw new ApiError('http', 'unknown company', 404);
      const name = input.name.trim();
      if (!name) throw new ApiError('http', 'name required', 400);
      if (name.length > 40) throw new ApiError('http', 'name too long (max 40)', 400);
      const phone = input.phone?.trim() || null;
      if (phone && !/^\+?[0-9 ()-]{3,20}$/.test(phone)) throw new ApiError('http', 'bad phone', 400);
      const teamName = input.team?.trim() || '';
      let team = teamName ? this.teamRows.find(x => x.company_id === company.id && x.name.toLowerCase() === teamName.toLowerCase()) : undefined;
      if (teamName && !team) {
        team = { id: Math.max(0, ...this.teamRows.map(x => x.id)) + 1, company_id: company.id, company: company.name, name: teamName, people: 0, devices: 0 };
        this.teamRows.push(team);
      }
      let person = this.people_.find(p => p.id === d.person_id);
      if (!person) {
        person = { id: ++this.nextPerson, name, company_id: company.id, team_id: null, team: null, phone: null, notes: null, devices: [] };
        this.people_.push(person);
      }
      person.name = name; person.company_id = company.id; person.phone = phone; person.notes = input.notes?.trim() || null;
      person.team_id = team?.id ?? null; person.team = team?.name ?? null;
      d.company_id = company.id;
      this.give(d, person);
      d.setup_at = this.iso();
      return deviceSetupResultSchema.parse({ ok: true, device: String(d.id), person: person.id, team_id: team?.id ?? null });
    });
  }
  /** Deletes the device and its history, and the worker who wore only this device. */
  deviceDelete(device: string) {
    return this.tick(() => {
      const d = this.findDevice(device);
      const holder = this.people_.find(p => p.id === d.person_id);
      this.data.devices = this.data.devices.filter(x => x !== d);
      this.data.alarms = this.data.alarms.filter(a => a.device !== device);
      if (holder) {
        holder.devices = holder.devices.filter(x => x.id !== device);
        if (!holder.devices.length) this.people_ = this.people_.filter(p => p !== holder);
      }
    });
  }
  saveZone(z: ZoneInput) {
    return this.tick(() => {
      if (!z.name.trim() || z.name.length > 40) throw new ApiError('http', 'name required (max 40 characters)', 400);
      if (z.radius < 30 || z.radius > 50000) throw new ApiError('http', 'radius must be 30-50000 m', 400);
      const id = String(Math.max(0, ...this.data.zones.map(x => Number(x.id))) + 1);
      this.data.zones.push({ id, name: z.name.trim(), lat: String(z.lat), lon: String(z.lon), radius: String(z.radius), device: z.device, active: '1' });
      return id;
    });
  }
  wifiScan(_id: string, _after: number) {
    return this.tick(() => ({ result: 0, last_at: new Date().toISOString(), networks: [] }));
  }
  saveEscalation(_input: import('../client').EscalationInput) {
    return this.tick(() => undefined);
  }
  // The fake server behaves like today's real one: no push endpoints (S2) yet.
  incidents(scope: 'open' | 'recent') {
    return this.tick(() => {
      const seen = new Set(this.data.devices.filter(d => this.visible(d)).map(d => String(d.id)));
      return serverIncidentsSchema.parse(this.workflow.list(scope).filter(r => seen.has(String(r.device))));
    });
  }
  incident(id: string) {
    return this.tick(() => incidentDetailSchema.parse(this.workflow.detail(id)));
  }
  incidentAck(id: string) {
    return this.tick(() => this.workflow.ack(id));
  }
  incidentEvent(id: string, event: IncidentEventInput) {
    return this.tick(() => this.workflow.event(id, event));
  }
  incidentResolve(id: string, outcome: IncidentOutcome, note?: string) {
    return this.tick(() => this.workflow.resolve(id, outcome, note));
  }
  assignees() {
    return this.tick(() =>
      assigneesSchema.parse(DEMO_ROLES.filter(r => r.account.user !== this.workflow.actor).map(r => ({ username: r.account.user, name: r.account.name, role: r.account.role }))),
    );
  }
  welfareEvents(sinceId?: number, limit = 50) {
    return this.tick(() => {
      const list = this.data.welfareEvents ?? [];
      if (sinceId === undefined) {
        const maxId = list.reduce((m, e) => Math.max(m, Number(e.id) || 0), 0);
        return welfareEventsResponseSchema.parse({
          events: [],
          cursor: maxId,
          has_more: false,
        });
      }
      const filtered = list.filter(e => Number(e.id) > sinceId).sort((a, b) => Number(a.id) - Number(b.id));
      const page = filtered.slice(0, limit);
      const hasMore = filtered.length > limit;
      const lastId = page.length ? Number(page[page.length - 1]!.id) : sinceId;
      return welfareEventsResponseSchema.parse({
        events: page,
        cursor: lastId,
        has_more: hasMore,
      });
    });
  }
  // Demo and fake builds act as a platform administrator with two synthetic companies (company switcher demo).
  session(): Promise<Account | null> {
    return this.tick(() => ({ ...this.role.account }));
  }
  private role: DemoRole = DEMO_ROLES[0]!;
  /** Acts as this demo account: its name is recorded on incidents it handles, and lists show only what it may see. */
  setDemoRole(role: DemoRole) {
    this.role = role;
    this.workflow.actor = role.account.user;
  }
  /** Whether the current demo account may see a worker: the same company and team scoping the server applies. */
  private visible(d: { company_id?: unknown; team_id?: unknown }) {
    const { companyId, teamIds } = this.role;
    // A company account never sees a device that has no company yet (it is still the platform's to give out).
    if (companyId !== null && (d.company_id == null || Number(d.company_id) !== companyId)) return false;
    if (teamIds !== null && !teamIds.includes(Number(d.team_id))) return false;
    return true;
  }
  logout() {
    return this.tick(() => undefined);
  }
  setViewCompany() {}
  private companyRows = [
    { id: 1, name: 'Demo Company A', created: null, teams: 2, devices: 3, people: 3 },
    { id: 2, name: 'Demo Company B', created: null, teams: 1, devices: 1, people: 1 },
  ];
  companies() {
    return this.tick(() => this.companyRows.map(c => ({ ...c })));
  }
  companySave(name: string) {
    return this.tick(() => {
      const n = name.trim();
      if (!n || n.length > 60) throw new ApiError('http', 'name required (max 60)', 400);
      if (this.companyRows.some(c => c.name.toLowerCase() === n.toLowerCase())) throw new ApiError('http', 'name_taken', 409);
      const id = Math.max(0, ...this.companyRows.map(c => c.id)) + 1;
      this.companyRows.push({ id, name: n, created: null, teams: 0, devices: 0, people: 0 });
      return id;
    });
  }
  private invited = new Set<string>(['owner', 'demo']);
  usernames() {
    return this.tick(() => [...this.invited]);
  }
  usersInvite(input: InviteInput) {
    return this.tick(() => {
      if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(input.username)) throw new ApiError('http', 'bad username', 400);
      if (this.invited.has(input.username)) throw new ApiError('http', 'username_taken', 409);
      if ((input.role === 'manager' || input.role === 'observer') && !input.team_ids.length) throw new ApiError('http', 'team_ids required', 400);
      this.invited.add(input.username);
      return inviteSchema.parse({ link: `https://gps.example.invalid/set-password?token=demo${this.invited.size}`, expires: new Date(this.now() + 7 * 24 * 3600 * 1000).toISOString() });
    });
  }
  private teamRows = [
    { id: 1, company_id: 1, company: 'Demo Company A', name: 'Team 1', people: 2, devices: 2 },
    { id: 2, company_id: 1, company: 'Demo Company A', name: 'Team 2', people: 1, devices: 1 },
    { id: 3, company_id: 2, company: 'Demo Company B', name: 'Team 3', people: 1, devices: 1 },
  ];
  private teams_() {
    return this.teamRows;
  }
  teams() {
    return this.tick(() => this.teams_());
  }
  pushRegister() {
    return this.tick(() => 'unsupported' as const);
  }
  pushUnregister() {
    return this.tick(() => 'unsupported' as const);
  }
  private beacons_: LocationAnchor[] = [
    { id: '1', name: 'Kho vật tư A - Cổng chính', mac: 'aa:bb:cc:11:22:01', lat: 21.0285, lon: 105.8542, company_id: '1', team_id: '1' },
    { id: '2', name: 'Tầng hầm B1 - Trạm điện', mac: 'aa:bb:cc:11:22:02', lat: 21.0291, lon: 105.8535, company_id: '1', team_id: '2' },
  ];
  private wifiAnchors_: LocationAnchor[] = [
    { id: '1', name: 'NaviSite-Office-5G', mac: 'dc:a6:32:10:20:01', lat: 21.0288, lon: 105.8546, company_id: '1', team_id: null },
  ];

  private saveAnchorList(list: LocationAnchor[], input: AnchorInput): string {
    const name = input.name.trim();
    if (!name || name.length > 40) throw new ApiError('http', 'name required (max 40 characters)', 400);
    const hex = input.mac.replace(/[^0-9a-fA-F]/g, '').toLowerCase();
    if (hex.length !== 12) throw new ApiError('http', 'bad mac', 400);
    const mac = hex.match(/.{2}/g)!.join(':');
    if (!Number.isFinite(input.lat) || !Number.isFinite(input.lon)) throw new ApiError('http', 'bad position', 400);
    const dup = list.find(a => a.mac === mac && a.id !== input.id);
    if (dup) throw new ApiError('http', 'mac already used', 409);
    if (input.id) {
      const idx = list.findIndex(a => a.id === input.id);
      if (idx < 0) throw new ApiError('http', 'unknown anchor', 404);
      const prev = list[idx]!;
      list[idx] = { ...prev, name, mac, lat: input.lat, lon: input.lon, team_id: input.team_id ?? null };
      return input.id;
    }
    const id = String(Math.max(0, ...list.map(x => Number(x.id))) + 1);
    list.push({ id, name, mac, lat: input.lat, lon: input.lon, company_id: input.company_id ?? '1', team_id: input.team_id ?? null });
    return id;
  }

  deleteZone(id: string) {
    return this.tick(() => {
      const z = this.data.zones.find(x => x.id === id);
      if (z) z.active = '0';
    });
  }
  beacons() {
    return this.tick(() => [...this.beacons_]);
  }
  saveBeacon(input: AnchorInput) {
    return this.tick(() => this.saveAnchorList(this.beacons_, input));
  }
  deleteBeacon(id: string) {
    return this.tick(() => {
      this.beacons_ = this.beacons_.filter(x => x.id !== id);
    });
  }
  wifiAnchors() {
    return this.tick(() => [...this.wifiAnchors_]);
  }
  saveWifiAnchor(input: AnchorInput) {
    return this.tick(() => this.saveAnchorList(this.wifiAnchors_, input));
  }
  deleteWifiAnchor(id: string) {
    return this.tick(() => {
      this.wifiAnchors_ = this.wifiAnchors_.filter(x => x.id !== id);
    });
  }
}
