// Typed client for the tracker API (API.md). `ApiClient` has two implementations: `HttpApi` (the real server) and
// `FakeApi` (src/api/fake, synthetic data for development and demo mode).
import type { z } from 'zod';

import { parseRole, type Account } from './account';
import { basicAuth } from './base64';
import { ApiError } from './errors';
import {
  alarmsSchema,
  commandResultSchema,
  companiesSchema,
  deviceSetupResultSchema,
  inviteSchema,
  companySavedSchema,
  usersSchema,
  type DeviceSetupResult,
  type Invite,
  deviceDetailSchema,
  devicesSchema,
  eventsSchema,
  healthListSchema,
  incidentDetailSchema,
  loginSchema,
  okSchema,
  positionsSchema,
  reportsSchema,
  serverIncidentsSchema,
  sessionSchema,
  settingsSchema,
  stateSchema,
  stepsDailySchema,
  peopleSchema,
  personSchema,
  teamsSchema,
  locationAnchorsSchema,
  zoneEventsSchema,
  zonesSchema,
  welfareEventsResponseSchema,
  assigneesSchema,
  type Assignee,
  type LocationAnchor,
  type Alarm,
  type Company,
  type CommandResult,
  type Device,
  type DeviceDetail,
  type DeviceSettings,
  type EviewSwitches,
  type HealthRow,
  type IncidentDetail,
  type ServerIncident,
  type Person,
  type Position,
  type Team,
  type WatchEvent,
  type WatchState,
  type WelfareEvent,
  type WelfareEventsResponse,
  wifiScanResultSchema,
  type WifiScanResult,
  type Zone,
  type ZoneEvent,
} from './schemas';

/** Commands the app may send. `monitor` and `call` are deliberately absent (APP_BRIEF.md out of scope, S4). */
export type CommandArgs = {
  locate: Record<string, never>;
  find: Record<string, never>;
  upload: { seconds: number };
  profile: { mode: 1 | 2 | 3 | 4 };
  fall: { on: 0 | 1; call: 0 | 1 };
  remove: { on: 0 | 1 };
  safe_mode: { on: 0 | 1 };
  sos: { n1: string; n2: string; n3: string };
  alarms: { t1: string; on1: 0 | 1; t2: string; on2: 0 | 1; t3: string; on3: 0 | 1; mask: string };
  phonebook_set: { slot: number; name: string; number: string };
  phonebook_del: { slot: number };
  pedo: { on: 0 | 1 };
  sedentary: { on: 0 | 1; minutes: number };
  /** ReachFar: `mode`; EView (EV05 only): no args. */
  heart: { mode?: number };
  temp_once: Record<string, never>;
  // EView (EVIEW.md §5). Settings commands need the device's current settings (409 before the first read).
  track: Record<string, never>;
  config_read: Record<string, never>;
  set_fall: { on: boolean; sens: number; call: boolean };
  set_no_motion: { on: boolean; minutes: number; call: boolean };
  set_tilt: { on: boolean; dial: boolean; angle: number; seconds: number };
  set_motion: { on: boolean; dial: boolean; active_s: number; cooldown_s: number };
  set_overspeed: { on: boolean; kmh: number };
  set_low_battery: { on: boolean; level: number; alert_on?: boolean; alert_off?: boolean; sms_on?: boolean; sms_off?: boolean; voice?: boolean; voice_level?: number };
  set_report: { moving_s?: number; still_s?: number; heartbeat_on?: boolean; heartbeat_s?: number };
  set_volume: { ring?: number; speaker?: number; mic?: number; voice?: number };
  set_dnd: { on: boolean; start: string; end: string };
  /** Minutes east of UTC, −720..840 in 15-minute steps. */
  set_timezone: { minutes: number };
  /** Working mode. The server refuses 4 and 5 on purpose. */
  set_mode: { mode: 1 | 2 | 3 | 6 };
  set_switches: Partial<Record<keyof EviewSwitches, boolean>>;
  set_clock: { index: number; on: boolean; time: string; days: number; seconds: number; ring: number };
  set_welfare: { on: boolean; interval_s?: number; warning_s?: number; call?: boolean };
  set_sos: { talk_s?: number; ring_s?: number; cycles?: number; interval_s?: number };
  set_continue_locate: { interval_s?: number; duration_s?: number };
  set_phone_switches: { rings?: number; auto_answer?: boolean; authorized_callers_only?: boolean; button_hangup?: boolean; authorized_sms_only?: boolean };
  set_buttons: { button: 'sos' | 'call1' | 'call2'; enabled: boolean; trigger?: 'long' | 'double'; tenths?: number; task?: number; feedback?: number; confirm_disable?: boolean };
  set_name_in_sms: { enabled?: boolean; text?: string };
  set_heart_rate: { enabled?: boolean; interval_s?: number };
  set_spo2: { enabled?: boolean; interval_s?: number };
  set_medical_id: { height_cm?: number; weight_kg?: number; blood_type?: 'O' | 'B' | 'A' | 'AB' | 'none'; rh?: 'positive' | 'negative'; sex?: 'male' | 'female' | 'none'; birthday?: string };
  set_beacon_list: { slot: number; enabled: boolean; mac: string; name?: string; lat?: number; lon?: number };
  clear_beacon_slot: { slot: number };
  set_home_wifi: { slot: number; enabled: boolean | 0 | 1; mac: string; name?: string; lat?: number; lon?: number };
  clear_home_wifi: { slot: number };
  scan_wifi: { min_rssi?: number };
  /** `name` only matters on devices that keep names themselves (EV05 family): up to 40 characters, left out keeps the name, empty clears it. */
  set_contact: { slot: number; number: string; sms: boolean; call: boolean; name?: string };
  clear_contact: { slot: number };
  // AeroSense radar (RADAR.md). Never queued: an offline radar refuses commands.
  set_install_height: { meters: number };
  set_work_range: { meters: number };
  set_fall_timer: { value: number };
  set_fall_mode: { value: 0 | 1 };
  set_invade_enable: { on: boolean };
  set_heatmap_enable: { on: boolean };
  reboot: Record<string, never>;
  shutdown: Record<string, never>;
  clear_gps: Record<string, never>;
};
export type CommandName = keyof CommandArgs;

