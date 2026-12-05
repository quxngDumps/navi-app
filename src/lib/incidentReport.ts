// Plain-text records a supervisor or HSE manager can send on: one incident with its timeline, and the weekly summary.
// Text on purpose: it pastes into a chat, an email or a ticket and needs no extra app.
import type { IncidentDetail, IncidentEvent } from '@/api/schemas';

import { kindText, splitKinds } from './alarms';
import { SLOW_ACCEPT_MS, SUMMARY_DAYS, type Summary } from './safetySummary';

type T = (key: string, opts?: Record<string, unknown>) => string;

const pad = (n: number) => String(n).padStart(2, '0');
/** 16/11/2026 14:05, in the phone's time zone. */
export function stamp(ts: string | null | undefined): string {
  const v = ts ? Date.parse(ts) : NaN;
  if (!Number.isFinite(v)) return '-';
  const d = new Date(v);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 4 min, 1 h 05 min. */
export function duration(t: T, ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '-';
  const min = Math.round(Math.max(0, ms) / 60_000);
  if (min < 1) return t('summary_lt_min');
  if (min < 60) return t('minutes_n', { n: min });
  return t('summary_h_min', { h: Math.floor(min / 60), m: pad(min % 60) });
}

export function eventLabel(t: T, e: IncidentEvent): string {
  const data = (e.data ?? {}) as Record<string, string | null | undefined>;
  switch (e.type) {
    case 'created': return t('inc_ev_created');
    case 'ack': return t('inc_ev_ack');
    case 'contact': return t('inc_ev_contact', { outcome: data.outcome ? t(`inc_contact_${data.outcome}`) : '-' });
    case 'response': return t('inc_ev_response');
    case 'transfer': return t('inc_ev_transfer', { to: data.to ?? '-' });
    case 'note': return t('inc_ev_note');
    case 'resolve': return t('inc_ev_resolve', { outcome: data.outcome ? t(`inc_out_${data.outcome}`) : '-' });
    default: return e.type;
  }
}

export function incidentRecord(t: T, d: IncidentDetail, o: { name: string; place?: string | null; team?: string | null }): string {
  const lines: string[] = [t('rec_title'), ''];
  lines.push(`${t('rec_worker')}: ${o.name}${o.team ? `, ${o.team}` : ''}`);
  lines.push(`${t('rec_type')}: ${splitKinds(d.kind).map(k => kindText(t as never, k)).join(', ')}`);
  lines.push(`${t('rec_time')}: ${stamp(d.ts)}`);
  const where = o.place ?? (d.lat !== null && d.lon !== null ? `${d.lat.toFixed(5)}, ${d.lon.toFixed(5)}` : null);
  if (where) lines.push(`${t('rec_place')}: ${where}`);
  const accept = d.ack_at ? Date.parse(d.ack_at) - Date.parse(d.ts) : null;
  lines.push(`${t('rec_status')}: ${t(`rec_state_${d.lifecycle}`)}`);
  if (d.ack_at) lines.push(`${t('rec_accepted')}: ${stamp(d.ack_at)}${d.ack_by ? `, ${d.ack_by}` : ''} (${duration(t, accept)})`);
  if (d.resolved_at) {
    lines.push(`${t('rec_closed')}: ${stamp(d.resolved_at)}${d.resolved_by ? `, ${d.resolved_by}` : ''} (${duration(t, Date.parse(d.resolved_at) - Date.parse(d.ts))})`);
    if (d.outcome) lines.push(`${t('inc_outcome')}: ${t(`inc_out_${d.outcome}`)}`);
  }
  if (d.note) lines.push(`${t('rec_note')}: ${d.note}`);
  lines.push('', `${t('inc_timeline')}:`);
  const events = [...d.events].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts) || Number(a.id) - Number(b.id));
  for (const e of events) {
    const note = e.data && typeof e.data.note === 'string' ? ` - ${e.data.note}` : '';
    lines.push(`${stamp(e.ts)}  ${eventLabel(t, e)}${e.actor && e.actor !== 'system' ? ` (${e.actor})` : ''}${note}`);
  }
  return lines.join('\n');
}

export function summaryText(t: T, s: Summary, now = Date.now(), scope?: string): string {
  const lines = [t('summary_title') + ' - ' + t('summary_range', { n: SUMMARY_DAYS }), ...(scope ? [scope] : []), stamp(new Date(now).toISOString()), ''];
  lines.push(`${t('summary_incidents')}: ${s.total} (${t('summary_open')}: ${s.open})`);
  lines.push(`${t('summary_accept')}: ${duration(t, s.medianAcceptMs)}`);
  lines.push(`${t('summary_resolve')}: ${duration(t, s.medianResolveMs)}`);
  lines.push(`${t('summary_false')}: ${s.falseAlarmRate === null ? s.falseAlarms : t('summary_false_of', { n: s.falseAlarms, total: s.resolved, pct: `${Math.round(s.falseAlarmRate * 100)}%` })}`);
  if (s.byClass.length) lines.push('', t('summary_by_type') + ':', ...s.byClass.map(x => `  ${t(`summary_t_${x.cls}`)}: ${x.n}`));
  if (s.outcomes.length) lines.push('', t('summary_outcomes') + ':', ...s.outcomes.map(x => `  ${t(`inc_out_${x.outcome}`)}: ${x.n}`));
  if (s.teams.length > 1 || s.teams[0]?.team) lines.push('', t('summary_by_team') + ':', ...s.teams.map(x => `  ${x.team ?? t('summary_no_team')}: ${x.total} (${t('summary_accept_short')}: ${duration(t, x.medianAcceptMs)})`));
  if (s.slow.length) lines.push('', t('summary_slow', { n: SLOW_ACCEPT_MS / 60_000 }) + ':', ...s.slow.map(x => `  ${x.name ?? x.device}, ${stamp(x.ts)}, ${x.acceptMs === null ? t('summary_nobody') : duration(t, x.acceptMs)}`));
  if (s.repeat.length) lines.push('', t('summary_repeat') + ':', ...s.repeat.map(x => `  ${x.name ?? x.device}: ${x.n}`));
  return lines.join('\n');
}
