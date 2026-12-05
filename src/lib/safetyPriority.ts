import type { ServerIncident } from '@/api/schemas';

import { kindSeverity, splitKinds } from './alarms';
import type { Incident } from './incidents';

export type Tier = 1 | 2 | 3;
const MAINTENANCE = ['LOW_BATTERY', 'POWER_OFF', 'SIM_CHANGE', 'TEST_ALERT'];

/**
 * The website's tiers: 1 emergency, 3 maintenance (nothing but battery, power, SIM or test reports), 2 everything else.
 * An emergency is what the server calls critical, or what this app treats as one. No motion is an emergency by the
 * owner's decision (2026-12-01), whatever the server says. Tilt is still treated the same way: making it a warning
 * waits until the app lists tier 2 incidents, or it would drop out of the queue.
 */
export function incidentTier(severity: string | null | undefined, kind: string): Tier {
  const kinds = splitKinds(kind);
  if (severity === 'critical' || kinds.some(k => kindSeverity(k) === 'critical')) return 1;
  return kinds.every(k => MAINTENANCE.some(m => k.startsWith(m))) ? 3 : 2;
}

export const tierOf = (i: Incident) => incidentTier(i.server?.severity, i.alarm.kind);

/** An emergency nobody has accepted: the only thing drawn solid red, from the first second. */
export const isUrgent = (i: Incident) => i.state === 'open' && tierOf(i) === 1;

const timeOf = (ts: string) => Number.isFinite(Date.parse(ts)) ? Date.parse(ts) : 0;

/** Tier, then unaccepted before accepted, then longest waiting. Stable across every Safety queue. */
export function compareIncidentPriority(a: Incident, b: Incident) {
  return tierOf(a) - tierOf(b)
    || Number(b.state === 'open') - Number(a.state === 'open')
    || timeOf(a.alarm.ts) - timeOf(b.alarm.ts)
    || a.id.localeCompare(b.id);
}

export function compareServerIncidentPriority(a: ServerIncident, b: ServerIncident) {
  return incidentTier(a.severity, a.kind) - incidentTier(b.severity, b.kind)
    || Number(b.lifecycle === 'new') - Number(a.lifecycle === 'new')
    || timeOf(a.ts) - timeOf(b.ts)
    || a.id.localeCompare(b.id);
}
