import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { alarmsSchema, devicesSchema } from '@/api/schemas';
import { clearProfiles } from '@/state/profiles';

import { qk } from '../queries';
import { useFleetIncidents } from '../useWearerRing';

const mockAlarms = jest.fn(async (device: string) => alarmsSchema.parse([{ id: `report-${device}`, device, kind: 'SOS', ts: new Date().toISOString() }]));
jest.mock('@/session/session', () => ({ useApi: () => ({ alarms: mockAlarms }) }));

it('shares alarm cache entries and stops fleet observation while Location is hidden', async () => {
  clearProfiles();
  const devices = devicesSchema.parse([{ id: 'A' }, { id: 'B' }]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const view = await renderHook(({ active }: { active: boolean }) => useFleetIncidents(devices, active), { initialProps: { active: true }, wrapper });
  try {
    await waitFor(() => expect(view.result.current).toHaveLength(2));
    expect(mockAlarms).toHaveBeenCalledTimes(2);
    const query = client.getQueryCache().find({ queryKey: qk.alarms('A') })!;
    expect(query.getObserversCount()).toBe(1);
    await view.rerender({ active: false });
    expect(query.getObserversCount()).toBe(0);
    await view.rerender({ active: true });
    expect(query.getObserversCount()).toBe(1);
    expect(mockAlarms).toHaveBeenCalledTimes(2);
  } finally { await view.unmount(); client.clear(); }
});
