// Navi Safety: what a setting just sent looks like on screen until the server catches up.
//
// Two kinds of write are laid over the server's copy: a setting written over Bluetooth (and read back from the device), and a
// setting sent through the server that the device has not reported yet. Either way the new value shows at once and stays
// through refetches; a send that fails is forgotten again (`forgetWrites`).
//
// The app shows the settings the server holds, and the server only learns a new value when the device next reports its settings.
// A setting written over Bluetooth (and read back from the device) would otherwise keep showing its old value. So each verified
// write is remembered here and laid over the server's copy, until that copy changes (its `ts`): after that the server's own
// value is shown, which is the device's.
import type { CommandArgs, CommandName } from '@/api/client';
import type { DeviceSettings } from '@/api/schemas';

export type OverlayEntry = { command: CommandName; args: unknown; baseTs: string };
type Entry = OverlayEntry;
const overlays = new Map<string, Entry[]>();

/** Remembers a setting the device holds or is being sent. `baseTs` is the `ts` of the server's copy at the time, so the overlay ends when it changes. */
export function rememberWrite<C extends CommandName>(device: string, command: C, args: CommandArgs[C], baseTs: string | null): OverlayEntry {
  const base = baseTs ?? '';
  const entry: Entry = { command, args, baseTs: base };
  const entries = (overlays.get(device) ?? []).filter(e => e.baseTs === base);
  overlays.set(device, [...entries, entry]);
  return entry;
}

/** Remembers a setting the device now holds (written and read back over Bluetooth). */
export function rememberBluetoothWrite<C extends CommandName>(device: string, command: C, args: CommandArgs[C], baseTs: string) {
  rememberWrite(device, command, args, baseTs);
}

/** Drops writes that did not happen (the send failed or the device refused), so the server's value shows again. */
export function forgetWrites(device: string, entries: readonly OverlayEntry[]) {
  const left = (overlays.get(device) ?? []).filter(e => !entries.includes(e));
  if (left.length) overlays.set(device, left);
  else overlays.delete(device);
}

export const clearBluetoothOverlays = () => overlays.clear();

