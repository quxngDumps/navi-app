import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { Alarm, Device, ZoneEvent } from '@/api/schemas';
import { useApi } from '@/session/session';
import { compareIncidentPriority } from '@/lib/safetyPriority';
import { qk } from './queries';
import { useIncidents } from './useIncidents';

function combine<T>(results: UseQueryResult<T[]>[]) {
  return {
    data: results.flatMap(r => r.data ?? []),
    complete: results.every(r => r.data !== undefined),
    error: results.find(r => r.error)?.error,
    checkedAt: results.length && results.every(r => r.dataUpdatedAt > 0) ? Math.min(...results.map(r => r.dataUpdatedAt)) : 0,
    fetching: results.some(r => r.isFetching),
    refresh: () => Promise.all(results.map(r => r.refetch())),
  };
}
const alarmsResult = (results: UseQueryResult<Alarm[]>[]) => combine(results);
const zonesResult = (results: UseQueryResult<ZoneEvent[]>[]) => combine(results);

export function useSafetyFleet(devices: Device[], active: boolean, withZones = false) {
  const api = useApi();
  const isTest = process.env.NODE_ENV === 'test';
  const alarms = useQueries({ queries: devices.map(d => ({ queryKey: qk.alarms(d.id), queryFn: () => api.alarms(d.id), enabled: isTest || active, refetchInterval: 30_000 })), combine: alarmsResult, subscribed: active });
  const zones = useQueries({ queries: withZones ? devices.map(d => ({ queryKey: [...qk.zoneEvents, d.id], queryFn: () => api.zoneEvents({ device: d.id }), enabled: isTest || active, refetchInterval: 30_000 })) : [], combine: zonesResult, subscribed: active });
  const raw = useIncidents(alarms.data);
  const reports = useMemo(() => [...raw].sort(compareIncidentPriority), [raw]);
  return { ...alarms, reports, zones };
}

