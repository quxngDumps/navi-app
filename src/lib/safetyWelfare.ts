import type { Alarm, Device, DeviceSettings } from '@/api/schemas';

import { splitKinds } from './alarms';

export type WelfareReport = { state: 'checkin' | 'checkout' | 'overdue'; alarm: Alarm };

/** Last reported event, not a claim that a shift is currently active or a schedule was missed. */
export function latestWelfareReport(alarms: Alarm[], device: string, now = Date.now()): WelfareReport | undefined {
  const reports = alarms.filter(a => a.device === device && !a.historical && Number.isFinite(Date.parse(a.ts)) && Date.parse(a.ts) <= now)
    .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
  for (const alarm of reports) {
    const kinds = splitKinds(alarm.kind);
    if (kinds.includes('WELFARE')) return { state: 'overdue', alarm };
    if (kinds.includes('WELFARE_CHECKOUT')) return { state: 'checkout', alarm };
    if (kinds.includes('WELFARE_CHECKIN')) return { state: 'checkin', alarm };
  }
  return undefined;
}

/** Device IDs whose latest welfare report is overdue and that are not already in an active incident. */
export function overdueDeviceIds(
  workers: Pick<Device, 'id'>[],
  alarms: Alarm[],
  activeIncidentDeviceIds: ReadonlySet<string>,
  now = Date.now(),
): Set<string> {
  const alarmsByDevice = new Map<string, Alarm[]>();
  for (const a of alarms) {
    if (!a.device) continue;
    const list = alarmsByDevice.get(a.device);
    if (list) list.push(a);
    else alarmsByDevice.set(a.device, [a]);
  }
  const overdue = new Set<string>();
  for (const w of workers) {
    if (activeIncidentDeviceIds.has(w.id)) continue;
    if (latestWelfareReport(alarmsByDevice.get(w.id) ?? [], w.id, now)?.state === 'overdue') {
      overdue.add(w.id);
    }
  }
  return overdue;
}

/** Only device-reported groups establish whether Man-Down detection is configured. */
export function manDownProtection(settings: DeviceSettings | undefined): 'enabled' | 'disabled' | 'unknown' {
  const groups = settings?.settings;
  const switches = [groups?.no_motion?.on, groups?.tilt?.on].filter((on): on is boolean => typeof on === 'boolean');
  if (!switches.length) return 'unknown';
  return switches.some(Boolean) ? 'enabled' : 'disabled';
}

export type DeviceProtectionSummary = 'missing_sos' | 'alerts_off' | 'active' | 'unknown';

/** Summarizes device protection readiness from reported device settings without guessing when unread. */
export function deviceProtectionSummary(settings: DeviceSettings | undefined): DeviceProtectionSummary {
  if (!settings?.ts || !settings.settings) return 'unknown';
  const g = settings.settings;
  if (Array.isArray(g.contacts) && !g.contacts.some(c => Boolean(c.number && c.number.trim()))) {
    return 'missing_sos';
  }
  const flags = [g.fall?.on, g.no_motion?.on, g.tilt?.on].filter((v): v is boolean => typeof v === 'boolean');
  if (flags.length > 0 && flags.every(v => !v)) return 'alerts_off';
  if (flags.some(Boolean)) return 'active';
  return 'unknown';
}