/** `team` is a name: an existing team of the company, or a new one the server creates there. */
export type InviteRole = 'admin' | 'operator' | 'manager' | 'observer';
export type InviteInput = { username: string; name?: string; role: InviteRole; company_id: number; team_ids: number[] };
export type DeviceSetupInput = { device: string; company_id: number; name: string; phone?: string; notes?: string; team?: string };
export type { WelfareEvent, WelfareEventsResponse };

export type Range = { from?: Date; to?: Date };
export type EventsQuery = { since?: string; limit?: number; hideLk?: boolean };
export type IncidentOutcome = 'no_help_needed' | 'assisted' | 'handed_over' | 'false_alarm' | 'duplicate' | 'other';
export type IncidentEventInput =
  | { type: 'note'; note: string }
  | { type: 'contact'; outcome: 'attempted' | 'no_answer' | 'connected' | 'verified'; who?: string; note?: string }
  | { type: 'response_start'; category: 'contact' | 'dispatch' | 'verify' | 'other'; note?: string }
  | { type: 'transfer'; to: string; note?: string };
export type PersonInput = { id?: number; name: string; phone?: string; notes?: string; team_id?: number | null; company_id?: number | null; devices?: string[] };
export type ZoneInput = {
  id?: string | number;
  name: string;
  lat: number;
  lon: number;
  radius: number;
  device: string;
  direction?: 'in' | 'out' | null;
  enabled?: boolean;
};
export type AnchorInput = {
  id?: string;
  name: string;
  mac: string;
  lat: number;
  lon: number;
  team_id?: string | null;
  company_id?: string | null;
};

export type EscalationInput =
  | { company_id: number; after_s: number | null }
  | { device: string; after_s: number | null };