type Group = Record<string, unknown>;
const bit = (v: unknown) => (v ? 1 : 0);
const merge = (current: unknown, patch: Group): Group => ({ ...(current && typeof current === 'object' ? (current as Group) : {}), ...patch });
const defined = (o: Group): Group => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/** Applies one remembered write to the settings the server reported. The fields mirror the server's own decoding. */
function apply(s: Group, e: Entry): Group {
  const a = e.args as Record<string, unknown>;
  switch (e.command) {
    case 'set_fall': return { ...s, fall: merge(s.fall, { on: bit(a.on), call: bit(a.call), sens: a.sens }) };
    case 'set_no_motion': return { ...s, no_motion: merge(s.no_motion, { on: bit(a.on), call: bit(a.call), minutes: a.minutes }) };
    case 'set_tilt': return { ...s, tilt: merge(s.tilt, { on: bit(a.on), dial: bit(a.dial), angle: a.angle, seconds: a.seconds }) };
    case 'set_motion': return { ...s, motion: merge(s.motion, { on: bit(a.on), dial: bit(a.dial), active_s: a.active_s, cooldown_s: a.cooldown_s }) };
    case 'set_overspeed': return { ...s, overspeed: merge(s.overspeed, { on: bit(a.on), kmh: a.kmh }) };
    case 'set_low_battery': {
      const power = defined({
        alert_on: a.alert_on === undefined ? undefined : bit(a.alert_on), alert_off: a.alert_off === undefined ? undefined : bit(a.alert_off),
        sms_on: a.sms_on === undefined ? undefined : bit(a.sms_on), sms_off: a.sms_off === undefined ? undefined : bit(a.sms_off),
        voice: a.voice === undefined ? undefined : bit(a.voice),
      });
      return { ...s, low_battery: merge(s.low_battery, { on: bit(a.on), level: a.level }), ...(Object.keys(power).length ? { power: merge(s.power, power) } : {}) };
    }
    case 'set_report': return { ...s, report: merge(s.report, defined({ moving_s: a.moving_s, still_s: a.still_s, heartbeat_s: a.heartbeat_s, heartbeat_on: a.heartbeat_on === undefined ? undefined : bit(a.heartbeat_on) })) };
    case 'set_mode': return { ...s, report: merge(s.report, { mode: a.mode }) };
    case 'set_volume': {
      // Only the volumes the device has were written; the others are left as the server shows them.
      const have = (s.volume ?? {}) as Group;
      return { ...s, volume: merge(s.volume, defined({ ring: 'ring' in have ? a.ring : undefined, mic: 'mic' in have ? a.mic : undefined, speaker: 'speaker' in have ? a.speaker : undefined })) };
    }
    case 'set_dnd': return { ...s, dnd: merge(s.dnd, { on: bit(a.on), start: a.start, end: a.end }) };
    case 'set_timezone': return { ...s, timezone: merge(s.timezone, { minutes: a.minutes }) };
    case 'set_switches': return { ...s, switches: merge(s.switches, Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined).map(([k, v]) => [k, bit(v)]))) };
    case 'set_welfare': return { ...s, welfare: merge(s.welfare, defined({ on: a.on === undefined ? undefined : bit(a.on), interval_s: a.interval_s, warning_s: a.warning_s, call: a.call === undefined ? undefined : bit(a.call) })) };
    case 'set_clock': {
      const clocks = ((s.clocks as Group[] | undefined) ?? []).filter(c => c.index !== a.index);
      const changed = { index: a.index, on: bit(a.on), time: a.time, days: a.days, seconds: a.seconds, ring: a.ring };
      return { ...s, clocks: [...clocks, changed].sort((x, y) => Number(x.index) - Number(y.index)) };
    }
    case 'set_contact': {
      const contacts = ((s.contacts as Group[] | undefined) ?? []).filter(c => c.slot !== a.slot);
      const kept = ((s.contacts as Group[] | undefined) ?? []).find(c => c.slot === a.slot);
      const changed = { ...(kept ?? {}), slot: a.slot, enabled: 1, sms: bit(a.sms), call: bit(a.call), number: a.number, ...(a.name !== undefined ? (String(a.name) ? { name: a.name } : { name: undefined }) : {}) };
      return { ...s, contacts: [...contacts, changed].sort((x, y) => Number(x.slot) - Number(y.slot)) };
    }
    case 'clear_contact': return { ...s, contacts: ((s.contacts as Group[] | undefined) ?? []).filter(c => c.slot !== a.slot) };
    // Sent through the server only; their fields carry the command's own names.
    case 'set_sos': return { ...s, sos: merge(s.sos, a) };
    case 'set_phone_switches': return { ...s, phone_switches: merge(s.phone_switches, a) };
    case 'set_continue_locate': return { ...s, continue_locate: merge(s.continue_locate, a) };
    case 'set_heart_rate': return { ...s, heart_rate: merge(s.heart_rate, a) };
    case 'set_spo2': return { ...s, spo2: merge(s.spo2, a) };
    case 'set_name_in_sms': return { ...s, name_in_sms: merge(s.name_in_sms, a) };
    case 'set_medical_id': return { ...s, medical_id: merge(s.medical_id, a) };
    default: return s;
  }
}

/** The server's settings with what was written over Bluetooth laid over them, for as long as the server's copy has not changed. */
export function withBluetoothWrites(device: string, data: DeviceSettings): DeviceSettings {
  const entries = overlays.get(device);
  if (!entries?.length) return data;
  const live = entries.filter(e => e.baseTs === (data.ts ?? ''));
  if (live.length !== entries.length) overlays.set(device, live);
  if (!live.length) return data;
  return { ...data, settings: live.reduce((s, e) => apply(s as Group, e), data.settings as Group) as DeviceSettings['settings'] };
}
