import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { Alarm } from '@/api/schemas';
import { incidents, INCIDENT_OPEN_MS } from '@/lib/incidents';
import { useHandling } from '@/state/profiles';
import { useServerIncidents } from '@/state/serverIncidents';

/**
 * Re-evaluate expiry even with cached data; resume immediately after backgrounding. A live alarm stamped slightly ahead of
 * this phone's clock is re-checked at its own timestamp, so it is not stuck as "future" until something else re-renders.
 */
export function useIncidentNow(alarms: Alarm[]) {
  return useDeadlineNow(alarms.filter(a => !a.historical).flatMap(a => {
    const at = Date.parse(a.ts);
    return [at, at + INCIDENT_OPEN_MS + 1];
  }).filter(Number.isFinite));
}

/**
 * `now` for deadline-driven views. It advances at each deadline, on foregrounding, and whenever the set of deadlines
 * changes (fresh data arrived), so an alarm that landed after mount is judged against the present, not the mount time.
 */
export function useDeadlineNow(deadlines: number[]) {
  const [now, setNow] = useState(Date.now);
  const next = Math.min(...deadlines.filter(at => at > now));
  const key = deadlines.join(',');
  const seenKey = useRef(key);
  useEffect(() => {
    if (seenKey.current === key) return;
    seenKey.current = key;
    setNow(Date.now());
  }, [key]);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    // Schedule the next boundary instead of re-rendering the map on a polling clock.
    const timer = Number.isFinite(next) ? setTimeout(refresh, Math.max(0, Math.min(next - Date.now(), 2_147_483_647))) : undefined;
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => { clearTimeout(timer); subscription.remove(); };
    // `now` re-arms the timer when it fired early or was clamped: `next` itself is unchanged in those cases.
  }, [next, now]);
  return now;
}

export function useIncidents(alarms: Alarm[]) {
  const handling = useHandling();
  const now = useIncidentNow(alarms);
  const server = useServerIncidents();
  // `incidents` consults the server snapshot itself; depending on it here recomputes when the snapshot changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => incidents(alarms, handling, now), [alarms, handling, now, server]);
}
