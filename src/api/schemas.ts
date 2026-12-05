// Response schemas for the tracker API (see API.md). The server is SQLite through PHP PDO, so numbers usually arrive
// as strings ("81", "21.0427") and almost anything can be null. Everything here is lenient: numbers accept a number
// or a numeric string, unknown extra fields are ignored, and one malformed row in a list is dropped instead of
// failing the whole response.
import { z } from 'zod';

import { isSafetyVariant } from '@/config/variant';

// zod 4 rejects a missing key unless the field is optional, so every lenient field is `unknown().optional()` with a
// transform that normalizes whatever arrived.

/** number, numeric string, '' or missing/null → number | null (anything else → null) */
export const num = z
  .unknown()
  .optional()
  .transform((v): number | null => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v !== 'string' || v.trim() === '') return null;
    const n = Number(v.trim());
    return Number.isFinite(n) ? n : null;
  });

/** string or number (IDs) → string */
export const idStr = z.union([z.string(), z.number()]).transform(v => String(v));

/** optional string; numbers are stringified, anything else becomes null */
export const str = z
  .unknown()
  .optional()
  .transform((v): string | null => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : null));

/** JSON boolean, 0/1 or "0"/"1" → boolean; missing → false */
export const bool = z
  .unknown()
  .optional()
  .transform(v => v === true || v === 1 || v === '1' || v === 'true');

/** Parses each element on its own and drops the ones that do not match. */
export function listOf<T extends z.ZodType>(item: T) {
  return z.array(z.unknown()).transform(rows => {
    const out: z.output<T>[] = [];
    for (const row of rows) {
      const r = item.safeParse(row);
      if (r.success) out.push(r.data);
    }
    return out;
  });
}

export const positionSchema = z.object({
  ts: z.string(),
  source: str,
  provider: str,
  lat: num,
  lon: num,
  accuracy: num,
  // S3 (SERVER_REQUESTS.md): server-side reverse geocoding; used when present.
  address: z.union([z.string(), z.record(z.string(), z.string().nullable())]).nullish().catch(null),
  /** Matched Navi Beacon or Navi Wi-Fi anchor name when resolved server-side. */
  anchor: str.optional(),
});
export type Position = z.output<typeof positionSchema>;

/** A position is usable only with both coordinates. */
const optionalPosition = z
  .unknown()
  .optional()
  .transform(v => {
    const r = positionSchema.safeParse(v);
    return r.success && r.data.lat !== null && r.data.lon !== null ? r.data : null;
  });

export const deviceSchema = z.object({
  id: idStr,
  name: str,
  first_seen: str,
  last_seen: str,
  battery: num,
  steps: num,
  imei: str.optional(),
  model: str.optional(),
  firmware: str.optional(),
  position: optionalPosition,
  online: bool,
  /** null/missing = ReachFar watch; "eview" = EView device (EVIEW.md §1); "radar" = AeroSense room radar. Branch on this, never on the ID. */
  protocol: str,
  role: str.optional(),
  site: str.optional(),
  // Navi Safety server (ANDROID_SERVER_UPDATE §5). Missing on /api/device detail and on older servers.
  /** null = the server says nobody holds this device; undefined = an older server that does not report holders. */
  person_id: z.unknown().optional().transform((v): number | null | undefined => v === undefined ? undefined : num.parse(v)).optional(),
  company_id: num.optional(),
  team_id: num.optional(),
  team: str.optional(),
  phone: str.optional(),
  notes: str.optional(),
  /** When a platform admin finished the setup wizard. null = nobody has set this device up yet; undefined = a server without the wizard. */
  setup_at: z.unknown().optional().transform((v): string | null | undefined => v === undefined ? undefined : typeof v === 'string' && v ? v : null).optional(),
  /** alert | overdue | offline | low_battery | ok — the server's priority order; null when absent (detail, old server). */
  status: str.optional(),
  /** Seconds between reports the server expects; overdue after twice this. */
  expected_s: num.optional(),
  open_incidents: num.optional(),
  /** Escalation timeout in seconds (60|120|180|300|600), null = inherit company default. */
  esc_after_s: num.optional(),
});
export type Device = z.output<typeof deviceSchema>;
/** Navi Safety: the server's `overdue` (silent for more than twice its interval) and `offline` both mean: no signal. */
export const isSilentStatus = (status: string | null | undefined) => isSafetyVariant() && (status === 'overdue' || status === 'offline');
// One place for that rule, so every screen, count and filter agrees. An unknown or missing status keeps `online`.
export const devicesSchema = listOf(deviceSchema.transform(d => (d.online && isSilentStatus(d.status) ? { ...d, online: false } : d)));

