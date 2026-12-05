import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { IncidentEventInput, IncidentOutcome } from '@/api/client';
import { isApiError } from '@/api/errors';
import { toast } from '@/components/Toast';
import { hapticNotify } from '@/platform/haptics';
import { useApi, useSession } from '@/session/session';

import { incidentRetry, incidentRetryDelay, isAuthError, isNoAutoRetryError } from './incidentRetry';
import { incidentKeys } from './useServerIncidentSync';

/**
 * One incident with its timeline.
 * - 404 / 403 / 400: never retried automatically; waits for pull-to-refresh or Retry.
 * - 401: runs the existing session-restore check once; redirects to sign-in if that fails.
 * - 429: honours Retry-After (default 10 s), bounded retries, never a tight loop.
 * - Network / 5xx: exponential backoff (2 s, 4 s, 8 s, max 3 retries).
 * - While loaded and unresolved, polls every 10 s while focused.
 */
export function useIncidentDetail(id: string | undefined) {
  const api = useApi();
  const { recoverSession, signOut } = useSession();
  const focused = useIsFocused();
  const query = useQuery({
    queryKey: incidentKeys.detail(id ?? ''),
    queryFn: () => api.incident(id!),
    enabled: !!id,
    retry: incidentRetry,
    retryDelay: incidentRetryDelay,
    refetchInterval: q => (focused && !q.state.error && q.state.data && q.state.data.lifecycle !== 'resolved' ? 10_000 : false),
    refetchOnWindowFocus: q => !q.state.error,
    refetchOnReconnect: q => !isNoAutoRetryError(q.state.error),
  });

  // Track 401 recovery per incident so it runs at most once; if it still 401s after restore, sign out to login.
  const authTriedId = useRef<string | null>(null);
  const authHandledError = useRef<unknown>(null);
  const { error, refetch } = query;

  useEffect(() => {
    authTriedId.current = null;
    authHandledError.current = null;
  }, [id]);

  useEffect(() => {
    if (!id || !isAuthError(error)) return;
    if (authHandledError.current === error) return;
    authHandledError.current = error;
    let alive = true;
    if (authTriedId.current === id) {
      void signOut();
      return;
    }
    authTriedId.current = id;
    void recoverSession().then(restored => {
      if (alive && restored) void refetch();
    });
    return () => { alive = false; };
  }, [id, error, refetch, recoverSession, signOut]);

  return query;
}

/** Accept, log, note and close. Every action refreshes the shared list, so badges and bands update at once. */
export function useIncidentActions(id: string | undefined) {
  const api = useApi();
  const qc = useQueryClient();
  const { t } = useTranslation();
  // Keyed by incident, so switching incident shows a clean state without resetting it from an effect.
  const [status, setStatus] = useState<{ id?: string; busy: boolean; failed: boolean }>({ busy: false, failed: false });
  const { busy, failed } = status.id === id ? status : { busy: false, failed: false };
  // `busy` is state and lags a render behind a second tap; the ref blocks a duplicate POST immediately.
  const inFlight = useRef(false);
  // Changes with the incident and on unmount, so a slow answer for the previous incident cannot set this one's state.
  const epoch = useRef(0);
  useEffect(() => {
    epoch.current++;
    inFlight.current = false;
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- the counter is not a DOM ref; the latest value is the point
      epoch.current++;
    };
  }, [id]);

  const run = useCallback(async (action: () => Promise<void>) => {
    if (!id || inFlight.current) return false;
    const mine = epoch.current;
    inFlight.current = true;
    setStatus({ id, busy: true, failed: false });
    const refresh = () => Promise.all([
      qc.invalidateQueries({ queryKey: incidentKeys.detail(id) }),
      qc.invalidateQueries({ queryKey: incidentKeys.open }),
      qc.invalidateQueries({ queryKey: incidentKeys.recent }),
    ]);
    try {
      await action();
      // The server has the change whether or not this screen is still here: always refresh what other screens show.
      await refresh();
      if (mine === epoch.current) hapticNotify('success');
      return true;
    } catch (e) {
      // A colleague accepted first: say who, show their record, and do not retry. A toast, because the card that asked
      // moves or disappears as soon as the list refreshes.
      if (isApiError(e) && e.status === 409 && e.code === 'already_accepted') {
        toast(t('inc_already_accepted', { who: String(e.body?.owner ?? '') }), true);
        await refresh();
        if (mine === epoch.current) setStatus({ id, busy: false, failed: false });
        return false;
      }
      if (mine === epoch.current) {
        hapticNotify('error');
        setStatus({ id, busy: false, failed: true });
      }
      return false;
    } finally {
      if (mine === epoch.current) {
        inFlight.current = false;
        setStatus(prev => (prev.id === id ? { ...prev, busy: false } : prev));
      }
    }
  }, [id, qc, t]);

  return {
    busy,
    failed,
    accept: () => run(() => api.incidentAck(id!)),
    event: (event: IncidentEventInput) => run(() => api.incidentEvent(id!, event)),
    resolve: (outcome: IncidentOutcome, note?: string) => run(() => api.incidentResolve(id!, outcome, note)),
  };
}
