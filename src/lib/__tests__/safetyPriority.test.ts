import { devicesSchema } from '@/api/schemas';
import { setTestProductVariant } from '@/config/variant';
import { initI18n, tr } from '@/i18n';

import { elapsed } from '../format';
import type { Incident } from '../incidents';
import { compareIncidentPriority, incidentTier, isUrgent } from '../safetyPriority';

const incident = (id: string, state: string, severity: string, ts: string, kind = 'SOS') => ({ id, state, alarm: { kind, ts }, server: { severity } } as Incident);

beforeAll(() => initI18n('vi'));

it('orders by tier, then unaccepted before accepted, then longest waiting', () => {
  const cases = [
    incident('maintenance', 'open', 'warning', '2026-11-17T07:00:00Z', 'LOW_BATTERY,POWER_OFF'),
    incident('assigned', 'acknowledged', 'critical', '2026-11-17T08:00:00Z'),
    incident('warning', 'open', 'warning', '2026-11-17T08:00:00Z', 'NO_MOTION'),
    incident('new-critical', 'open', 'critical', '2026-11-17T10:00:00Z'),
    incident('old-critical', 'open', 'critical', '2026-11-17T09:00:00Z'),
  ];
  expect(cases.sort(compareIncidentPriority).map(c => c.id)).toEqual(['old-critical', 'new-critical', 'assigned', 'warning', 'maintenance']);
});

it('sorts tiers as the website does and keeps solid red for an unaccepted emergency only', () => {
  expect(incidentTier('critical', 'SOS')).toBe(1);
  expect(incidentTier('warning', 'WELFARE')).toBe(2);
  expect(incidentTier('warning', 'LOW_BATTERY,SIM_CHANGE')).toBe(3);
  // One kind outside the maintenance list lifts the whole row to follow-up.
  expect(incidentTier('warning', 'LOW_BATTERY,WELFARE')).toBe(2);
  expect(isUrgent(incident('a', 'open', 'critical', '2026-11-17T08:00:00Z'))).toBe(true);
  expect(isUrgent(incident('b', 'acknowledged', 'critical', '2026-11-17T08:00:00Z'))).toBe(false);
  expect(isUrgent(incident('c', 'open', 'warning', '2026-11-17T08:00:00Z', 'WELFARE'))).toBe(false);
});

it('treats No motion as an emergency in Navi Safety, matching the full-screen alert', () => {
  setTestProductVariant('safety');
  expect(isUrgent(incident('n', 'open', 'warning', '2026-11-17T08:00:00Z', 'NO_MOTION'))).toBe(true);
  setTestProductVariant(null);
});

it('writes the waiting time as minutes and seconds, then hours, then days', () => {
  expect(elapsed(tr as never, 192_000)).toBe('3:12');
  expect(elapsed(tr as never, (2 * 3600 + 5 * 60) * 1000)).toBe('2 giờ 05 phút');
  expect(elapsed(tr as never, 3 * 86400_000 + 5000)).toBe('3 ngày');
  expect(elapsed(tr as never, -4000)).toBe('0:00');
});

it('reads a silent (overdue) or offline device as not connected in Navi Safety, whatever the online flag says', () => {
  expect(devicesSchema.parse([{ id: '1', online: true, status: 'overdue' }])[0]!.online).toBe(true);
  setTestProductVariant('safety');
  const rows = devicesSchema.parse([
    { id: '1', online: true, status: 'overdue' },
    { id: '2', online: true, status: 'offline' },
    { id: '3', online: true, status: 'alert' },
    { id: '4', online: true, status: 'something-new' },
    { id: '5', online: false },
    { id: '6', online: true },
  ]);
  expect(rows.map(d => d.online)).toEqual([false, false, true, true, false, true]);
  setTestProductVariant(null);
});