export const deviceDetailSchema = deviceSchema.extend({
  config: z.record(z.string(), z.unknown()).nullish().catch(null),
  features: z.array(z.object({ code: str, name: str })).nullish().catch(null),
  last_report: z
    .object({ ts: str, type: str, battery: num, steps: num, gsm: num, sats: num, valid: str })
    .nullish()
    .catch(null),
});
export type DeviceDetail = z.output<typeof deviceDetailSchema>;

/** `GET /api/session`. Never carries team IDs or a write flag: derive those from `role`. */
export const sessionSchema = z.object({
  authenticated: bool,
  user: str,
  name: str,
  via: str,
  role: str,
  company_id: num,
});

/** `POST /api/login` */
export const loginSchema = z.object({ ok: bool, user: z.string(), name: str, role: z.string().catch('observer'), company_id: num });

export const companySchema = z.object({ id: num, name: z.string(), created: str, teams: num, devices: num, people: num, escalate_after_s: num.optional() });
export type Company = z.output<typeof companySchema>;
export const companiesSchema = listOf(companySchema).transform(rows => rows.filter((c): c is Company & { id: number } => c.id !== null));

/** `GET /api/people` (ANDROID_SERVER_UPDATE §5): a holder of zero or more devices. */
export const personSchema = z.object({
  id: num,
  name: z.string().catch(''),
  company_id: num,
  team_id: num,
  team: str,
  phone: str,
  notes: str,
  devices: z.array(z.object({ id: z.coerce.string() }).passthrough()).catch([]),
});
export type Person = z.output<typeof personSchema> & { id: number };
export const peopleSchema = listOf(personSchema).transform(rows => rows.filter((p): p is Person => p.id !== null));

export const teamSchema = z.object({ id: num, company_id: num, company: str, name: z.string(), people: num, devices: num });
export type Team = z.output<typeof teamSchema>;
export const teamsSchema = listOf(teamSchema).transform(rows => rows.filter((t): t is Team & { id: number } => t.id !== null));

export const positionsSchema = listOf(positionSchema).transform(rows =>
  rows.filter((p): p is Position & { lat: number; lon: number } => p.lat !== null && p.lon !== null),
);

export const reportSchema = z.object({ ts: z.string(), type: str, battery: num, steps: num, gsm: num, sats: num });
export const reportsSchema = listOf(reportSchema);

export const stepsDaySchema = z.object({ day: z.string(), steps: num });
export const stepsDailySchema = listOf(stepsDaySchema);

export const alarmSchema = z.object({
  id: idStr,
  device: str,
  ts: z.string(),
  kind: z.string().catch('UNKNOWN'),
  lat: num,
  lon: num,
  status: str.optional(),
  /** EView: 1 = stored on the device while offline and uploaded later. Never a live alert (EVIEW.md §3.5). */
  historical: bool,
});
export type Alarm = z.output<typeof alarmSchema>;
export const alarmsSchema = listOf(alarmSchema);

