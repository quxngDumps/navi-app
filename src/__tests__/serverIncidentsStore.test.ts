import { renderHook } from '@testing-library/react-native';

import { serverIncidentSchema, type ServerIncident } from '@/api/schemas';
import { clearServerIncidents, setServerIncidents, useServerIncidents } from '@/state/serverIncidents';

const row = (id: string, lifecycle: string, extra: Record<string, unknown> = {}): ServerIncident =>
  serverIncidentSchema.parse({ id, device: 'A', kind: 'SOS', ts: new Date().toISOString(), lifecycle, ...extra });

const rows = async () => (await renderHook(() => useServerIncidents())).result.current.rows;

beforeEach(() => clearServerIncidents());
afterAll(() => clearServerIncidents());

describe('server incident store', () => {
  it('publishes open incidents even when the recent list is unavailable', async () => {
    setServerIncidents([row('1', 'new')], undefined);
    expect((await rows()).get('1')?.lifecycle).toBe('new');
  });

  it('lets a resolved record beat a stale open one, whichever list arrives first', async () => {
    setServerIncidents([row('1', 'new')], [row('1', 'resolved', { outcome: 'handled' })]);
    expect((await rows()).get('1')?.lifecycle).toBe('resolved');
  });

  it('keeps an incident resolved when it left `open` before `recent` knew about it', async () => {
    setServerIncidents([row('1', 'new')], []);
    setServerIncidents([], []);
    expect((await rows()).get('1')?.lifecycle).toBe('resolved');
  });

  it('does not invent resolutions when recent never loaded', async () => {
    setServerIncidents([row('1', 'new')], undefined);
    setServerIncidents([], undefined);
    expect((await rows()).has('1')).toBe(false);
  });

  it('forgets the previous area on clear and baselines the next one afresh', async () => {
    setServerIncidents([row('1', 'new', { ts: '2020-01-01T00:00:00Z' })], []);
    clearServerIncidents();
    expect((await rows()).size).toBe(0);
    setServerIncidents([row('2', 'new', { ts: '2020-01-01T00:00:00Z' })], []);
    const snap = (await renderHook(() => useServerIncidents())).result.current;
    expect(snap.baselineIds.has('2')).toBe(true);
    expect(snap.baselineIds.has('1')).toBe(false);
  });
});
