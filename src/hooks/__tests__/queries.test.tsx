import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { qk, useDevice } from '../queries';

jest.mock('@/session/session', () => ({
  useApi: () => ({ device: async () => ({ id: 'synthetic-watch', name: 'Before' }) }),
}));

it('detaches hidden screen observers and reads the latest cache when the tab returns', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const view = await renderHook(({ focused }: { focused: boolean }) => useDevice('synthetic-watch', focused), { initialProps: { focused: true }, wrapper });
  try {
    await waitFor(() => expect(view.result.current.data?.name).toBe('Before'));
    const query = client.getQueryCache().find({ queryKey: qk.device('synthetic-watch') })!;
    expect(query.getObserversCount()).toBe(1);
    await view.rerender({ focused: false });
    expect(query.getObserversCount()).toBe(0);
    await act(() => { client.setQueryData(qk.device('synthetic-watch'), { id: 'synthetic-watch', name: 'After' }); });
    expect(view.result.current.data?.name).toBe('Before');
    await view.rerender({ focused: true });
    await waitFor(() => expect(view.result.current.data?.name).toBe('After'));
    expect(query.getObserversCount()).toBe(1);
  } finally { await view.unmount(); client.clear(); }
});