/** An incident as the tracker server's workflow sees it (web/incidents.php): owner, response and resolution are shared by every supervisor. */
export const serverIncidentSchema = z.object({
  id: idStr,
  device: idStr,
  name: str,
  team: str,
  phone: str,
  protocol: str,
  ts: z.string(),
  kind: z.string().catch('UNKNOWN'),
  severity: z.string().catch('warning'),
  lat: num,
  lon: num,
  ack_at: str,
  ack_by: str,
  owner: str,
  response_at: str,
  outcome: str,
  /** new | acknowledged | responding | resolved */
  lifecycle: z.string().catch('new'),
  resolved_at: str,
  resolved_by: str,
  note: str,
  /** The device itself reported the end or cancel afterwards. */
  cancelled: bool,
  /** Seconds before unacknowledged emergency escalates (device setting, else company default, else 120). */
  escalate_after_s: num.optional(),
});
export type ServerIncident = z.output<typeof serverIncidentSchema>;
export const serverIncidentsSchema = listOf(serverIncidentSchema);

export const incidentEventSchema = z.object({
  id: idStr,
  ts: z.string(),
  actor: str,
  /** created | ack | contact | response | transfer | note | resolve */
  type: z.string().catch('unknown'),
  data: z.record(z.string(), z.unknown()).nullish().catch(null),
});
export type IncidentEvent = z.output<typeof incidentEventSchema>;

export const incidentDetailSchema = serverIncidentSchema.extend({
  battery: num,
  last_seen: str,
  position: optionalPosition,
  events: listOf(incidentEventSchema).nullish().catch(null).transform(v => v ?? []),
});
export type IncidentDetail = z.output<typeof incidentDetailSchema>;

export const healthSchema = z.object({ id: idStr, device: str, ts: z.string(), kind: z.string(), v1: num, v2: num, v3: num });
export type HealthRow = z.output<typeof healthSchema>;
export const healthListSchema = listOf(healthSchema);

const stateEntrySchema = z.object({
  args: z.array(z.union([z.string(), z.number()]).transform(v => String(v))).catch([]),
  ts: str,
  source: str,
});
export type StateEntry = z.output<typeof stateEntrySchema>;

export const phonebookEntrySchema = z.object({ slot: num, name: str, number: str, ts: str });
export type PhonebookEntry = z.output<typeof phonebookEntrySchema>;

export const stateSchema = z.object({
  // PHP's json_encode turns an empty map into [], so accept any value and keep only object entries.
  latest: z
    .unknown()
    .optional()
    .transform(rec => {
      const out: Record<string, StateEntry> = {};
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return out;
      for (const [k, v] of Object.entries(rec)) {
        const r = stateEntrySchema.safeParse(v);
        if (r.success) out[k.toUpperCase()] = r.data;
      }
      return out;
    }),
  phonebook: listOf(phonebookEntrySchema).nullish().catch(null).transform(v => v ?? []),
});
export type WatchState = z.output<typeof stateSchema>;

export const eventSchema = z.object({ id: idStr, ts: z.string(), type: z.string().catch(''), cmd: str, raw: str.optional() });
export type WatchEvent = z.output<typeof eventSchema>;
export const eventsSchema = listOf(eventSchema);

export const zoneSchema = z.object({
  id: idStr,
  name: z.string().catch(''),
  lat: num,
  lon: num,
  radius: num,
  device: str.transform(v => v ?? ''),
  active: bool.optional(),
  direction: z.enum(['in', 'out']).nullish().catch(null),
  enabled: bool.optional(),
});
export type Zone = z.output<typeof zoneSchema>;
export const zonesSchema = listOf(zoneSchema);

export const zoneEventSchema = z.object({
  id: idStr,
  zone_id: str,
  zone_name: str,
  device: str,
  ts: z.string(),
  kind: z.enum(['enter', 'exit']).catch('exit'),
  lat: num,
  lon: num,
  accuracy: num,
});
export type ZoneEvent = z.output<typeof zoneEventSchema>;
export const zoneEventsSchema = listOf(zoneEventSchema);

