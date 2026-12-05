// Is the alert pipeline healthy? Notification permission and how long ago the OS last ran the background check.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { LAST_CHECK_KEY, LAST_ERROR_KEY } from '@/alerts/check';
import { permissionState, type PermissionState } from '@/alerts/notify';
import { LAST_BG_KEY } from '@/alerts/task';
import { PREF, prefsStore } from '@/storage/kv';

const STALE_MS = 60 * 60_000;

export function useAlertHealth() {
  const [perm, setPerm] = useState<PermissionState | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const refresh = useCallback(() => {
    void permissionState().then(setPerm).catch(() => setPerm(null));
    setNow(Date.now());
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
      const sub = AppState.addEventListener('change', s => s === 'active' && refresh());
      return () => sub.remove();
    }, [refresh]),
  );

  const kv = prefsStore();
  const lastCheck = kv.getString(LAST_CHECK_KEY) ?? null;
  const lastBackground = kv.getString(LAST_BG_KEY) ?? null;
  const lastError = kv.getString(LAST_ERROR_KEY) ?? null;
  const onboardedAt = kv.getString(PREF.onboardedAt) ?? null;

  // Only meaningful on Android (iOS background runs are rare by design) and not right after setup.
  const settled = !!onboardedAt && now - Date.parse(onboardedAt) > 90 * 60_000;
  const backgroundStale =
    Platform.OS === 'android' && settled && (!lastBackground || !Number.isFinite(Date.parse(lastBackground)) || now - Date.parse(lastBackground) > STALE_MS);

  return { perm, lastCheck, lastBackground, lastError, backgroundStale, refresh };
}
