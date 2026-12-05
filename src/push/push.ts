// The app registers native FCM (Android) / APNs (iOS) tokens with the server. No Expo Push Service relay.
// Off unless the build sets PUSH_ENABLED=1, and only
// active when the server has POST /api/push_register (S2): a 404 means "not yet" and is retried once a day.
// The background polling check stays on as a fallback either way.
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { ensureChannels } from '@/alerts/notify';
import { currentLang, tr } from '@/i18n';
import { restoreApi } from '@/session/restore';
import { getJSON, prefsStore, setJSON } from '@/storage/kv';

export type PushStatus = 'disabled' | 'demo' | 'no_permission' | 'unsupported' | 'on' | 'error';

type Saved = { status: PushStatus; token?: string; at: string; error?: string };

// Do not treat an old Expo-token registration as a working native registration.
const KEY = 'push.native.v1';
const RETRY_UNSUPPORTED_MS = 24 * 3600_000;
const TOKEN_TIMEOUT_MS = 15_000;
let syncing: Promise<PushStatus> | null = null;
/** A token that rotated while a registration was in flight: registered right after, so the server never keeps the old one. */
let pendingToken: Notifications.DevicePushToken | null = null;

export const pushFlag = (): boolean => Constants.expoConfig?.extra?.pushEnabled === true;

export function pushState(): Saved | null {
  return getJSON<Saved | null>(prefsStore(), KEY, null);
}

function save(s: Omit<Saved, 'at'>) {
  // Keep the last registered token so sign-out can still remove it after a failed refresh.
  const v = { token: pushState()?.token, ...s, at: new Date().toISOString() };
  setJSON(prefsStore(), KEY, v);
  return v.status;
}

async function nativeToken(): Promise<Notifications.DevicePushToken> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Notifications.getDevicePushTokenAsync(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('push token request timed out')), TOKEN_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Registers (or refreshes) this phone's push token with the server. Safe to call on every start. */
export function syncPush(deviceToken?: Notifications.DevicePushToken): Promise<PushStatus> {
  if (syncing) {
    if (deviceToken) pendingToken = deviceToken;
    return syncing;
  }
  const run: Promise<PushStatus> = registerPush(deviceToken).then(status => {
    const next = pendingToken;
    pendingToken = null;
    if (!next || next.data === deviceToken?.data) return status;
    syncing = null;
    return syncPush(next);
  }).finally(() => { if (syncing === run) syncing = null; });
  syncing = run;
  return run;
}

async function registerPush(deviceToken?: Notifications.DevicePushToken): Promise<PushStatus> {
  try {
    if (!pushFlag()) return save({ status: 'disabled' });
    const session = await restoreApi();
    if (!session || session.mode !== 'real') return save({ status: 'demo' });
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return save({ status: 'unsupported' });
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return save({ status: 'no_permission' });
    const prev = pushState();
    if (prev?.status === 'unsupported' && Date.now() - Date.parse(prev.at) < RETRY_UNSUPPORTED_MS) return 'unsupported';
    await ensureChannels(tr);
    // Use the listener's token directly: fetching another token inside that callback can loop.
    const native = deviceToken ?? await nativeToken();
    const platform = Platform.OS;
    if (native.type !== platform || typeof native.data !== 'string' || !native.data) {
      return save({ status: 'error', error: 'invalid native push token' });
    }
    const token = native.data;
    const r = await session.api.pushRegister(token, platform, currentLang());
    return save({ status: r === 'ok' ? 'on' : 'unsupported', token });
  } catch (e) {
    return save({ status: 'error', error: e instanceof Error ? e.message : String(e) });
  }
}

/** Forget the saved registration (another account signs in, or the session ended). */
export function clearPushState() {
  pendingToken = null;
  prefsStore().remove(KEY);
}

/** On sign-out: tell the server to stop sending to this phone (best effort). */
export async function unregisterPush(): Promise<void> {
  // A registration already in progress must finish before removing its token on sign-out.
  await syncing;
  const prev = pushState();
  if (!prev?.token) return;
  try {
    const session = await restoreApi();
    if (session?.mode === 'real') await session.api.pushUnregister(prev.token);
  } catch {
    // signing out must not fail because the server is unreachable
  }
}
