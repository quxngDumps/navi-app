// Retry, backoff, and error-message policy for Navi Safety incident loading.
// Prevents retry loops on 404/401, honours Retry-After on 429, and uses bounded exponential backoff on 5xx/network.
import { isApiError } from '@/api/errors';
import type { T } from '@/lib/format';

export const INCIDENT_MAX_RETRIES = 3;
export const INCIDENT_RATE_LIMIT_MAX_RETRIES = 1;
export const INCIDENT_BACKOFF_MS = [2_000, 4_000, 8_000] as const;
export const INCIDENT_RATE_LIMIT_DEFAULT_MS = 10_000;

export type IncidentErrorKind = 'auth' | 'not_found' | 'rate_limited' | 'server';

export function isAuthError(error: unknown): boolean {
  return isApiError(error) && (error.kind === 'auth' || error.status === 401);
}

export function isNoAutoRetryError(error: unknown): boolean {
  if (!isApiError(error)) return false;
  if (error.kind === 'auth' || error.status === 401) return true;
  if (error.kind === 'parse') return true;
  if (error.kind === 'http') {
    if (error.status === 429) return false;
    if (error.status !== null && error.status >= 500) return false;
    // 404, 403, 400 and other client errors must never be retried automatically.
    return true;
  }
  return false;
}

export function incidentRetry(failureCount: number, error: unknown): boolean {
  if (isNoAutoRetryError(error)) return false;
  if (isApiError(error) && error.kind === 'http' && error.status === 429) {
    return failureCount < INCIDENT_RATE_LIMIT_MAX_RETRIES;
  }
  return failureCount < INCIDENT_MAX_RETRIES;
}

export function incidentRetryDelay(attemptIndex: number, error: unknown): number {
  if (isApiError(error) && error.kind === 'http' && error.status === 429) {
    const sec = error.retryAfter;
    return sec !== null && sec > 0 ? sec * 1_000 : INCIDENT_RATE_LIMIT_DEFAULT_MS;
  }
  return INCIDENT_BACKOFF_MS[Math.min(attemptIndex, INCIDENT_BACKOFF_MS.length - 1)] ?? 8_000;
}

export function classifyIncidentError(error: unknown): IncidentErrorKind {
  if (isApiError(error)) {
    if (error.kind === 'auth' || error.status === 401) return 'auth';
    if (error.kind === 'http') {
      if (error.status === 404 || error.status === 403) return 'not_found';
      if (error.status === 429) return 'rate_limited';
      if (error.status !== null && error.status >= 500) return 'server';
    }
    if (error.kind === 'network' || error.kind === 'timeout') return 'server';
  }
  return 'server';
}

export function incidentErrorMessage(t: T, error: unknown): string {
  switch (classifyIncidentError(error)) {
    case 'auth': return t('inc_err_auth');
    case 'not_found': return t('inc_err_not_found');
    case 'rate_limited': return t('inc_err_rate_limited');
    case 'server': return t('inc_err_server');
  }
}