export const welfareEventSchema = z.object({
  id: idStr,
  device: str,
  name: str,
  ts: z.string(),
  kind: z.string(),
});
export type WelfareEvent = z.output<typeof welfareEventSchema>;

export const welfareEventsResponseSchema = z.object({
  events: listOf(welfareEventSchema),
  cursor: num.transform(v => v ?? 0),
  has_more: bool,
});
export type WelfareEventsResponse = z.output<typeof welfareEventsResponseSchema>;

export const assigneeSchema = z.object({ username: z.string(), name: str, role: str });
export type Assignee = z.output<typeof assigneeSchema>;
export const assigneesSchema = listOf(assigneeSchema);

export const commandResultSchema = z.object({
  sent: bool,
  /** EView: the device is offline and the server will send the change when it reconnects (EVIEW.md §7). */
  queued: bool,
  content: z.string().catch(''),
  collector: str,
  after_event: num,
});
export type CommandResult = z.output<typeof commandResultSchema>;

export const okSchema = z.object({ ok: bool, id: idStr.optional() });

export const wifiScanNetworkSchema = z.object({
  mac: z.string(),
  rssi: num,
  band: z.string().catch('2.4'),
  name: z.string().catch(''),
  slot: num,
});
export type WifiScanNetwork = z.output<typeof wifiScanNetworkSchema>;

export const wifiScanResultSchema = z.object({
  result: num,
  last_at: str,
  networks: z.array(wifiScanNetworkSchema).catch([]),
});
export type WifiScanResult = z.output<typeof wifiScanResultSchema>;
/** POST /api/device_setup: the worker the wizard created or edited, and the team (null without one). */
export const deviceSetupResultSchema = z.object({ ok: bool, device: str, person: num, team_id: num });
export type DeviceSetupResult = z.output<typeof deviceSetupResultSchema>;

/** `GET /api/users` (ANDROID_SERVER_UPDATE §12). Only the username matters to the app: the wizard checks it is free. */
export const userRowSchema = z.object({ username: z.string() });
export const usersSchema = listOf(userRowSchema);
/** `POST /api/users_invite`: a one-time link the administrator hands over. It is a credential: never log it. */
export const inviteSchema = z.object({ link: z.string(), expires: z.string() });
export type Invite = z.output<typeof inviteSchema>;
/** `POST /api/company_save` */
export const companySavedSchema = z.object({ id: num }).transform((v, ctx) => {
  // PHP/PDO may send the new id as a string; `num` reads both. A missing id is a malformed answer, not "company 0".
  if (v.id === null) {
    ctx.addIssue({ code: 'custom', message: 'company id missing' });
    return z.NEVER;
  }
  return { id: v.id };
});

// ---- EView settings (GET /api/settings, EVIEW.md §4) ----
// A group is present only when the device reports it: that is the capability list, so absent stays undefined.

/** Parses `v` with `schema`; anything missing or malformed becomes undefined (the group is hidden). */
const group = <T extends z.ZodType>(schema: T) =>
  z
    .unknown()
    .optional()
    .transform((v): z.output<T> | undefined => {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
      const r = schema.safeParse(v);
      return r.success ? r.data : undefined;
    });

const hhmm = z
  .unknown()
  .optional()
  .transform(v => (typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v) ? v.padStart(5, '0') : null));

/** `name` is only there when the device holds one (EV05-family watches); it wins over names typed in the app. */
export const eviewContactSchema = z.object({ slot: num, enabled: bool, sms: bool, call: bool, number: str.transform(v => v ?? ''), name: str.transform(v => v?.trim() || undefined) });
export type EviewContact = z.output<typeof eviewContactSchema>;

