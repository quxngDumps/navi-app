import { act, renderHook } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { AppState, Linking, type AppStateStatus } from 'react-native';

import type { PhoneLocation } from '@/lib/phoneLocation';

import { PHONE_FIX_TIMEOUT, usePhoneLocation } from '../usePhoneLocationApple';

const permission = (granted: boolean, canAskAgain = true, reduced = false) => ({ granted, canAskAgain, status: granted ? 'granted' : 'denied', expires: 'never', ios: { accuracy: reduced ? 'reduced' : 'full', scope: granted ? 'whenInUse' : 'none' } }) as Location.LocationPermissionResponse;
const fix = () => ({ coords: { latitude: 21, longitude: 105, accuracy: 250, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now(), mocked: true });
let appChange: (status: AppStateStatus) => void;
const previousState = AppState.currentState;
beforeEach(() => {
  AppState.currentState = 'active';
  jest.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(permission(true));
  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue(permission(true));
  jest.mocked(Location.getCurrentPositionAsync).mockResolvedValue(fix());
  jest.clearAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, callback) => { appChange = callback; return { remove: jest.fn() }; });
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); AppState.currentState = previousState; });
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; };

it('asks only on tap, blocks duplicate taps, reports approximate/simulated fixes and does not follow', async () => {
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(permission(false));
  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue(permission(true, true, true));
  const position = deferred<Location.LocationObject>();
  jest.mocked(Location.getCurrentPositionAsync).mockReturnValue(position.promise);
  const onFix = jest.fn(), action = { current: 0 };
  const hook = await renderHook(() => usePhoneLocation(true, onFix, action, 0));
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  await act(async () => { hook.result.current.locate(); hook.result.current.locate(); });
  expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(Location.getCurrentPositionAsync).toHaveBeenCalledTimes(1);
  await act(async () => position.resolve(fix()));
  expect(onFix).toHaveBeenCalledWith(expect.objectContaining({ coordinate: [105, 21], approximate: true, simulated: true }));
  expect(hook.result.current.status).toBe('ready');
});

it.each([['denied', true], ['settings', false]] as const)('keeps watches usable when permission is %s', async (status, canAskAgain) => {
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(permission(false, canAskAgain));
  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue(permission(false, canAskAgain));
  const onFix = jest.fn();
  const hook = await renderHook(() => usePhoneLocation(true, onFix, { current: 0 }, 0));
  await act(async () => hook.result.current.locate());
  expect(hook.result.current.status).toBe(status);
  expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  expect(onFix).not.toHaveBeenCalled();
});

it('handles disabled services and unavailable or invalid positions', async () => {
  jest.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(false);
  const onFix = jest.fn(), action = { current: 0 };
  const hook = await renderHook(() => usePhoneLocation(true, onFix, action, 0));
  await act(async () => hook.result.current.locate());
  expect(hook.result.current.status).toBe('disabled');
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  jest.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
  jest.mocked(Location.getCurrentPositionAsync).mockRejectedValueOnce(new Error('unavailable'));
  await act(async () => hook.result.current.locate());
  expect(hook.result.current.status).toBe('unavailable');
  jest.mocked(Location.getCurrentPositionAsync).mockResolvedValue({ ...fix(), coords: { ...fix().coords, latitude: NaN } });
  await act(async () => hook.result.current.locate());
  expect(onFix).not.toHaveBeenCalled();
});

it('times out without publishing a late result', async () => {
  jest.useFakeTimers();
  const position = deferred<Location.LocationObject>();
  jest.mocked(Location.getCurrentPositionAsync).mockReturnValue(position.promise);
  const onFix = jest.fn(), action = { current: 0 };
  const hook = await renderHook(() => usePhoneLocation(true, onFix, action, 0));
  await act(async () => hook.result.current.locate());
  await act(async () => jest.advanceTimersByTime(PHONE_FIX_TIMEOUT));
  expect(hook.result.current.status).toBe('timeout');
  await act(async () => position.resolve(fix()));
  expect(onFix).not.toHaveBeenCalled();
});

it.each(['blur', 'background', 'camera', 'unmount'] as const)('discards results after %s', async reason => {
  const position = deferred<Location.LocationObject>();
  jest.mocked(Location.getCurrentPositionAsync).mockReturnValue(position.promise);
  const onFix = jest.fn(), action = { current: 0 };
  const hook = await renderHook<PhoneLocation, { focused: boolean; revision: number }>(({ focused, revision }) => usePhoneLocation(focused, onFix, action, revision), { initialProps: { focused: true, revision: 0 } });
  await act(async () => hook.result.current.locate());
  if (reason === 'blur') await hook.rerender({ focused: false, revision: 0 });
  if (reason === 'background') await act(async () => { AppState.currentState = 'background'; appChange('background'); });
  if (reason === 'camera') { action.current++; await hook.rerender({ focused: true, revision: 1 }); }
  if (reason === 'unmount') await hook.unmount();
  await act(async () => position.resolve(fix()));
  expect(onFix).not.toHaveBeenCalled();
});

it('refreshes permission after returning from Settings without automatically acquiring another fix', async () => {
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(permission(false, false));
  const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
  const action = { current: 0 };
  const hook = await renderHook(() => usePhoneLocation(true, jest.fn(), action, 0));
  await act(async () => hook.result.current.locate());
  await act(async () => hook.result.current.openSettings());
  expect(settings).toHaveBeenCalledTimes(1);
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(permission(true));
  await act(async () => appChange('active'));
  expect(hook.result.current.status).toBe('idle');
  expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
});