export interface ApiClient {
  /** Session login/restore (ANDROID_SERVER_UPDATE §3). The demo and fake APIs answer with a fixed account. */
  session(): Promise<Account | null>;
  /** Invalidates the server session. Best effort; never throws for an already-expired session. */
  logout(): Promise<void>;
  /** Platform accounts only: send `X-Company` on every request, or the all-companies view for null. Others ignore it. */
  setViewCompany(id: number | null): void;
  companies(): Promise<(Company & { id: number })[]>;
  teams(): Promise<(Team & { id: number })[]>;
  /** Scoped people, including those with no device (ANDROID_SERVER_UPDATE §5). */
  people(): Promise<Person[]>;
  /** Creates (no id) or edits a person; `devices` assigns those devices without replacing the rest. */
  personSave(input: PersonInput): Promise<Person>;
  /** Gives a device to a person, or releases it with null. Same holder again answers unchanged. */
  deviceAssign(device: string, personId: number | null): Promise<void>;
  /** Platform admin, all-companies view only: moves the device, its holder and all that holder's devices. */
  deviceCompany(device: string, companyId: number | null): Promise<void>;
  /** Platform admin, all-companies view only: the setup wizard's last step (company, worker, team) for a new device. */
  deviceSetup(input: DeviceSetupInput): Promise<DeviceSetupResult>;
  /** Platform admin: usernames already taken (for the wizard's login step). */
  usernames(): Promise<string[]>;
  /** Platform admin: creates a pending account and returns its one-time link (7 days). No e-mail is sent. */
  usersInvite(input: InviteInput): Promise<Invite>;
  /** Platform admin: creates a company (name max 60; 409 `name_taken`). */
  companySave(name: string): Promise<number>;
  /** Platform admin, all-companies view only: deletes the device with its history and the worker who wore only it. */
  deviceDelete(device: string): Promise<void>;
  devices(): Promise<Device[]>;
  device(id: string): Promise<DeviceDetail>;
  positions(id: string, range?: Range): Promise<(Position & { lat: number; lon: number })[]>;
  reports(id: string, range?: Range): Promise<z.output<typeof reportsSchema>>;
  stepsDaily(id: string, tzMinutes: number, days?: number): Promise<z.output<typeof stepsDailySchema>>;
  /** Newest first. `sinceId` uses S1 when the server supports it; callers must still de-duplicate. */
  alarms(id: string, sinceId?: string): Promise<Alarm[]>;
  health(id: string): Promise<HealthRow[]>;
  state(id: string): Promise<WatchState>;
  /** EView: the settings the device reported, plus the offline queue (EVIEW.md §4). */
  settings(id: string): Promise<DeviceSettings>;
  /** EView: drop a waiting change. false when it was already sent or gone. */
  queueCancel(id: string, key: string): Promise<boolean>;
  events(id: string, q?: EventsQuery): Promise<WatchEvent[]>;
  zones(): Promise<Zone[]>;
  /** Newest first. `device`/`sinceId` use S1 when supported; the result is filtered by device either way. */
  zoneEvents(q?: { device?: string; sinceId?: string }): Promise<ZoneEvent[]>;
  command<C extends CommandName>(id: string, command: C, args: CommandArgs[C]): Promise<CommandResult>;
  setDeviceName(id: string, name: string): Promise<void>;
  /** Creates a zone (the server has no edit; delete and re-create). Returns the new ID. */
  saveZone(zone: ZoneInput): Promise<string | null>;
  deleteZone(id: string): Promise<void>;
  /** Fixed BLE Navi Beacons pinned to GPS coordinates. */
  beacons(): Promise<LocationAnchor[]>;
  saveBeacon(input: AnchorInput): Promise<string | null>;
  deleteBeacon(id: string): Promise<void>;
  /** Fixed Navi Wi-Fi access points pinned to GPS coordinates. */
  wifiAnchors(): Promise<LocationAnchor[]>;
  saveWifiAnchor(input: AnchorInput): Promise<string | null>;
  deleteWifiAnchor(id: string): Promise<void>;
  /** Watch-based nearby Wi-Fi scan poll (GET /api/wifi_scan?id=<device>&after=<after_event>). */
  wifiScan(id: string, after: number): Promise<WifiScanResult>;
  /** S2 (SERVER_REQUESTS.md). 'unsupported' when the server does not have the endpoint yet (404). */
  pushRegister(token: string, platform: 'android' | 'ios', lang: string): Promise<'ok' | 'unsupported'>;
  pushUnregister(token: string): Promise<'ok' | 'unsupported'>;
  /** Admin: sets escalation timeout (60|120|180|300|600s, or null to inherit) for a company or device. */
  saveEscalation(input: EscalationInput): Promise<void>;
  /** Navi Safety: the server's shared incident workflow. 'open' = not resolved; 'recent' = resolved in the last 7 days. */
  incidents(scope: 'open' | 'recent'): Promise<ServerIncident[]>;
  incident(id: string): Promise<IncidentDetail>;
  /** Accept responsibility. The server records the signed-in account as owner; a second call changes nothing. */
  incidentAck(id: string): Promise<void>;
  incidentEvent(id: string, event: IncidentEventInput): Promise<void>;
  incidentResolve(id: string, outcome: IncidentOutcome, note?: string): Promise<void>;
  /** Who an incident can be handed to: same company, active, not observers, not yourself. */
  assignees(): Promise<Assignee[]>;
  /** Welfare feed: starts silent baseline without sinceId, or polls newer events with sinceId. */
  welfareEvents(sinceId?: number, limit?: number): Promise<WelfareEventsResponse>;
}

