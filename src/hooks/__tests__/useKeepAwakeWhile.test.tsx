import { renderHook } from '@testing-library/react-native';

import { useKeepAwakeWhile } from '../useKeepAwakeWhile';

const mockActivate = jest.fn((_tag: string) => Promise.resolve());
const mockDeactivate = jest.fn((_tag: string) => Promise.resolve());
jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: (tag: string) => mockActivate(tag),
  deactivateKeepAwake: (tag: string) => mockDeactivate(tag),
}));

beforeEach(() => jest.clearAllMocks());

it('holds the screen on while active and lets go when it turns false or the screen unmounts', async () => {
  const view = await renderHook(({ on }: { on: boolean }) => useKeepAwakeWhile(on), { initialProps: { on: true } });
  expect(mockActivate).toHaveBeenCalledWith('incident');
  await view.rerender({ on: false });
  expect(mockDeactivate).toHaveBeenCalledWith('incident');
  await view.rerender({ on: true });
  expect(mockActivate).toHaveBeenCalledTimes(2);
  await view.unmount();
  expect(mockDeactivate).toHaveBeenCalledTimes(2);
});

it('does nothing while inactive', async () => {
  const view = await renderHook(() => useKeepAwakeWhile(false));
  expect(mockActivate).not.toHaveBeenCalled();
  await view.unmount();
  expect(mockDeactivate).not.toHaveBeenCalled();
});
