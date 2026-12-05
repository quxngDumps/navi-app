import { act, renderHook } from '@testing-library/react-native';

import { alarmsSchema, serverIncidentSchema, type Alarm } from '@/api/schemas';
import { setTestProductVariant } from '@/config/variant';
import { INCIDENT_OPEN_MS } from '@/lib/incidents';
import { clearProfiles, markFalseAlarm, markHandled } from '@/state/profiles';
import { clearServerIncidents, setServerIncidents } from '@/state/serverIncidents';

import { useIncidents } from '../useIncidents';
import { useOpenIncidentCount } from '../useOpenIncidentCount';

const mockAlarms = alarmsSchema.parse([{ id: 'fresh', device: 'A', kind: 'SOS', ts: '2026-10-24T10:00:00Z' }]);
jest.mock('../queries', () => ({
  useDevices: () => ({ data: [{ id: 'A' }] }),
  useAlarms: () => ({ data: mockAlarms }),
}));
// The fleet hook needs a signed-in session and is irrelevant to the NaviCare badge under test.
jest.mock('../useSafetyFleet', () => ({ useSafetyFleet: () => ({ reports: [] }) }));
jest.mock('@/state/selection', () => ({ useSelectedWatch: () => ({ id: 'A' }) }));

beforeEach(() => { jest.useFakeTimers({ now: Date.parse('2026-10-24T10:00:00Z') }); clearProfiles(); });
afterEach(() => jest.useRealTimers());

it('updates both cached report state and the badge at expiry without another server response', async () => {
  const view = await renderHook(() => ({ incidents: useIncidents(mockAlarms), badge: useOpenIncidentCount() }));
  expect(view.result.current.badge).toBe(1);
  await act(async () => { await jest.advanceTimersByTimeAsync(INCIDENT_OPEN_MS + 1); });
  expect(view.result.current.incidents[0]?.state).toBe('closed');
  expect(view.result.current.badge).toBe(0);
});

it('clears the red badge on local acknowledgement while retaining the incident, then marks it false', async () => {
  const view = await renderHook(() => ({ incidents: useIncidents(mockAlarms), badge: useOpenIncidentCount() }));
  await act(() => markHandled('fresh'));
  expect(view.result.current.incidents[0]?.state).toBe('acknowledged');
  expect(view.result.current.badge).toBe(0);
  await act(() => markFalseAlarm('fresh'));
  expect(view.result.current.incidents[0]?.state).toBe('false_alarm');
  expect(view.result.current.badge).toBe(0);
});

describe('`now` follows live data', () => {
  // Man-down alarms are critical in Navi Safety only.
  beforeEach(() => setTestProductVariant('safety'));
  afterEach(() => setTestProductVariant(null));
  const T0 = Date.parse('2026-10-24T10:00:00Z');
  const live = (id: string, kind: string, offsetMs: number) => alarmsSchema.parse([{ id, device: 'A', kind, ts: new Date(T0 + offsetMs).toISOString() }]);

  it('judges an emergency that arrives after mount against the present, not the mount time', async () => {
    const view = await renderHook(({ alarms }: { alarms: Alarm[] }) => useIncidents(alarms), { initialProps: { alarms: [] as Alarm[] } });
    await act(async () => { jest.setSystemTime(T0 + 5 * 60_000); });
    // A worker alarm stamped one minute ago: the frozen mount-time `now` would call it "in the future" and expire it.
    await view.rerender({ alarms: live('late', 'NO_MOTION', 4 * 60_000) });
    expect(view.result.current[0]?.state).toBe('open');
  });

  it('opens a live worker alarm stamped slightly ahead of this phone once its own time arrives', async () => {
    const alarms = live('skewed', 'NO_MOTION', 30_000);
    const view = await renderHook(() => useIncidents(alarms));
    expect(view.result.current[0]?.closedReason).toBe('expired');
    await act(async () => { await jest.advanceTimersByTimeAsync(31_000); });
    expect(view.result.current[0]?.state).toBe('open');
  });
});

describe('Navi Safety badge', () => {
  it('counts unaccepted emergencies from the shared server list, not from a per-worker poll', async () => {
    setTestProductVariant('safety');
    try {
      const row = (id: string, lifecycle: string, protocol = 'eview') => serverIncidentSchema.parse({ id, device: 'A', kind: 'SOS', ts: new Date().toISOString(), lifecycle, protocol });
      setServerIncidents([row('1', 'new'), row('2', 'acknowledged'), row('3', 'new', 'radar')], []);
      const view = await renderHook(() => useOpenIncidentCount());
      expect(view.result.current).toBe(1);
    } finally {
      clearServerIncidents();
      setTestProductVariant(null);
    }
  });
});