/** Legacy platform-owner login (HTTP Basic). Individual accounts use a cookie session instead and have no password here. */
export type Credentials = { server: string; username: string; password: string };
export type HttpAuth = { server: string } | Credentials;
export type HttpHooks = {
  /** A protected call answered 401: the session ended, so the app must ask for a login again. */
  onUnauthorized?: () => void;
  /** A protected call answered 403 (read_only, admins_only, team_not_allowed, ...): the role or scope may have changed on the server. */
  onForbidden?: () => void;
  company?: number | null;
};

const TIMEOUT_MS = 15_000;

const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');

function query(params: Record<string, string | number | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? '?' + parts.join('&') : '';
}

export function normalizeServer(server: string): string {
  let s = server.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  return s;
}

/** `https://host` of a base URL; the server requires `Origin` to equal it on every cookie-authenticated POST. */
export const originOf = (base: string): string => /^https?:\/\/[^/]+/i.exec(base)?.[0] ?? base;

function retryAfterOf(res: Response, json: unknown): number | null {
  // `Number(null)` and `Number('')` are 0, so a JSON `retry_after: null` must not count as an answer and hide the header.
  const seconds = (v: unknown) => {
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
    return Number.isFinite(n) && n > 0 ? Math.ceil(n) : null;
  };
  const body = json && typeof json === 'object' && 'retry_after' in json ? seconds(json.retry_after) : null;
  if (body !== null) return body;
  const headerValue = res.headers.get('Retry-After');
  const numeric = seconds(headerValue);
  if (numeric !== null) return numeric;
  if (headerValue) {
    const when = Date.parse(headerValue);
    if (Number.isFinite(when)) {
      const delta = Math.ceil((when - Date.now()) / 1000);
      if (delta > 0) return delta;
    }
  }
  return null;
}

export class HttpApi implements ApiClient {
  private readonly base: string;
  private readonly basic: string | null;
  private company: number | null;

  constructor(auth: HttpAuth, private readonly fetchImpl: typeof fetch = fetch, private readonly hooks: HttpHooks = {}) {
    this.base = normalizeServer(auth.server);
    // Never send Basic after a session login: Basic wins over the cookie and would reject or impersonate (§3).
    this.basic = 'password' in auth ? basicAuth(auth.username, auth.password) : null;
    this.company = hooks.company ?? null;
  }

  setViewCompany(id: number | null) {
    this.company = id;
  }

