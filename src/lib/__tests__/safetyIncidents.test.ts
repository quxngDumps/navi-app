import { alarmsSchema } from '@/api/schemas';
import { setTestProductVariant } from '@/config/variant';

import { kindSeverity, isEndKind } from '../alarms';
import { incidents } from '../incidents';

const NOW = Date.parse('2026-11-02T10:00:00Z');
const alarm = (id: string, kind: string, minutes: number, extra = {}) => alarmsSchema.parse([{
  id, device: 'A', kind, ts: new Date(NOW - minutes * 60_000).toISOString(), ...extra,
}])[0]!;
afterEach(() => setTestProductVariant(null));

it('promotes only immobility and tilt to worker incidents in Safety, preserving Care warnings', () => {
  const rows = [alarm('motion', 'NO_MOTION', 10), alarm('tilt', 'TILT', 5), alarm('welfare', 'WELFARE', 1)];
  setTestProductVariant('smart');
  expect(rows.map(a => kindSeverity(a.kind))).toEqual(['warning', 'warning', 'warning']);
  expect(incidents(rows, new Map(), NOW)).toEqual([]);
  expect(isEndKind('NO_MOTION_END')).toBe(false);
  setTestProductVariant('safety');
  expect(incidents(rows, new Map(), NOW).map(i => [i.id, i.kind, i.state])).toEqual([['tilt', 'worker', 'open'], ['motion', 'worker', 'open']]);
  expect(kindSeverity('WELFARE')).toBe('warning');
  expect(isEndKind('NO_MOTION_END')).toBe(true);
});

it('closes immobility only with valid later same-worker recovery, leaving tilt and mixed reports unresolved', () => {
  setTestProductVariant('safety');
  const start = alarm('start', 'NO_MOTION', 10);
  for (const end of [alarm('older', 'NO_MOTION_END', 15), alarm('other', 'NO_MOTION_END', 1, { device: 'B' }),
    alarm('historical', 'NO_MOTION_END', 1, { historical: true }), alarm('future', 'NO_MOTION_END', -1)]) {
    expect(incidents([start, end], new Map(), NOW)[0]?.state).toBe('open');
  }
  const recovery = alarm('end', 'NO_MOTION_END', 1);
  expect(incidents([start, recovery], new Map(), NOW)[0]).toMatchObject({ kind: 'worker', state: 'closed', closedReason: 'end_signal' });
  expect(incidents([alarm('tilt', 'TILT', 10), recovery], new Map(), NOW)[0]?.state).toBe('open');
  expect(incidents([alarm('mixed', 'NO_MOTION,TILT', 10), recovery], new Map(), NOW)[0]?.state).toBe('open');
});

it('keeps historical, expired and future worker reports out of active triage and preserves handling', () => {
  setTestProductVariant('safety');
  for (const row of [alarm('old', 'NO_MOTION', 121), alarm('future', 'TILT', -1), alarm('historic', 'TILT', 1, { historical: true })]) {
    expect(incidents([row], new Map(), NOW)[0]?.state).toBe('closed');
  }
  const start = alarm('start', 'NO_MOTION', 1);
  expect(incidents([start], new Map([['start', 'handling']]), NOW)[0]?.state).toBe('acknowledged');
  expect(incidents([start], new Map([['start', 'false_alarm']]), NOW)[0]?.state).toBe('false_alarm');
});
