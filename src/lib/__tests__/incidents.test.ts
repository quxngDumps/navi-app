import { alarmsSchema } from '@/api/schemas';

import { alertItems, groupAlertItems, needsReview, summarizeAlertItems } from '../alertList';
import { endOf, handlingEntries, incidents, INCIDENT_OPEN_MS, openIncident, type Handling } from '../incidents';

const NOW = Date.parse('2026-10-24T10:00:00Z');
const alarm = (id: string, kind = 'SOS', minutes = 5, extra = {}) => alarmsSchema.parse([{
  id, device: 'A', kind, ts: new Date(NOW - minutes * 60_000).toISOString(), ...extra,
}])[0]!;
const handling = (...entries: [string, Handling][]) => new Map(entries);

it('opens SOS, fall and vital reports, expires strictly after two hours, and keeps the original row', () => {
  const sos = alarm('1', 'SOS', 120);
  expect(incidents([sos], handling(), NOW)[0]).toMatchObject({ state: 'open', alarm: sos, kind: 'sos' });
  expect(incidents([sos], handling(), NOW + 1)[0]).toMatchObject({ state: 'closed', closedReason: 'expired' });
  expect(incidents([alarm('2', 'FALL'), alarm('3', 'SPO2_DANGER')], handling(), NOW).map(i => i.kind)).toEqual(['fall', 'vital']);
  expect(INCIDENT_OPEN_MS).toBe(7_200_000);
});

it('acknowledges locally until expiry, and records false alarms without opening historical rows', () => {
  const sos = alarm('1');
  expect(incidents([sos], handling(['1', 'handling']), NOW)[0]?.state).toBe('acknowledged');
  expect(incidents([sos], handling(['1', 'handling']), NOW + INCIDENT_OPEN_MS)[0]?.state).toBe('closed');
  expect(incidents([sos], handling(['1', 'false_alarm']), NOW)[0]?.state).toBe('false_alarm');
  expect(incidents([alarm('2', 'SOS', 1, { historical: true })], handling(), NOW)[0]?.state).toBe('closed');
  expect(incidents([alarm('3', 'REMOVED')], handling(), NOW)).toEqual([]);
});

it('uses matching end signals, never an older signal or another wearer’s signal', () => {
  const sos = alarm('1');
  expect(incidents([sos, alarm('end', 'SOS_END', 1)], handling(['1', 'handling']), NOW)[0]).toMatchObject({ state: 'closed', closedReason: 'end_signal' });
  for (const end of [alarm('end', 'FALL_CANCEL', 1), alarm('end', 'SOS_END', 10), alarm('end', 'SOS_END', 1, { device: 'B' })]) {
    expect(incidents([sos, end], handling(), NOW)[0]?.state).toBe('open');
  }
  const mixed = alarm('mixed', 'SOS,FALL');
  expect(endOf(mixed, [alarm('end', 'SOS_END', 1)])).toBeUndefined();
  expect(endOf(mixed, [alarm('end', 'SOS_END', 2), alarm('fall-end', 'FALL_CANCEL', 1)])?.id).toBe('fall-end');
});

it('prioritizes an open report over a newer acknowledgement and scopes the selector to its wearer', () => {
  const rows = incidents([alarm('1', 'SOS', 10), alarm('2', 'FALL', 1), alarm('3', 'SOS', 0, { device: 'B' })], handling(['2', 'handling']), NOW);
  expect(openIncident(rows, 'A')?.id).toBe('1');
  expect(openIncident(rows, 'C')).toBeUndefined();
  expect(openIncident(incidents([alarm('2')], handling(['2', 'handling']), NOW), 'A')?.state).toBe('acknowledged');
});

it('migrates the old handled list and preserves valid new handling states', () => {
  expect(handlingEntries(['old', 42])).toEqual([['old', 'handling']]);
  expect(handlingEntries({ old: 'handling', false: 'false_alarm', invalid: 'closed' })).toEqual([['old', 'handling'], ['false', 'false_alarm']]);
  expect(handlingEntries(null)).toEqual([]);
});

it('groups routine events per day below incidents, preserving their rows and explicit end signals', () => {
  const rows = alertItems([alarm('on', 'POWER_ON'), alarm('off', 'POWER_OFF', 6), alarm('motion', 'MOTION_END'), alarm('old-on', 'POWER_ON', 1500), alarm('sos'), alarm('end', 'SOS_END', 1), alarm('other-person', 'POWER_ON', 1, { device: 'B' })], [], 'A', handling(), NOW);
  const groups = groupAlertItems(rows);
  expect(groups.slice(0, 2).map(i => i.key)).toEqual(['aend', 'asos']);
  expect(groups.filter(i => i.children).map(i => i.children?.length).sort()).toEqual([1, 3]);
  expect(groups.flatMap(i => i.children ?? [i]).map(i => i.key).sort()).toEqual(rows.map(i => i.key).sort());
  expect(rows.find(i => i.key === 'asos')?.incident?.state).toBe('closed');
});

it('summarizes matching end reports without losing unmatched, mixed, or other-wearer evidence', () => {
  const rows = alertItems([
    alarm('sos', 'SOS', 10), alarm('end', 'SOS_END', 1),
    alarm('unmatched', 'FALL_END', 1), alarm('mixed', 'SOS_END,LOW_BATTERY', 0),
    alarm('other', 'SOS_END', 0, { device: 'B' }),
  ], [], 'A', handling(), NOW);
  const summaries = summarizeAlertItems(rows);
  expect(summaries.find(item => item.key === 'asos')?.endReports?.map(item => item.key)).toEqual(['aend']);
  expect(summaries.some(item => item.key === 'aend')).toBe(false);
  expect(summaries.map(item => item.key)).toEqual(expect.arrayContaining(['aunmatched', 'amixed']));
  expect(summaries.flatMap(item => [item.key, ...(item.endReports ?? []).map(report => report.key)]).sort()).toEqual(rows.map(item => item.key).sort());
});

it('keeps partial mixed-incident end signals visible and includes local handling in Needs review', () => {
  const partial = alertItems([alarm('mixed', 'SOS,FALL'), alarm('end', 'SOS_END', 1)], [], 'A', handling(['mixed', 'handling']), NOW);
  expect(summarizeAlertItems(partial)).toEqual(partial);
  expect(partial.filter(needsReview).map(item => item.key)).toEqual(['amixed']);
  const closed = alertItems([alarm('sos'), alarm('end', 'SOS_END', 1)], [], 'A', handling(), NOW);
  expect(closed.filter(needsReview)).toEqual([]);
});