const queueArgs = z.record(z.string(), z.unknown()).nullish().catch(null).transform(v => v ?? {});
export const queueEntrySchema = z.object({ key: z.string(), name: str, args: queueArgs, at: str, expires: str });
export type QueueEntry = z.output<typeof queueEntrySchema>;
export const queueDoneSchema = queueEntrySchema.extend({
  /** 0 applied, other number = refused (code), 'timeout' | 'expired' | 'cancelled' */
  result: z
    .unknown()
    .optional()
    .transform((v): number | string | null => (typeof v === 'number' ? v : typeof v === 'string' ? (/^\d+$/.test(v) ? Number(v) : v) : null)),
  done_at: str,
});
export type QueueDone = z.output<typeof queueDoneSchema>;

export const eviewSwitchesSchema = z.object({
  led: bool.optional(),
  voice: bool.optional(),
  vibration: bool.optional(),
  sos_speaker: bool.optional(),
  side_speaker: bool.optional(),
  sos_voice: bool.optional(),
  cell_loc: bool.optional(),
  wifi_loc: bool.optional(),
  ble_loc: bool.optional(),
  home_beacon: bool.optional(),
  home_wifi: bool.optional(),
  ble_stay: bool.optional(),
  ble_always: bool.optional(),
  activity: bool.optional(),
  steps: bool.optional(),
  auto_update: bool.optional(),
  agps: bool.optional(),
});
export type EviewSwitches = z.output<typeof eviewSwitchesSchema>;

export const eviewClockSchema = z.object({
  index: num,
  on: bool,
  time: hhmm,
  days: num,
  seconds: num,
  ring: num,
});
export type EviewClock = z.output<typeof eviewClockSchema>;

export const eviewButtonSchema = z.object({
  enabled: bool,
  trigger: z.enum(['long', 'double']).nullish().catch(null),
  tenths: num,
  task: num,
  feedback: num,
});
export type EviewButton = z.output<typeof eviewButtonSchema>;

export const eviewAnchorSlotSchema = z.object({
  slot: num,
  enabled: bool,
  mac: str.transform(v => v ?? ''),
  lat: num,
  lon: num,
  name: str.transform(v => v ?? ''),
});
export type EviewAnchorSlot = z.output<typeof eviewAnchorSlotSchema>;

export const eviewSettingsSchema = z.object({
  fall: group(z.object({ on: bool, call: bool, sens: num })),
  no_motion: group(z.object({ on: bool, call: bool, minutes: num })),
  tilt: group(z.object({ on: bool, dial: bool, angle: num, seconds: num })),
  motion: group(z.object({ on: bool, dial: bool, active_s: num, cooldown_s: num })),
  overspeed: group(z.object({ on: bool, kmh: num })),
  low_battery: group(z.object({ on: bool, level: num })),
  power: group(z.object({ alert_on: bool, alert_off: bool, sms_on: bool, sms_off: bool, voice: bool, voice_level: num.optional() })),
  report: group(z.object({ heartbeat_on: bool, heartbeat_s: num, moving_s: num, still_s: num, mode: num })),
  volume: group(z.object({ ring: num, speaker: num, mic: num, voice: num.optional() })),
  dnd: group(z.object({ on: bool, start: hhmm, end: hhmm })),
  /** Minutes east of UTC, in 15-minute steps (key 0x0E). */
  timezone: group(z.object({ minutes: num })),
  switches: group(eviewSwitchesSchema),
  welfare: group(z.object({ on: bool, interval_s: num, warning_s: num.optional(), call: bool.optional() })),
  sos: group(z.object({ talk_s: num, ring_s: num, cycles: num, interval_s: num })),
  continue_locate: group(z.object({ interval_s: num, duration_s: num })),
  phone_switches: group(
    z.object({
      rings: num,
      auto_answer: bool,
      authorized_callers_only: bool,
      button_hangup: bool,
      authorized_sms_only: bool,
    }),
  ),
  buttons: group(
    z.object({
      sos: group(eviewButtonSchema),
      call1: group(eviewButtonSchema),
      call2: group(eviewButtonSchema),
    }),
  ),
  name_in_sms: group(z.object({ enabled: bool, text: str.transform(v => v ?? '') })),
  heart_rate: group(z.object({ enabled: bool, interval_s: num })),
  spo2: group(z.object({ enabled: bool, interval_s: num })),
  medical_id: group(
    z.object({
      height_cm: num,
      weight_kg: num,
      blood_type: str.transform(v => v ?? 'none'),
      rh: str.transform(v => v ?? 'positive'),
      sex: str.transform(v => v ?? 'none'),
      birthday: str.transform(v => v ?? ''),
    }),
  ),
  gps: bool.optional(),
  beacon_slots: listOf(eviewAnchorSlotSchema)
    .optional()
    .catch(undefined)
    .transform(v => v?.filter(s => s.slot !== null && s.slot >= 0 && s.slot <= 19)),
  home_wifi_slots: listOf(eviewAnchorSlotSchema)
    .optional()
    .catch(undefined)
    .transform(v => v?.filter(s => s.slot !== null && s.slot >= 0 && s.slot <= 9)),
  clocks: listOf(eviewClockSchema)
    .optional()
    .catch(undefined)
    .transform(v => v?.filter(c => c.index !== null && c.index >= 1 && c.index <= 4)),
  contacts: listOf(eviewContactSchema)
    .optional()
    .catch(undefined)
    .transform(v => v?.filter(c => c.slot !== null && c.slot >= 1 && c.slot <= 10)),
});
export type EviewSettings = z.output<typeof eviewSettingsSchema>;

