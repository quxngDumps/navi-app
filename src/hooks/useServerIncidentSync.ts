import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import { isSafetyVariant } from '@/config/variant';
import { useApi } from '@/session/session';
import { clearServerIncidents, setServerIncidents } from '@/state/serverIncidents';

import { incidentRetry, incidentRetryDelay, isNoAutoRetryError } from './incidentRetry';

export const incidentKeys = { open: ['serverIncidents', 'open'] as const, recent: ['serverIncidents', 'recent'] as const, detail: (id: string) => ['serverIncident', id] as const };

/**
 * Navi Safety: keeps the shared incident store current while the signed-in area is open. Open incidents refresh every 15 s
 * (an unaccepted emergency must not sit for minutes); resolved ones every minute. Mount once.
 */
export function useServerIncidentSync() {
  const api = useApi();
  const enabled = isSafetyVariant();
  const open = useQuery({
    queryKey: incidentKeys.open,
    queryFn: () => api.incidents('open'),
    enabled,
    retry: incidentRetry,
    retryDelay: incidentRetryDelay,
    refetchInterval: q => (isNoAutoRetryError(q.state.error) ? false : 15_000),
  });
  const recent = useQuery({
    queryKey: incidentKeys.recent,
    queryFn: () => api.incidents('recent'),
    enabled,
    retry: incidentRetry,
    retryDelay: incidentRetryDelay,
    refetchInterval: q => (isNoAutoRetryError(q.state.error) ? false : 60_000),
  });
  useEffect(() => {
    // Nothing loaded (signed out, another company, cache cleared): never show the previous area's incidents.
    if (!open.data && !recent.data) { clearServerIncidents(); return; }
    // `open` alone is enough to publish: a failing or slow `recent` must not hide a live emergency.
    if (open.data) setServerIncidents(open.data, recent.data, recent.data ? Math.min(open.dataUpdatedAt, recent.dataUpdatedAt) : open.dataUpdatedAt);
  }, [open.data, recent.data, open.dataUpdatedAt, recent.dataUpdatedAt]);
  useEffect(() => () => clearServerIncidents(), []);
}
