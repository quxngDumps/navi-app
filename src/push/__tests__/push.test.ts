import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { HttpApi } from '@/api/client';
import { restoreApi } from '@/session/restore';
import { prefsStore } from '@/storage/kv';

import { pushState, syncPush, unregisterPush } from '../push';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { pushEnabled: true } } },
}));
jest.mock('@/session/restore', () => ({ restoreApi: jest.fn() }));

const api = new HttpApi({ server: 'https://example.test', username: 'test', password: 'test' });

beforeEach(() => {
  prefsStore().clearAll();
  jest.clearAllMocks();
  jest.replaceProperty(Platform, 'OS', 'android');
  Constants.expoConfig!.extra!.pushEnabled = true;
  jest.mocked(restoreApi).mockResolvedValue({ api, mode: 'real', server: 'https://example.test' });
  jest.spyOn(api, 'pushRegister').mockResolvedValue('ok');
  jest.spyOn(api, 'pushUnregister').mockResolvedValue('ok');
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: true } as Notifications.NotificationPermissionsStatus);
  jest.mocked(Notifications.getDevicePushTokenAsync).mockResolvedValue({ type: 'android', data: 'native-fcm-token' });
});

afterEach(() => jest.restoreAllMocks());

it.each(['android', 'ios'] as const)('registers a native %s token without the Expo relay or project ID', async platform => {
  jest.replaceProperty(Platform, 'OS', platform);
  jest.mocked(Notifications.getDevicePushTokenAsync).mockResolvedValue({ type: platform, data: `native-${platform}-token` });
  expect(await syncPush()).toBe('on');
  expect(api.pushRegister).toHaveBeenCalledWith(`native-${platform}-token`, platform, expect.any(String));
  expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  if (platform === 'android') expect(Notifications.setNotificationChannelAsync).toHaveBeenCalled();
});

it('registers after permission is granted later in onboarding', async () => {
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValueOnce({ granted: false } as Notifications.NotificationPermissionsStatus);
  expect(await syncPush()).toBe('no_permission');
  expect(api.pushRegister).not.toHaveBeenCalled();
  expect(await syncPush()).toBe('on');
});

it('uses a rotated token directly without requesting another native token', async () => {
  expect(await syncPush({ type: 'android', data: 'rotated-fcm-token' })).toBe('on');
  expect(api.pushRegister).toHaveBeenCalledWith('rotated-fcm-token', 'android', expect.any(String));
  expect(Notifications.getDevicePushTokenAsync).not.toHaveBeenCalled();
});

it('records registration failures so polling can take over and retries on the next sync', async () => {
  jest.spyOn(api, 'pushRegister').mockRejectedValueOnce(new Error('offline'));
  expect(await syncPush()).toBe('error');
  expect(pushState()).toMatchObject({ status: 'error', error: 'offline' });
  expect(await syncPush()).toBe('on');
});

it('does not silence polling based on an old Expo registration', () => {
  prefsStore().set('push.v1', JSON.stringify({ status: 'on', token: 'ExponentPushToken[old]' }));
  expect(pushState()).toBeNull();
});

it('backs off for a day when the server has no registration endpoint', async () => {
  jest.spyOn(api, 'pushRegister').mockResolvedValue('unsupported');
  expect(await syncPush()).toBe('unsupported');
  expect(await syncPush()).toBe('unsupported');
  expect(api.pushRegister).toHaveBeenCalledTimes(1);
});

it('never fetches a token for disabled push or demo sessions', async () => {
  Constants.expoConfig!.extra!.pushEnabled = false;
  expect(await syncPush()).toBe('disabled');
  Constants.expoConfig!.extra!.pushEnabled = true;
  jest.mocked(restoreApi).mockResolvedValue({ api, mode: 'demo', server: null });
  expect(await syncPush()).toBe('demo');
  expect(Notifications.getDevicePushTokenAsync).not.toHaveBeenCalled();
});

it('removes the last registered token even after a refresh fails', async () => {
  await syncPush();
  jest.mocked(Notifications.getDevicePushTokenAsync).mockRejectedValueOnce(new Error('offline'));
  expect(await syncPush()).toBe('error');
  await unregisterPush();
  expect(api.pushUnregister).toHaveBeenCalledWith('native-fcm-token');
});

it('bounds native token waits so missing APNs registration does not block indefinitely', async () => {
  jest.useFakeTimers();
  try {
    jest.mocked(Notifications.getDevicePushTokenAsync).mockImplementationOnce(() => new Promise(() => {}));
    const registration = syncPush();
    await jest.advanceTimersByTimeAsync(15_000);
    expect(await registration).toBe('error');
    expect(pushState()?.error).toBe('push token request timed out');
  } finally {
    jest.useRealTimers();
  }
});

it('deduplicates concurrent registration and removes its token on sign-out', async () => {
  const first = syncPush();
  const second = syncPush();
  const signOut = unregisterPush();
  expect(first).toBe(second);
  await Promise.all([first, second, signOut]);
  expect(api.pushRegister).toHaveBeenCalledTimes(1);
  expect(api.pushUnregister).toHaveBeenCalledWith('native-fcm-token');
});

it('registers a token that rotated while a registration was already in flight', async () => {
  let release!: () => void;
  jest.mocked(api.pushRegister).mockImplementationOnce(() => new Promise(resolve => { release = () => resolve('ok'); }));
  const first = syncPush({ type: 'android', data: 'token-1' });
  await new Promise(resolve => setImmediate(resolve));
  const second = syncPush({ type: 'android', data: 'token-2' });
  release();
  await Promise.all([first, second]);
  expect(api.pushRegister).toHaveBeenCalledTimes(2);
  expect(api.pushRegister).toHaveBeenLastCalledWith('token-2', 'android', expect.any(String));
});
