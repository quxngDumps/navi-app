import { alarmsSchema, settingsSchema } from '@/api/schemas';

import { deviceProtectionSummary, latestWelfareReport, manDownProtection, overdueDeviceIds } from '../safetyWelfare';

const NOW = Date.parse('2026-11-02T10:00:00Z');
const alarm = (id: string, kind: string, minutes: number, extra = {}) => alarmsSchema.parse([{
  id, device: 'A', kind, ts: new Date(NOW - minutes * 60_000).toISOString(), ...extra,
}])[0]!;

it('reads the latest exact welfare event in unsorted data, keeping its timestamp', () => {
  const checkout = alarm('out', 'WELFARE_CHECKOUT', 1);
  expect(latestWelfareReport([alarm('in', 'WELFARE_CHECKIN', 10), checkout, alarm('late', 'WELFARE', 5)], 'A', NOW))
    .toEqual({ state: 'checkout', alarm: checkout });
  expect(latestWelfareReport([alarm('late', 'WELFARE', 5), alarm('in', 'WELFARE_CHECKIN', 1)], 'A', NOW)?.state).toBe('checkin');
  expect(latestWelfareReport([alarm('unknown', 'NOT_WELFARE_CHECKIN', 0)], 'A', NOW)).toBeUndefined();
});

it('excludes historical, future, invalid and other-worker evidence without losing older valid reports', () => {
  const old = alarm('old', 'WELFARE_CHECKIN', 2 * 24 * 60);
  const rows = [old, alarm('future', 'WELFARE', -1), alarm('historical', 'WELFARE', 1, { historical: true }),
    alarm('other', 'WELFARE', 0, { device: 'B' }), alarm('invalid', 'WELFARE', 0, { ts: 'bad' })];
  expect(latestWelfareReport(rows, 'A', NOW)).toEqual({ state: 'checkin', alarm: old });
});

it('requires reported settings and accepts either configured Man-Down detector', () => {
  expect(manDownProtection(undefined)).toBe('unknown');
  expect(manDownProtection(settingsSchema.parse({ protocol: 'eview', settings: {} }))).toBe('unknown');
  expect(manDownProtection(settingsSchema.parse({ protocol: 'eview', settings: { no_motion: { on: 0 } } }))).toBe('disabled');
  expect(manDownProtection(settingsSchema.parse({ protocol: 'eview', settings: { no_motion: { on: 0 }, tilt: { on: 1 } } }))).toBe('enabled');
  expect(manDownProtection(settingsSchema.parse({ protocol: 'eview', settings: { no_motion: { on: 1 } }, queue: [{ name: 'set_no_motion', args: { on: 0 } }] }))).toBe('enabled');
});

it('finds overdue check-in workers excluding those already in an active incident', () => {
  const rows = [
    alarm('w1', 'WELFARE', 10, { device: 'dev1' }),
    alarm('w2', 'WELFARE', 5, { device: 'dev2' }),
    alarm('w3', 'WELFARE_CHECKIN', 2, { device: 'dev3' }),
  ];
  const ids = overdueDeviceIds([{ id: 'dev1' }, { id: 'dev2' }, { id: 'dev3' }], rows, new Set(['dev2']), NOW);
  expect([...ids]).toEqual(['dev1']);
});

it('summarizes protection readiness from synced EView settings without guessing unread ones', () => {
  expect(deviceProtectionSummary(undefined)).toBe('unknown');
  expect(deviceProtectionSummary(settingsSchema.parse({ protocol: 'eview', ts: null, settings: {} }))).toBe('unknown');
  expect(deviceProtectionSummary(settingsSchema.parse({
    protocol: 'eview',
    ts: '2026-11-02T09:00:00Z',
    settings: { fall: { on: 1 }, contacts: [{ slot: 1, number: '' }] },
  }))).toBe('missing_sos');
  expect(deviceProtectionSummary(settingsSchema.parse({
    protocol: 'eview',
    ts: '2026-11-02T09:00:00Z',
    settings: { fall: { on: 0 }, no_motion: { on: 0 }, tilt: { on: 0 }, contacts: [{ slot: 1, number: '0901234567' }] },
  }))).toBe('alerts_off');
  expect(deviceProtectionSummary(settingsSchema.parse({
    protocol: 'eview',
    ts: '2026-11-02T09:00:00Z',
    settings: { fall: { on: 1 }, no_motion: { on: 0 }, contacts: [{ slot: 1, number: '0901234567' }] },
  }))).toBe('active');
});
