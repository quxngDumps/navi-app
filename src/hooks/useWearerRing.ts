import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';

import type { Alarm, Device } from '@/api/schemas';
import { ringColor } from '@/lib/status';
import { useApi } from '@/session/session';
import { useTheme } from '@/theme';

import { qk, useAlarms } from './queries';
import { useIncidents } from './useIncidents';

export function useWearerRing(device: Device | null | undefined) {
  const focused = useIsFocused();
  const reports = useIncidents(useAlarms(device?.id, focused).data ?? []);
  const { c } = useTheme();
  return device ? c[ringColor(device, reports)] : c.text2;
}

const combine = (results: UseQueryResult<Alarm[]>[]) => results.flatMap(result => result.data ?? []);

/** Shared query keys deduplicate selected-wearer queries; hidden maps stop observing/polling. */
export function useFleetIncidents(devices: Device[], active: boolean) {
  const api = useApi();
  const alarms = useQueries({
    queries: devices.map(d => ({ queryKey: qk.alarms(d.id), queryFn: () => api.alarms(d.id), refetchInterval: 30_000 })),
    combine,
    subscribed: active,
  });
  return useIncidents(alarms);
}