  private async request<T extends z.ZodType>(schema: T, path: string, body?: unknown, expire = true): Promise<z.output<T>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const post = body !== undefined;
    let res: Response;
    let text: string;
    // The timer covers reading the body too: a server that sends headers and then stalls must not hang the caller.
    try {
      res = await this.fetchImpl(this.base + path, {
        method: post ? 'POST' : 'GET',
        // Cookies (the session, and tile/image loaders) live in the platform's shared jar.
        credentials: 'include',
        headers: {
          ...(this.basic ? { Authorization: this.basic } : {}), // legacy owner only, preemptive
          Accept: 'application/json',
          'X-Requested-With': 'nc',
          ...(this.company === null ? {} : { 'X-Company': String(this.company) }),
          ...(post ? { 'Content-Type': 'application/json', Origin: originOf(this.base) } : {}),
        },
        body: post ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      // Check the status before decoding: Caddy's 401 and a 502 have empty or non-JSON bodies.
      text = await res.text();
    } catch (e) {
      if (controller.signal.aborted) throw new ApiError('timeout', 'timeout');
      throw new ApiError('network', e instanceof Error ? e.message : String(e));
    } finally {
      clearTimeout(timer);
    }
    let json: unknown;
    try {
      json = text === '' ? null : JSON.parse(text);
    } catch {
      if (res.status === 401) throw this.unauthorized('unauthorized', expire);
      if (!res.ok) throw new ApiError('http', res.statusText || `HTTP ${res.status}`, res.status, retryAfterOf(res, null));
      throw new ApiError('parse', 'invalid JSON', res.status);
    }
    if (!res.ok) {
      const code =
        json && typeof json === 'object' && 'error' in json && typeof json.error === 'string' ? json.error : null;
      if (res.status === 401) throw this.unauthorized(code ?? 'unauthorized', expire);
      // The role or the teams may have changed since the last check: let the session re-read them (bad_origin is not about the account).
      if (res.status === 403 && expire && code !== 'bad_origin') this.hooks.onForbidden?.();
      throw new ApiError('http', code ?? (res.statusText || `HTTP ${res.status}`), res.status, retryAfterOf(res, json), json && typeof json === 'object' ? (json as Record<string, unknown>) : null);
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new ApiError('parse', parsed.error.message, res.status);
    return parsed.data;
  }

  private unauthorized(code: string, expire: boolean) {
    if (expire) this.hooks.onUnauthorized?.();
    return new ApiError('auth', code, 401);
  }

  /** POST /api/login. A 401 here is a wrong password (`invalid_credentials`), not an expired session. */
  async login(username: string, password: string, remember = true): Promise<Account> {
    const r = await this.request(loginSchema, '/api/login', { username, password, remember }, false);
    if (!r.ok) throw new ApiError('parse', 'login refused', 200);
    return { user: r.user, name: r.name ?? r.user, role: parseRole(r.role), companyId: r.company_id, via: 'session' };
  }

  /** GET /api/session: null when the cookie is gone or expired. Does not run the unauthorized hook. */
  async session(): Promise<Account | null> {
    const r = await this.request(sessionSchema, '/api/session', undefined, false);
    if (!r.authenticated || !r.user) return null;
    return { user: r.user, name: r.name ?? r.user, role: parseRole(r.role), companyId: r.company_id, via: r.via === 'session' ? 'session' : 'basic' };
  }

  async logout() {
    try {
      await this.request(okSchema, '/api/logout', {}, false);
    } catch (e) {
      if (!(e instanceof ApiError) || e.kind !== 'auth') throw e;
    }
  }

  companies() {
    return this.get(companiesSchema, '/api/companies');
  }
  teams() {
    return this.get(teamsSchema, '/api/teams');
  }
  people() {
    return this.get(peopleSchema, '/api/people');
  }
  personSave(input: PersonInput) {
    return this.post(personSchema, '/api/person_save', input).then(p => {
      if (p.id === null) throw new ApiError('parse', 'person id missing');
      return p as Person;
    });
  }
  async deviceAssign(device: string, personId: number | null) {
    await this.post(okSchema, '/api/device_assign', { device, person_id: personId });
  }
  async deviceCompany(device: string, companyId: number | null) {
    await this.post(okSchema, '/api/device_company', { device, company_id: companyId });
  }
  deviceSetup(input: DeviceSetupInput) {
    return this.post(deviceSetupResultSchema, '/api/device_setup', input);
  }
  async deviceDelete(device: string) {
    await this.post(okSchema, '/api/device_delete', { device });
  }
  async usernames() {
    return (await this.get(usersSchema, '/api/users')).map(u => u.username.toLowerCase());
  }
  usersInvite(input: InviteInput) {
    return this.post(inviteSchema, '/api/users_invite', input);
  }
  async companySave(name: string) {
    return (await this.post(companySavedSchema, '/api/company_save', { name })).id;
  }

  private get<T extends z.ZodType>(schema: T, path: string) {
    return this.request(schema, path);
  }
  private post<T extends z.ZodType>(schema: T, path: string, body: unknown) {
    return this.request(schema, path, body);
  }

  devices() {
    return this.get(devicesSchema, '/api/devices');
  }
  device(id: string) {
    return this.get(deviceDetailSchema, '/api/device' + query({ id }));
  }
  positions(id: string, r: Range = {}) {
    return this.get(positionsSchema, '/api/positions' + query({ id, from: r.from && iso(r.from), to: r.to && iso(r.to) }));
  }
  reports(id: string, r: Range = {}) {
    return this.get(reportsSchema, '/api/reports' + query({ id, from: r.from && iso(r.from), to: r.to && iso(r.to) }));
  }
  stepsDaily(id: string, tz: number, days?: number) {
    return this.get(stepsDailySchema, '/api/steps_daily' + query({ id, tz, days }));
  }
  alarms(id: string, sinceId?: string) {
    return this.get(alarmsSchema, '/api/alarms' + query({ id, since_id: sinceId }));
  }
  health(id: string) {
    return this.get(healthListSchema, '/api/health' + query({ id }));
  }
  state(id: string) {
    return this.get(stateSchema, '/api/state' + query({ id }));
  }
  settings(id: string) {
    return this.get(settingsSchema, '/api/settings' + query({ id }));
  }
  async queueCancel(id: string, key: string) {
    return (await this.post(okSchema, '/api/queue_cancel', { id, key })).ok;
  }
  events(id: string, q: EventsQuery = {}) {
    return this.get(eventsSchema, '/api/events' + query({ id, since: q.since, limit: q.limit, hide_lk: q.hideLk ? 1 : undefined }));
  }
  zones() {
    return this.get(zonesSchema, '/api/zones');
  }
  async zoneEvents(q: { device?: string; sinceId?: string } = {}) {
    const rows = await this.get(zoneEventsSchema, '/api/zone_events' + query({ device: q.device, since_id: q.sinceId }));
    // Without S1 the server ignores `device` and returns every device's events.
    return q.device ? rows.filter(e => e.device === q.device) : rows;
  }
  command<C extends CommandName>(id: string, command: C, args: CommandArgs[C]) {
    return this.post(commandResultSchema, '/api/command', { id, command, args });
  }
  async setDeviceName(id: string, name: string) {
    await this.post(okSchema, '/api/device_name', { id, name });
  }
  async saveZone(zone: ZoneInput) {
    const r = await this.post(okSchema, '/api/zone_save', zone);
    return r.id ?? null;
  }
  async deleteZone(id: string) {
    await this.post(okSchema, '/api/zone_delete', { id: Number(id) });
  }
  beacons() {
    return this.get(locationAnchorsSchema, '/api/beacons');
  }
  async saveBeacon(input: AnchorInput) {
    const r = await this.post(okSchema, '/api/beacon_save', input);
    return r.id ?? null;
  }
  async deleteBeacon(id: string) {
    await this.post(okSchema, '/api/beacon_delete', { id: Number(id) });
  }
  wifiAnchors() {
    return this.get(locationAnchorsSchema, '/api/wifi_anchors');
  }
  async saveWifiAnchor(input: AnchorInput) {
    const r = await this.post(okSchema, '/api/wifi_anchor_save', input);
    return r.id ?? null;
  }
  async saveEscalation(input: EscalationInput) {
    await this.post(okSchema, '/api/escalation_save', input);
  }
  wifiScan(id: string, after: number) {
    return this.get(wifiScanResultSchema, '/api/wifi_scan' + query({ id, after }));
  }
  async deleteWifiAnchor(id: string) {
    await this.post(okSchema, '/api/wifi_anchor_delete', { id: Number(id) });
  }
  incidents(scope: 'open' | 'recent') {
    return this.get(serverIncidentsSchema, '/api/incidents' + query({ scope }));
  }
  incident(id: string) {
    return this.get(incidentDetailSchema, '/api/incident' + query({ id }));
  }
  async incidentAck(id: string) {
    await this.post(okSchema, '/api/incident_ack', { id: Number(id) });
  }
  async incidentEvent(id: string, event: IncidentEventInput) {
    await this.post(okSchema, '/api/incident_event', { id: Number(id), ...event });
  }
  async incidentResolve(id: string, outcome: IncidentOutcome, note?: string) {
    await this.post(okSchema, '/api/incident_resolve', { id: Number(id), outcome, note: note ?? '' });
  }
  assignees() {
    return this.get(assigneesSchema, '/api/assignees');
  }
  welfareEvents(sinceId?: number, limit = 50) {
    return this.get(welfareEventsResponseSchema, '/api/welfare_events' + query({ since_id: sinceId, limit }));
  }
  pushRegister(token: string, platform: 'android' | 'ios', lang: string) {
    return this.optional('/api/push_register', { token, platform, lang });
  }
  pushUnregister(token: string) {
    return this.optional('/api/push_unregister', { token });
  }
  /** Feature detection: an endpoint the server may not have yet answers 404 (the PHP router's unknown path). */
  private async optional(path: string, body: unknown): Promise<'ok' | 'unsupported'> {
    try {
      await this.post(okSchema, path, body);
      return 'ok';
    } catch (e) {
      if (e instanceof ApiError && e.kind === 'http' && e.status === 404) return 'unsupported';
      throw e;
    }
  }
}
