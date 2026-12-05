import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { router, Stack, useRootNavigationState, type Href } from 'expo-router';
import { useEffect } from 'react';
import { AppState, View } from 'react-native';

import { ensureChannels, permissionState, requestPermission, setForegroundHandler } from '@/alerts/notify';
import { checkAlertsNow, registerAlertTask } from '@/alerts/task';
import { isSmartVariant } from '@/config/variant';
import { qk } from '@/hooks/queries';
import { tr } from '@/i18n';
import { useServerIncidentSync } from '@/hooks/useServerIncidentSync';
import { parsePushData } from '@/push/payload';
import { syncPush } from '@/push/push';
import { selectWatch } from '@/state/selection';
import { useTheme } from '@/theme';
import { useReducedMotion } from '@/theme/motion';

const FOREGROUND_CHECK_MS = 2 * 60_000;

setForegroundHandler();

/** Signed-in area: keeps the alert check running in the foreground, registers the background task, opens the
 * right watch when a notification is tapped. */
export default function AppLayout() {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const qc = useQueryClient();
  useServerIncidentSync();
  // The imperative router throws until the root navigator has rendered (a notification can open a cold start).
  const navReady = Boolean(useRootNavigationState()?.key);

  useEffect(() => {
    const check = () => void checkAlertsNow().catch(() => undefined);
    const refreshDevices = () => {
      void qc.invalidateQueries({ queryKey: qk.devices });
      void qc.invalidateQueries({ queryKey: qk.zones });
    };
    void registerAlertTask().catch(() => undefined);
    const refresh = async () => {
      refreshDevices();
      await ensureChannels(tr);
      // The Smart layout has no onboarding screen to ask this.
      if (isSmartVariant() && (await permissionState()) === 'undetermined') await requestPermission(tr);
      check();
      await syncPush().catch(() => undefined);
      check();
    };
    void refresh().catch(() => undefined);
    const timer = setInterval(() => AppState.currentState === 'active' && check(), FOREGROUND_CHECK_MS);
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') void refresh().catch(() => undefined);
    });
    const tokenSub = Notifications.addPushTokenListener(token => { void syncPush(token).catch(() => undefined); });
    return () => {
      clearInterval(timer);
      sub.remove();
      tokenSub.remove();
    };
  }, [qc]);

  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!navReady) return;
    const { urgent, alarm, device } = parsePushData(last?.notification.request.content.data);
    if (device) {
      selectWatch(device);
      if (urgent && alarm) router.push({ pathname: '/smart/device/[id]/alert/[alarm]', params: { id: device, alarm } });
      else router.navigate(`/device-map?id=${encodeURIComponent(device)}` as Href);
      void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    }
  }, [last, navReady]);

  return (
    <View style={{ flex: 1 }}>
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: reduced ? 'none' : 'default' }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="device-map" />
      <Stack.Screen name="device-beacons" />
      <Stack.Screen name="device-wifi" />
      <Stack.Screen name="worker-events" />
      <Stack.Screen name="sos" options={{ animation: reduced ? 'none' : 'fade_from_bottom' }} />
      <Stack.Screen name="bulk" options={{ presentation: 'modal' }} />
      <Stack.Screen name="zone-new" options={{ presentation: 'modal' }} />
      <Stack.Screen name="simulate" options={{ presentation: 'modal' }} />
      <Stack.Screen name="onboarding" />
    </Stack>
    </View>
  );
}
