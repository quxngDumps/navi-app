import type { Alarm, ServerIncident } from '@/api/schemas';

import { closes, isEndKind, kindSeverity, kindType, splitKinds } from './alarms';

export const INCIDENT_OPEN_MS = 2 * 60 * 60_000;
export type Handling = 'handling' | 'false_alarm';
export type Incident = {
  id: string;
  device: string;
  kind: 'sos' | 'fall' | 'vital' | 'worker';
  startedAt: string;
  state: 'open' | 'acknowledged' | 'closed' | 'false_alarm';
  closedReason?: 'end_signal' | 'expired' | 'handled';
  alarm: Alarm;
  /** Navi Safety: the server's shared workflow record. State, owner and outcome come from it, not from this phone. */
  server?: ServerIncident;
};

/** Read the previous phone-local list as handling entries; persist maps as JSON objects. */
export function handlingEntries(value: unknown): [string, Handling][] {
  if (Array.isArray(value)) return value.filter((id): id is string => typeof id === 'string').map(id => [id, 'handling']);
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).filter((entry): entry is [string, Handling] => entry[1] === 'handling' || entry[1] === 'false_alarm');
}

/** All critical kinds on a mixed row must have ended before the row is resolved. */
export function endOf(alarm: Alarm, alarms: Alarm[], now = Date.now()): Alarm | undefined {
  const kinds = splitKinds(alarm.kind).filter(k => kindSeverity(k) === 'critical');
  // An alarm with no device would otherwise "match" every other device-less row as its end signal.
  if (!kinds.length || alarm.device === null) return undefined;
  const remaining = new Set(kinds);
  const ends = alarms.filter(a => a.device === alarm.device && a.id !== alarm.id && Date.parse(a.ts) >= Date.parse(alarm.ts))
    .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  for (const a of ends) {
    for (const e of splitKinds(a.kind).filter(isEndKind)) {
      // A stored or future-stamped end report is not evidence that a live alarm ended (a device replaying its offline
      // log, or a clock ahead of this phone), whichever kind of emergency it is.
      if (a.historical || !Number.isFinite(Date.parse(a.ts)) || Date.parse(a.ts) > now) continue;
      for (const k of remaining) if (closes(e, k)) remaining.delete(k);
    }
    if (!remaining.size) return a;
  }
  return undefined;
}

function derivedIncidents(alarms: Alarm[], handling: ReadonlyMap<string, Handling>, now: number): Incident[] {
  return alarms.filter(a => splitKinds(a.kind).some(k => kindSeverity(k) === 'critical')).map(alarm => {
    const kinds = splitKinds(alarm.kind);
    const worker = kinds.some(k => (k === 'NO_MOTION' || k === 'TILT') && kindSeverity(k) === 'critical');
    const base = { id: alarm.id, device: alarm.device ?? '', kind: kinds.includes('SOS') ? 'sos' as const : kinds.some(k => kindType(k) === 'fall') ? 'fall' as const : worker ? 'worker' as const : 'vital' as const, startedAt: alarm.ts, alarm };
    if (handling.get(alarm.id) === 'false_alarm') return { ...base, state: 'false_alarm' as const, closedReason: 'handled' as const };
    if (endOf(alarm, alarms, now)) return { ...base, state: 'closed' as const, closedReason: 'end_signal' as const };
    if (alarm.historical || !Number.isFinite(Date.parse(alarm.ts)) || (worker && Date.parse(alarm.ts) > now) || now - Date.parse(alarm.ts) > INCIDENT_OPEN_MS) {
      return { ...base, state: 'closed' as const, closedReason: 'expired' as const };
    }
    return { ...base, state: handling.get(alarm.id) === 'handling' ? 'acknowledged' as const : 'open' as const };
  }).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

type OverlaySource = () => ReadonlyMap<string, ServerIncident> | null;
let overlaySource: OverlaySource | null = null;
/** Navi Safety registers where the server's incident records live. Null means "use the phone's own rules". */
export function registerServerOverlay(source: OverlaySource | null) { overlaySource = source; }

/** Phone-derived incidents, replaced by the server's record wherever it has one (Navi Safety only). */
export function incidents(alarms: Alarm[], handling: ReadonlyMap<string, Handling>, now = Date.now()): Incident[] {
  const derived = derivedIncidents(alarms, handling, now);
  const server = overlaySource?.();
  return server ? overlayServerIncidents(derived, server) : derived;
}

/** Open takes priority over acknowledged, regardless of their relative ages. */
export function openIncident(items: Incident[], device: string): Incident | undefined {
  const mine = items.filter(i => i.device === device);
  return mine.find(i => i.state === 'open') ?? mine.find(i => i.state === 'acknowledged');
}

/**
 * Navi Safety: the server decides what is open. An incident stays open until a person resolves it (no 2-hour expiry),
 * and who accepted it is shared by every supervisor. Anything the server has not classified keeps its phone-derived
 * state, so a missing record never turns into "all clear".
 */
export function overlayServerIncidents(items: Incident[], server: ReadonlyMap<string, ServerIncident>): Incident[] {
  return items.map(item => {
    const row = server.get(item.id);
    if (!row || row.device !== item.device) return item;
    if (row.lifecycle === 'resolved') {
      return row.outcome === 'false_alarm'
        ? { ...item, state: 'false_alarm' as const, closedReason: 'handled' as const, server: row }
        : { ...item, state: 'closed' as const, closedReason: 'handled' as const, server: row };
    }
    const { closedReason: _dropped, ...rest } = item;
    return { ...rest, state: row.lifecycle === 'new' ? 'open' as const : 'acknowledged' as const, server: row };
  });
}