// ---- AeroSense radar (RADAR.md): the settings the radar reported, and live room data ----
export const radarSettingsSchema = z.object({
  install_height: num,
  work_range: num,
  fall_timer: num,
  /** 0 = high sensitivity, 1 = fewer false alerts */
  fall_mode: num,
  invade_enable: bool,
  heatmap_enable: bool,
});
export type RadarSettings = z.output<typeof radarSettingsSchema>;

export const radarLiveSchema = z.object({
  presence: z.object({ present: bool, time: str }).nullish().catch(null).transform(v => v ?? null),
  headcount: num,
  wifi_dbm: num,
});
export type RadarLive = z.output<typeof radarLiveSchema>;

const asObject = (v: unknown): Record<string, unknown> | undefined =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;

// A radar's `settings` has its own shape: move it aside so the EView parsing below never sees it.
export const settingsSchema = z.preprocess(
  v => {
    const o = asObject(v);
    return o?.protocol === 'radar' ? { ...o, radar: o.settings, settings: undefined } : v;
  },
  z.object({
    protocol: str,
    ts: str,
    online: bool,
    settings: z
      .unknown()
      .optional()
      .transform((v): EviewSettings => {
        const r = eviewSettingsSchema.safeParse(asObject(v) ?? {});
        return r.success ? r.data : ({} as EviewSettings);
      }),
    radar: group(radarSettingsSchema),
    live: z
      .unknown()
      .optional()
      .transform((v): RadarLive | undefined => {
        const o = asObject(v);
        const r = o ? radarLiveSchema.safeParse(o) : undefined;
        return r?.success ? r.data : undefined;
      }),
    queue: listOf(queueEntrySchema).nullish().catch(null).transform(v => v ?? []),
    queue_done: listOf(queueDoneSchema).nullish().catch(null).transform(v => v ?? []),
  }),
);
export type DeviceSettings = z.output<typeof settingsSchema>;

/** Fixed indoor positioning anchor: Navi Beacon (BLE) or Navi Wi-Fi (AP MAC) pinned to GPS coordinates. */
export const locationAnchorSchema = z.object({
  id: idStr,
  name: z.string(),
  mac: z.string(),
  lat: z.coerce.number(),
  lon: z.coerce.number(),
  company_id: idStr.nullish().transform(v => v ?? null),
  team_id: idStr.nullish().transform(v => v ?? null),
});
export type LocationAnchor = z.output<typeof locationAnchorSchema>;
export const locationAnchorsSchema = listOf(locationAnchorSchema);
