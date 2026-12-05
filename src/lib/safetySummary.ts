// Navi Safety summary for HSE managers: what happened in the last 7 days (all the server keeps), how fast it was picked up,
// how it ended. Pure functions over the server's incident records so the screen and the shared text agree.
import type { ServerIncident } from '@/api/schemas';

import { kindSeverity, kindType, splitKinds } from './alarms';

/** The server keeps open incidents and those resolved in the last 7 days.
 * Hidden from navigation for now; the /summary route and its code stay ready. */
export const SHOW_SAFETY_SUMMARY = false;
export const SUMMARY_DAYS = 7;
/** An emergency should have an owner within this long. */
export const SLOW_ACCEPT_MS = 5 * 60_000;

export type IncidentClass = 'sos' | 'fall' | 'worker' | 'other';
export type SlowCase = { id: string; device: string; name: string | null; ts: string; acceptMs: number | null };
export type TeamStat = { team: string | null; total: number; open: number; medianAcceptMs: number | null };
export type Summary = {
  total: number;
  open: number;
  unaccepted: number;
  resolved: number;
  falseAlarms: number;
  /** Share of resolved incidents that were false alarms; null when nothing is resolved yet. */
  falseAlarmRate: number | null;
  medianAcceptMs: number | null;
  medianResolveMs: number | null;
  byClass: { cls: IncidentClass; n: number }[];
  outcomes: { outcome: string; n: number }[];
  teams: TeamStat[];
  slow: SlowCase[];
  /** Workers with more than one incident in the window. */
  repeat: { device: string; name: string | null; n: number }[];
};

/** Real cases only: an incident has at least one critical kind. Battery and zone events are not incidents. */
export const isRealIncident = (i: Pick<ServerIncident, 'kind'>) => splitKinds(i.kind).some(k => kindSeverity(k) === 'critical');

export function classify(kind: string): IncidentClass {
  const kinds = splitKinds(kind);
  if (kinds.includes('SOS')) return 'sos';
  if (kinds.some(k => kindType(k) === 'fall')) return 'fall';
  if (kinds.some(k => k === 'NO_MOTION' || k === 'TILT' || k === 'WELFARE')) return 'worker';
  return 'other';
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2);
}

const gap = (from: string, to: string | null) => {
  if (!to) return null;
  const ms = Date.parse(to) - Date.parse(from);
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
};

export function summarize(rows: ServerIncident[], now: number, teamOf: (device: string) => string | null = () => null): Summary {
  const since = now - SUMMARY_DAYS * 86400_000;
  const list = rows.filter(r => isRealIncident(r) && Date.parse(r.ts) >= since);
  const resolved = list.filter(r => r.lifecycle === 'resolved');
  const accept = (r: ServerIncident) => gap(r.ts, r.ack_at);

  const classes = new Map<IncidentClass, number>();
  const outcomes = new Map<string, number>();
  for (const r of list) classes.set(classify(r.kind), (classes.get(classify(r.kind)) ?? 0) + 1);
  for (const r of resolved) outcomes.set(r.outcome ?? 'other', (outcomes.get(r.outcome ?? 'other') ?? 0) + 1);

  const teams = new Map<string | null, ServerIncident[]>();
  for (const r of list) {
    const team = teamOf(r.device) ?? r.team ?? null;
    teams.set(team, [...(teams.get(team) ?? []), r]);
  }

  const slow = list
    .filter(r => { const a = accept(r); return a === null ? now - Date.parse(r.ts) > SLOW_ACCEPT_MS && r.lifecycle === 'new' : a > SLOW_ACCEPT_MS; })
    .map(r => ({ id: r.id, device: r.device, name: r.name, ts: r.ts, acceptMs: accept(r) }))
    .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));

  const perDevice = new Map<string, { name: string | null; n: number }>();
  for (const r of list) perDevice.set(r.device, { name: r.name ?? perDevice.get(r.device)?.name ?? null, n: (perDevice.get(r.device)?.n ?? 0) + 1 });

  const falseAlarms = resolved.filter(r => r.outcome === 'false_alarm').length;
  return {
    total: list.length,
    open: list.filter(r => r.lifecycle !== 'resolved').length,
    unaccepted: list.filter(r => r.lifecycle === 'new').length,
    resolved: resolved.length,
    falseAlarms,
    falseAlarmRate: resolved.length ? falseAlarms / resolved.length : null,
    medianAcceptMs: median(list.map(accept).filter((x): x is number => x !== null)),
    medianResolveMs: median(resolved.map(r => gap(r.ts, r.resolved_at)).filter((x): x is number => x !== null)),
    byClass: [...classes.entries()].map(([cls, n]) => ({ cls, n })).sort((a, b) => b.n - a.n),
    outcomes: [...outcomes.entries()].map(([outcome, n]) => ({ outcome, n })).sort((a, b) => b.n - a.n),
    teams: [...teams.entries()].map(([team, rs]) => ({
      team, total: rs.length, open: rs.filter(r => r.lifecycle !== 'resolved').length,
      medianAcceptMs: median(rs.map(accept).filter((x): x is number => x !== null)),
    })).sort((a, b) => b.total - a.total),
    slow,
    repeat: [...perDevice.entries()].filter(([, v]) => v.n > 1).map(([device, v]) => ({ device, name: v.name, n: v.n })).sort((a, b) => b.n - a.n).slice(0, 3),
  };
}
