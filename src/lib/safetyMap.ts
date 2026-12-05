import type { Device } from '@/api/schemas';
import { isRadar } from './family';
import type { Incident } from './incidents';
import { ringColor } from './status';

export type SafetyMapFilter = 'all' | 'workers' | 'alert' | 'online' | 'offline' | 'lowbat' | 'attention';

/** What a supervisor must know about one worker, worst first. Drives the dot colour and the ranked list. */
export type SafetyStatus = 'incident' | 'handled' | 'problem' | 'offline' | 'ok';
export const STATUS_RANK: Record<SafetyStatus, number> = { incident: 0, handled: 1, offline: 2, problem: 3, ok: 4 };

export function safetyStatus(d: Pick<Device, 'id' | 'online' | 'battery'>, reports: Incident[]): SafetyStatus {
  if (reports.some(i => i.device === d.id && i.state === 'open')) return 'incident';
  if (reports.some(i => i.device === d.id && i.state === 'acknowledged')) return 'handled';
  if (!d.online) return 'offline';
  if (d.battery !== null && d.battery < 20) return 'problem';
  return 'ok';
}

export function buildSafetyStatusMap(devices: Pick<Device, 'id' | 'online' | 'battery'>[], reports: Incident[]): Map<string, SafetyStatus> {
  const open = new Set<string>();
  const ack = new Set<string>();
  for (const r of reports) {
    if (r.state === 'open') open.add(r.device);
    else if (r.state === 'acknowledged') ack.add(r.device);
  }
  const map = new Map<string, SafetyStatus>();
  for (const d of devices) {
    map.set(
      d.id,
      open.has(d.id) ? 'incident'
        : ack.has(d.id) ? 'handled'
        : !d.online ? 'offline'
        : d.battery !== null && d.battery < 20 ? 'problem'
        : 'ok',
    );
  }
  return map;
}

export function filterSafetyDevices(devices: Device[], filter: SafetyMapFilter, reports: Incident[]) {
  return devices.filter(d => filter === 'all' || (filter === 'workers' ? !isRadar(d) : filter === 'alert' ? ringColor(d, reports) === 'sos'
    : filter === 'attention' ? safetyStatus(d, reports) !== 'ok'
    : filter === 'online' ? d.online : filter === 'offline' ? !d.online : d.battery !== null && d.battery < 20));
}
