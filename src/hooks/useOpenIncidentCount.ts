import { isSafetyVariant } from '@/config/variant';
import { kindSeverity, splitKinds } from '@/lib/alarms';
import { useSelectedWatch } from '@/state/selection';
import { useServerIncidents } from '@/state/serverIncidents';

import { useAlarms, useDevices } from './queries';
import { useIncidents } from './useIncidents';

/**
 * The red badge. Navi Safety counts emergencies nobody has accepted straight from the shared server list, which the app
 * keeps current anyway; it no longer starts a per-worker alarm poll just to draw a number on a tab.
 */
export function useOpenIncidentCount(): number {
  const safety = isSafetyVariant();
  const devices = useDevices();
  const current = useSelectedWatch(devices.data);
  const server = useServerIncidents();
  const alarms = useAlarms(safety ? undefined : current?.id);
  const reports = useIncidents(alarms.data ?? []);
  if (safety) {
    return [...server.rows.values()].filter(r => r.protocol !== 'radar' && r.lifecycle === 'new' && splitKinds(r.kind).some(k => kindSeverity(k) === 'critical')).length;
  }
  return reports.filter(i => i.device === current?.id && i.state === 'open').length;
}
