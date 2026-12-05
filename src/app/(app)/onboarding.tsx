// Alert setup after the first sign-in: notification permission (asked here, with a reason), background running on
// Android (battery optimisation, Xiaomi autostart), and a suggestion to turn on "not heard from" (off by default).
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { permissionState, requestPermission, type PermissionState } from '@/alerts/notify';
import { loadPrefs, savePrefs } from '@/alerts/prefs';
import { checkAlertsNow } from '@/alerts/task';
import { Icon, IconBubble, Screen, SwitchRow, type IconName } from '@/components/parts';
import { Banner, Button, Card, Txt } from '@/components/ui';
import { tr } from '@/i18n';
import { isXiaomi, openAutostart, openBatteryOptimisation, openNotificationSettings } from '@/platform/system';
import { useTheme } from '@/theme';
import { syncPush } from '@/push/push';
import { PREF, prefsStore } from '@/storage/kv';

export default function Onboarding() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [perm, setPerm] = useState<PermissionState | null>(null);
  const [offline, setOffline] = useState(loadPrefs(prefsStore()).offline);

  const permRef = useRef<PermissionState | null>(null);
  const applyPerm = useCallback((next: PermissionState | null) => {
    // Turned on in the system settings while away: register for push once, on the change, not on every return.
    if (next === 'granted' && permRef.current !== null && permRef.current !== 'granted') void syncPush();
    permRef.current = next;
    setPerm(next);
  }, []);
  const readPerm = useCallback(() => {
    void permissionState().then(applyPerm).catch(() => applyPerm(null));
  }, [applyPerm]);

  // Read again whenever the screen or the app comes back, e.g. from the notification settings page.
  useFocusEffect(
    useCallback(() => {
      readPerm();
      const sub = AppState.addEventListener('change', s => s === 'active' && readPerm());
      return () => sub.remove();
    }, [readPerm]),
  );

  const allow = async () => {
    // Once refused, the system will not ask again: the only way forward is the app's notification settings.
    if (perm === 'denied') return void (await openNotificationSettings());
    try {
      const permission = await requestPermission(tr);
      permRef.current = permission;
      setPerm(permission);
      if (permission === 'granted') await syncPush();
    } catch {
      applyPerm(await permissionState().catch(() => null));
    }
  };

  const setOfflinePref = (on: boolean) => {
    setOffline(on);
    const kv = prefsStore();
    savePrefs(kv, { ...loadPrefs(kv), offline: on });
  };

  const done = () => {
    const kv = prefsStore();
    kv.set(PREF.onboarded, '1');
    kv.set(PREF.onboardedAt, new Date().toISOString());
    void checkAlertsNow().catch(() => undefined); // first sync: seeds, never notifies
    router.replace('/');
  };

  return (
    <Screen
      footer={
        // Pinned so finishing is visible on the first screen; nothing above is required to finish.
        <View className="w-full max-w-[760px] self-center border-t-hairline border-line bg-bg px-5 pb-3 pt-3">
          <Button label={t('ob_done')} variant="primary" onPress={done} />
        </View>
      }
    >
      <View className="items-center gap-2.5 py-3">
        <IconBubble name="heart-pulse" tone="danger" size={88} />
        <Txt variant="h1" className="text-center" accessibilityRole="header">
          {t('ob_title')}
        </Txt>
        <Txt muted className="text-center">
          {t('ob_intro')}
        </Txt>
      </View>

      <Step icon="bell-ring-outline" title={t('ob_notif')} text={t('ob_notif_d')}>
        {perm === 'granted' ? (
          <View className="flex-row items-center gap-1">
            <Icon name="check" size={18} color={c.ok} />
            <Txt weight="semibold" className="text-ok">
              {t('ob_allowed')}
            </Txt>
          </View>
        ) : (
          <Button label={perm === 'denied' ? t('open_settings') : t('ob_notif')} variant="primary" onPress={() => void allow()} />
        )}
        {perm === 'denied' ? <Banner tone="bad" text={t('notif_denied')} /> : null}
      </Step>

      {Platform.OS === 'android' ? (
        <Step icon="battery-heart-outline" title={t('ob_battery')} text={t('battery_setup_d')}>
          <Button label={t('battery_open')} onPress={() => void openBatteryOptimisation()} />
          {isXiaomi() ? (
            <>
              <Button label={t('autostart_open')} onPress={() => void openAutostart()} />
              <Txt muted className="text-[14px]">
                {t('xiaomi_steps')}
              </Txt>
            </>
          ) : null}
        </Step>
      ) : null}

      <Card className="p-0">
        <SwitchRow first label={t('ob_offline')} detail={t('ob_offline_d')} value={offline} onChange={setOfflinePref} />
      </Card>

      <Txt muted className="mx-1 text-[14px]">
        {t('ob_late')}
      </Txt>

    </Screen>
  );
}

function Step({ icon, title, text, children }: { icon: IconName; title: string; text: string; children: React.ReactNode }) {
  return (
    <Card className="gap-2.5">
      <View className="flex-row items-center gap-3">
        <IconBubble name={icon} tone="info" size={40} />
        <Txt variant="h3" className="flex-1 text-[20px]" accessibilityRole="header">
          {title}
        </Txt>
      </View>
      <Txt muted className="text-[14px]">
        {text}
      </Txt>
      {children}
    </Card>
  );
}
