// The Thông báo list (design screen 8): one item per alarm row or zone event, newest first, with a category for
// the filter chips and an icon/tone for the list.
import type { Alarm, ZoneEvent } from '@/api/schemas';

import { closes, isEndKind, isEndRow, kindSeverity, rowSeverity, splitKinds, type Severity } from './alarms';
import { endOf, incidents, type Incident, type Handling } from './incidents';

export type AlertCategory = 'sos' | 'fall' | 'zone' | 'battery' | 'other';
export type AlertFilter = 'all' | AlertCategory;

export type AlertItem = {
  key: string;
  ts: string;
  category: AlertCategory;
  severity: Severity;
  /** Kinds in display order (most severe first); zone events use ZONE_ENTER / ZONE_EXIT. */
  kinds: string[];
  alarm?: Alarm;
  incident?: Incident;
  children?: AlertItem[];
  endReports?: AlertItem[];
  zone?: ZoneEvent;
  lat: number | null;
  lon: number | null;
};

const rank = { critical: 0, warning: 1, info: 2 } as const;

function categoryOf(kinds: string[]): AlertCategory {
  if (kinds.some(k => k === 'SOS' || k.startsWith('SOS_'))) return 'sos';
  if (kinds.some(k => k.startsWith('FALL'))) return 'fall';
  if (kinds.includes('OUT_OF_FENCE') || kinds.includes('ENTER_FENCE')) return 'zone';
  if (kinds.includes('LOW_BATTERY')) return 'battery';
  return 'other';
}

export function alertItems(alarms: Alarm[], zoneEvents: ZoneEvent[], device: string, handling: ReadonlyMap<string, Handling> = new Map(), now = Date.now()): AlertItem[] {
  const lifecycle = new Map(incidents(alarms, handling, now).map(i => [i.id, i]));
  const items: AlertItem[] = alarms.filter(a => a.device === device).map(a => {
    const kinds = splitKinds(a.kind).sort((x, y) => rank[kindSeverity(x)] - rank[kindSeverity(y)]);
    return { key: `a${a.id}`, ts: a.ts, category: categoryOf(kinds), severity: rowSeverity(kinds), kinds, alarm: a, incident: lifecycle.get(a.id), lat: a.lat, lon: a.lon };
  });
  for (const e of zoneEvents) {
    if (e.device !== device) continue;
    items.push({
      key: `z${e.id}`,
      ts: e.ts,
      category: 'zone',
      severity: e.kind === 'exit' ? 'warning' : 'info',
      kinds: [e.kind === 'enter' ? 'ZONE_ENTER' : 'ZONE_EXIT'],
      zone: e,
      lat: e.lat,
      lon: e.lon,
    });
  }
  return items.sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
}

export const filterAlerts = (items: AlertItem[], f: AlertFilter) => (f === 'all' ? items : items.filter(i => i.category === f));

/** An emergency (SOS, fall, dangerous SpO2); the EView "SOS ended" rows share the category but are not critical. */
export const isCritical = (i: AlertItem) => i.severity === 'critical';

export const needsReview = (i: AlertItem) => i.incident?.state === 'open' || i.incident?.state === 'acknowledged';

/** Attach matching end-only evidence to its incident; unmatched and mixed reports remain visible. */
export function summarizeAlertItems(items: AlertItem[]): AlertItem[] {
  const consumed = new Set<string>();
  const alarms = items.flatMap(i => i.alarm ? [i.alarm] : []);
  const summarized = items.map(item => {
    if (!item.alarm || item.incident?.closedReason !== 'end_signal') return item;
    const end = endOf(item.alarm, alarms);
    if (!end) return item;
    const endReports = items.filter(candidate => candidate.alarm && candidate.alarm.device === item.alarm!.device
      && isEndRow(candidate.kinds) && Date.parse(candidate.ts) >= Date.parse(item.ts) && Date.parse(candidate.ts) <= Date.parse(end.ts)
      && candidate.kinds.some(e => item.kinds.some(k => closes(e, k))));
    endReports.forEach(report => consumed.add(report.key));
    return endReports.length ? { ...item, endReports } : item;
  });
  return summarized.filter(item => !consumed.has(item.key));
}

/** Collapse routine device chatter by local day, without hiding emergency end signals. */
export function groupAlertItems(items: AlertItem[]): AlertItem[] {
  const groups = new Map<string, AlertItem>();
  const main: AlertItem[] = [];
  for (const item of items) {
    const power = item.kinds.every(k => k === 'POWER_ON' || k === 'POWER_OFF');
    const routine = item.alarm && !item.incident && (power || item.severity === 'info' && item.category === 'other' && !item.kinds.some(isEndKind));
    if (!routine) { main.push(item); continue; }
    const date = new Date(item.ts);
    const key = `group:${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    let group = groups.get(key);
    if (!group) {
      group = { ...item, key, alarm: undefined, severity: 'info', kinds: power ? ['POWER_ON', 'POWER_OFF'] : [], children: [] };
      groups.set(key, group);
    }
    if (!power) group.kinds = [];
    group.children!.push(item);
  }
  return [...main, ...groups.values()];
}
