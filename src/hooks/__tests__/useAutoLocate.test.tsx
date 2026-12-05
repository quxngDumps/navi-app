import { act, renderHook } from '@testing-library/react-native';

import type { Device } from '@/api/schemas';

import { AUTO_LOCATE_AFTER_MS, AUTO_LOCATE_EVERY_MS, resetAutoLocate, useAutoLocate } from '../useAutoLocate';

const NOW = Date.parse('2026-11-21T10:00:00Z');
const minutesAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();
const device = (over: Partial<{ id: string; online: boolean; posAgeMin: number | null }> = {}) =>
  ({ id: over.id ?? 'D1', online: over.online ?? true, position: over.posAgeMin === null ? null : { ts: minutesAgo(over.posAgeMin ?? 13 * 60) } }) as unknown as Device;

beforeEach(() => { jest.useFakeTimers({ now: NOW }); resetAutoLocate(); });
afterEach(() => jest.useRealTimers());

const setup = async (d: Device, extra: Partial<{ enabled: boolean; busy: boolean }> = {}) => {
  const ask = jest.fn();
  const view = await renderHook((p: { d: Device; enabled: boolean; busy: boolean }) => useAutoLocate({ device: p.d, enabled: p.enabled, busy: p.busy, ask }), {
    initialProps: { d, enabled: extra.enabled ?? true, busy: extra.busy ?? false },
  });
  return { ask, view };
};

describe('useAutoLocate', () => {
  it('asks once when the position is hours old', async () => {
    const { ask } = await setup(device({ posAgeMin: 13 * 60 }));
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('asks when there is no position at all', async () => {
    const { ask } = await setup(device({ posAgeMin: null }));
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('leaves a fresh position alone, then asks once it turns 10 minutes old', async () => {
    const { ask } = await setup(device({ posAgeMin: 2 }));
    expect(ask).not.toHaveBeenCalled();
    await act(async () => { await jest.advanceTimersByTimeAsync(AUTO_LOCATE_AFTER_MS); });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('does not ask an offline device, or when the page is not shown, or while already asking', async () => {
    expect((await setup(device({ online: false }))).ask).not.toHaveBeenCalled();
    expect((await setup(device({ id: 'D2' }), { enabled: false })).ask).not.toHaveBeenCalled();
    expect((await setup(device({ id: 'D3' }), { busy: true })).ask).not.toHaveBeenCalled();
  });

  it('asks the same worker at most every 5 minutes, even when the page is reopened', async () => {
    const first = await setup(device());
    expect(first.ask).toHaveBeenCalledTimes(1);
    await first.view.unmount();
    const reopened = await setup(device());
    expect(reopened.ask).not.toHaveBeenCalled();
    await act(async () => { await jest.advanceTimersByTimeAsync(AUTO_LOCATE_EVERY_MS); });
    expect(reopened.ask).toHaveBeenCalledTimes(1);
  });

  it('stops once the device has answered with a fresh position', async () => {
    const { ask, view } = await setup(device());
    expect(ask).toHaveBeenCalledTimes(1);
    await view.rerender({ d: device({ posAgeMin: 0 }), enabled: true, busy: false });
    await act(async () => { await jest.advanceTimersByTimeAsync(AUTO_LOCATE_EVERY_MS * 2); });
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
