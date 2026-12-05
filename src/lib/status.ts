// The Home status banner ("Mẹ đang an toàn" / SOS / not connected…) and the status chips, derived only from what
// the server reports. The most urgent condition wins.
import type { Alarm, Device, DeviceDetail, Zone } from '@/api/schemas';

import { splitKinds } from './alarms';
import { incidents, openIncident, type Handling, type Incident } from './incidents';
import { distance } from './geo';

export { endOf, INCIDENT_OPEN_MS } from './incidents';

export type StatusKey = 'alert' | 'acknowledged' | 'offline' | 'removed' | 'lowbat' | 'outside' | 'safe';
export type StatusTone = 'danger' | 'neutral' | 'warn' | 'safe';

export type WatchStatus = { key: StatusKey; tone: StatusTone; alarm?: Alarm };

/** Removal reports remain a recent warning. Critical incidents have a separate two-hour window. */
export const ALERT_WINDOW_MS = 60 * 60_000;

/** Identity fills are separate: the outer ring always means connection or an open incident. */
export function ringColor(device: Pick<Device, 'id' | 'online'>, reports: Incident[] = []): 'sos' | 'safe' | 'text2' {
  if (reports.some(i => i.device === device.id && i.state === 'open')) return 'sos';
  return device.online ? 'safe' : 'text2';
}

export type ZoneState =
  | { state: 'inside'; zone: Zone }
  | { state: 'outside' }
  | { state: 'uncertain' } // the accuracy circle crosses a zone edge
  | { state: 'none' }; // no zones apply to this watch (or no position)

/** Same rule as the server: a position whose accuracy circle overlaps the edge counts as neither. */
export function zoneState(d: Pick<Device, 'id' | 'position'>, zones: Zone[]): ZoneState {
  const p = d.position;
  // A switched-off zone, or one with no area, never contains anyone and must not make a position "uncertain".
  const mine = zones.filter(z => z.active !== false && (z.device === '' || z.device === d.id) && z.lat !== null && z.lon !== null && z.radius !== null && z.radius > 0);
  if (!p || p.lat === null || p.lon === null || !mine.length) return { state: 'none' };
  const acc = p.source === 'lbs' ? p.accuracy ?? 0 : 10;
  let uncertain = false;
  for (const z of mine) {
    const dist = distance({ lat: p.lat, lon: p.lon }, { lat: z.lat!, lon: z.lon! });
    if (dist + acc <= z.radius!) return { state: 'inside', zone: z };
    if (dist - acc <= z.radius!) uncertain = true;
  }
  return uncertain ? { state: 'uncertain' } : { state: 'outside' };
}

export function watchStatus(d: Device, alarms: Alarm[], zones: Zone[], handling: ReadonlyMap<string, Handling>, now = Date.now()): WatchStatus {
  const current = openIncident(incidents(alarms, handling, now), d.id);
  if (current) return { key: current.state === 'open' ? 'alert' : 'acknowledged', tone: current.state === 'open' ? 'danger' : 'neutral', alarm: current.alarm };
  const recent = alarms.filter(a => a.device === d.id && !a.historical && !handling.has(a.id) && now - Date.parse(a.ts) <= ALERT_WINDOW_MS);
  if (!d.online) return { key: 'offline', tone: 'neutral' };
  const removed = recent.find(a => splitKinds(a.kind).includes('REMOVED'));
  if (removed) return { key: 'removed', tone: 'warn', alarm: removed };
  if (d.battery !== null && d.battery < 20) return { key: 'lowbat', tone: 'warn' };
  if (zoneState(d, zones).state === 'outside') return { key: 'outside', tone: 'warn' };
  return { key: 'safe', tone: 'safe' };
}

export type Signal = 'strong' | 'medium' | 'weak' | 'unknown';

/** GSM signal 0–100 from the newest location report. */
export function signalOf(d: Pick<DeviceDetail, 'last_report'> | null | undefined): Signal {
  const g = d?.last_report?.gsm;
  if (g === null || g === undefined) return 'unknown';
  return g >= 60 ? 'strong' : g >= 30 ? 'medium' : 'weak';
}

/** Age in whole years from a birth year. */
export const ageFrom = (birthYear: number | undefined, now = new Date()) =>
  birthYear && birthYear > 1900 && birthYear <= now.getFullYear() ? now.getFullYear() - birthYear : null;
