// Alert notification settings: delivery health diagnostics and per-category alert switches.
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { CHANNEL_ID, ensureChannels, postNotice, requestPermission, SOUND_CHANNEL_ID } from '@/alerts/notify';
import { loadPrefs, OFFLINE_PRESETS, savePrefs, type AlertPrefs } from '@/alerts/prefs';
import { checkAlertsNow } from '@/alerts/task';
import { GroupCard, Row, Screen, Segmented, StatusLine, SwitchRow, TopBar, TouchSwitch, type IconName } from '@/components/parts';
import { SafetyCard, SafetyListRow, SafetyScreen, SafetySectionLabel, SafetyGlyph, SafetyStackHeader } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { toast } from '@/components/Toast';
import { Button, Txt } from '@/components/ui';
import { isSafetyVariant } from '@/config/variant';
import { useAlertHealth } from '@/hooks/useAlertHealth';
import { tr } from '@/i18n';
import type { AlertType } from '@/lib/alarms';
import { ago, errorMessage } from '@/lib/format';
import { isXiaomi, openAutostart, openBatteryOptimisation, openChannelSettings, openNotificationSettings } from '@/platform/system';
import { pushFlag, pushState, syncPush } from '@/push/push';
import { prefsStore } from '@/storage/kv';
import { useTheme } from '@/theme';
import type { PhName } from '@/theme/phosphor';

type TypeRow = { type: Exclude<AlertType, 'offline'>; icon: IconName; key: 'al_sos' | 'al_fall' | 'al_removed' | 'al_lowbat' | 'al_zone' | 'al_other' | 'al_still' | 'al_tilt' | 'al_intrusion' | 'al_welfare' };
const FAMILY_TYPES: TypeRow[] = [
  { type: 'sos', icon: 'sos', key: 'al_sos' },
  { type: 'fall', icon: 'personal-injury', key: 'al_fall' },
  { type: 'removed', icon: 'watch-off', key: 'al_removed' },
  { type: 'lowbat', icon: 'battery-alert', key: 'al_lowbat' },
  { type: 'zone', icon: 'fence', key: 'al_zone' },
  { type: 'other', icon: 'notifications', key: 'al_other' },
];

type SafetyTypeRow = {
  type: Exclude<AlertType, 'offline' | 'removed' | 'intrusion'>;
  icon: PhName;
  key: 'al_sos' | 'al_fall' | 'al_still' | 'al_tilt' | 'al_welfare' | 'al_lowbat' | 'al_zone';
};
const SAFETY_URGENT: SafetyTypeRow[] = [
  { type: 'sos', icon: 'siren', key: 'al_sos' },
  { type: 'fall', icon: 'fall', key: 'al_fall' },
  { type: 'still', icon: 'walk', key: 'al_still' },
  { type: 'tilt', icon: 'sliders', key: 'al_tilt' },
];
const SAFETY_OPS_TOP: SafetyTypeRow[] = [
  { type: 'welfare', icon: 'clock', key: 'al_welfare' },
  { type: 'lowbat', icon: 'batteryLow', key: 'al_lowbat' },
  { type: 'zone', icon: 'geofence', key: 'al_zone' },
];


export default function AppSettings() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const safety = isSafetyVariant();
  const health = useAlertHealth();
  const [prefs, setPrefs] = useState<AlertPrefs>(() => loadPrefs(prefsStore()));
  const [checking, setChecking] = useState(false);

  const update = (patch: Partial<AlertPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    savePrefs(prefsStore(), next);
  };

  const checkNow = async () => {
    setChecking(true);
    try {
      await syncPush();
      const n = await checkAlertsNow();
      toast(t('checked', { n }));
    } catch (e) {
      toast(errorMessage(t, e), true);
    } finally {
      setChecking(false);
      health.refresh();
    }
  };

  const openChannel = async (channelId: string) => {
    await ensureChannels(tr);
    void openChannelSettings(channelId);
  };

  const testNotification = async () => {
    try {
      if (health.perm !== 'granted' && (await requestPermission(tr)) !== 'granted') {
        toast(t('notif_denied'), true);
        // A refusal the system will not repeat: take the person to where it can be changed.
        if (health.perm === 'denied') void openNotificationSettings();
        return health.refresh();
      }
      await ensureChannels(tr);
      await postNotice({
        id: 'test-urgent',
        channel: 'urgent',
        ...(safety ? { sound: 'sos' as const } : {}),
        title: t('app_name'),
        body: t('test_notif_body'),
        device: '',
      });
      toast(t('test_notif_sent'));
      void syncPush().catch(() => undefined).then(() => health.refresh());
    } catch (e) {
      toast(errorMessage(t, e), true);
    }
  };

  const permText = health.perm === 'granted' ? t('perm_granted') : health.perm === 'denied' ? t('perm_denied') : t('perm_undetermined');
  const push = pushState();
  const pushOn = pushFlag() && push?.status === 'on';
  const pushError = pushFlag() && push?.status === 'error';
  const pushText = !pushFlag()
    ? t('push_off')
    : push?.status === 'on'
      ? t('push_on')
      : push?.status === 'unsupported'
        ? t('push_unsupported')
        : push?.status === 'error'
          ? t('push_error', { e: push.error ?? '' })
          : t('push_off');

  if (safety) {
    const okPerm = health.perm === 'granted';
    return (
      <SafetyScreen header={<SafetyStackHeader title={t('notif_settings')} />}>
        <Txt variant="caption" muted>{t('notification_scope_note')}</Txt>

        {/* Compact Delivery Status */}
        <View>
          <SafetySectionLabel label={t('g_alert_health')} />
          <SafetyCard>
            <View style={styles.statusRow}>
              <SafetyGlyph icon={okPerm ? 'shield' : 'warning'} tone={okPerm ? 'neutral' : 'warn'} width={34} size={22} />
              <View style={styles.flex}>
                <Txt weight="semibold" style={[styles.rowTitle, { color: c.title }]}>{t('notif_perm')}</Txt>
                <Txt variant="caption" weight="semibold" style={{ color: okPerm ? c.ok : c.warn }}>{permText}</Txt>
              </View>
              {okPerm ? null : health.perm === 'denied' ? (
                <Button small label={t('open_settings')} onPress={() => void openNotificationSettings()} />
              ) : (
                <Button small label={t('turn_on')} variant="primary" onPress={() => void requestPermission(tr).then(health.refresh)} />
              )}
            </View>

            <View style={styles.statusRow}>
              <SafetyGlyph icon="bell" tone={pushError ? 'warn' : 'neutral'} width={34} size={22} />
              <View style={styles.flex}>
                <Txt weight="semibold" style={[styles.rowTitle, { color: c.title }]}>{t('push_label')}</Txt>
                <Txt
                  variant="caption"
                  weight={pushOn || pushError ? 'semibold' : 'regular'}
                  style={{ color: pushOn ? c.ok : pushError ? c.warn : c.text2 }}
                >
                  {pushText}
                </Txt>
              </View>
            </View>

            <View style={[styles.healthFooter, { borderTopColor: c.surface2 }]}>
              <Txt variant="caption" style={{ color: c.text2 }}>
                {health.lastCheck ? t('last_check', { ago: ago(t, health.lastCheck) }) : t('never_checked')}
              </Txt>
              {health.lastError ? <StatusLine text={t('last_error', { e: health.lastError })} tone="warn" /> : null}
              <View style={styles.btnPair}>
                <SafetyActionBtn variant="primary" label={t('check_now')} busy={checking} onPress={() => void checkNow()} style={styles.flex} />
                <SafetyActionBtn variant="outline" label={t('notif_test_short')} onPress={() => void testNotification()} style={styles.flex} />
              </View>
            </View>
          </SafetyCard>
        </View>

        {/* Urgent Alerts */}
        <View>
          <SafetySectionLabel label={t('notif_group_urgent')} />
          <SafetyCard>
            {SAFETY_URGENT.map(({ type, icon, key }, i) => (
              <SafetyListRow
                key={type}
                first={i === 0}
                icon={icon}
                tone="navy"
                title={t(key)}
                titleLines={2}
                right={<TouchSwitch value={prefs[type]} onChange={on => update({ [type]: on })} label={t(key)} />}
              />
            ))}
          </SafetyCard>
        </View>

        {/* Operations & Devices */}
        <View>
          <SafetySectionLabel label={t('notif_group_ops')} />
          <SafetyCard>
            {SAFETY_OPS_TOP.map(({ type, icon, key }, i) => (
              <SafetyListRow
                key={type}
                first={i === 0}
                icon={icon}
                tone="navy"
                title={t(key)}
                titleLines={2}
                right={<TouchSwitch value={prefs[type]} onChange={on => update({ [type]: on })} label={t(key)} />}
              />
            ))}
            <SafetyListRow
              icon="offline"
              tone="navy"
              title={t('al_offline')}
              detail={t('al_offline_d')}
              titleLines={2}
              right={<TouchSwitch value={prefs.offline} onChange={on => update({ offline: on })} label={t('al_offline')} />}
            />
            {prefs.offline ? (
              <View style={[styles.offlineBlock, { borderTopColor: c.surface2 }]}>
                <Txt variant="caption" weight="semibold" style={{ color: c.text2 }}>{t('offline_after')}</Txt>
                <Segmented<number>
                  label={t('offline_after')}
                  value={prefs.offlineMinutes}
                  onChange={m => update({ offlineMinutes: m })}
                  options={OFFLINE_PRESETS.map(m => ({ value: m, label: m < 60 ? t('min_n', { n: m }) : t('h_n', { n: m / 60 }) }))}
                />
              </View>
            ) : null}
            <SafetyListRow
              icon="bell"
              tone="navy"
              title={t('al_other')}
              titleLines={2}
              right={<TouchSwitch value={prefs.other} onChange={on => update({ other: on })} label={t('al_other')} />}
            />
          </SafetyCard>
          {!pushOn ? <Txt variant="caption" muted style={styles.footnote}>{t('alerts_note')}</Txt> : null}
        </View>

        {/* System Settings */}
        <View>
          <SafetySectionLabel label={t('notif_group_system')} />
          <SafetyCard>
            {Platform.OS === 'android' ? (
              <>
                <SafetyListRow
                  first
                  icon="siren"
                  tone="danger"
                  title={t('notif_dnd_sos')}
                  detail={t('notif_dnd_sos_d')}
                  titleLines={2}
                  onPress={() => void openChannel(SOUND_CHANNEL_ID.sos)}
                />
                <SafetyListRow
                  icon="fall"
                  tone="warn"
                  title={t('notif_dnd_fall')}
                  detail={t('notif_dnd_fall_d')}
                  titleLines={2}
                  onPress={() => void openChannel(SOUND_CHANNEL_ID.fall)}
                />
                <SafetyListRow
                  icon="dnd"
                  tone="navy"
                  title={t('notif_dnd_other')}
                  detail={t('channel_open')}
                  titleLines={2}
                  onPress={() => void openChannel(CHANNEL_ID.urgent)}
                />
              </>
            ) : (
              <SafetyListRow
                first
                icon="dnd"
                tone="navy"
                title={t('notif_dnd_title')}
                detail={t('channel_open')}
                titleLines={2}
                onPress={() => void openChannelSettings(CHANNEL_ID.urgent)}
              />
            )}
            {Platform.OS === 'android' ? (
              <SafetyListRow
                icon="power"
                tone="navy"
                title={t('battery_setup')}
                detail={t('battery_open')}
                titleLines={2}
                onPress={() => void openBatteryOptimisation()}
              />
            ) : null}
            {Platform.OS === 'android' && isXiaomi() ? (
              <SafetyListRow
                icon="gear"
                tone="navy"
                title={t('autostart_open')}
                titleLines={2}
                onPress={() => void openAutostart()}
              />
            ) : null}
          </SafetyCard>
          {Platform.OS === 'android' && isXiaomi() ? (
            <Txt variant="caption" muted style={styles.footnote}>{t('xiaomi_steps')}</Txt>
          ) : null}
        </View>
      </SafetyScreen>
    );
  }

  return (
    <Screen header={<TopBar title={t('notif_settings')} />}>
      <Txt variant="caption" muted>{t('notification_scope_note')}</Txt>
      <GroupCard title={t('g_alert_health')}>
        <Row first className="flex-col items-stretch gap-1">
          <Txt>{health.lastCheck ? t('last_check', { ago: ago(t, health.lastCheck) }) : t('never_checked')}</Txt>
          {health.lastError ? <StatusLine text={t('last_error', { e: health.lastError })} tone="warn" /> : null}
          <Button label={t('check_now')} onPress={() => void checkNow()} busy={checking} className="mt-2" />
        </Row>
        <Row>
          <View className="flex-1">
            <Txt weight="semibold">{t('notif_perm')}</Txt>
            <StatusLine text={permText} tone={health.perm === 'granted' ? 'ok' : 'warn'} />
          </View>
          {health.perm === 'granted' ? null : health.perm === 'denied' ? (
            <Button label={t('open_settings')} onPress={() => void openNotificationSettings()} />
          ) : (
            <Button label={t('turn_on')} variant="primary" onPress={() => void requestPermission(tr).then(health.refresh)} />
          )}
        </Row>
        <Row className="flex-col items-stretch gap-2">
          <Button label={t('test_notif')} onPress={() => void testNotification()} />
          <Button label={t('channel_open')} variant="ghost" onPress={() => void openChannelSettings(CHANNEL_ID.urgent)} />
        </Row>
        {Platform.OS === 'android' ? (
          <Row className="flex-col items-stretch gap-2">
            <Txt weight="semibold">{t('battery_setup')}</Txt>
            <Txt muted className="text-[14px]">
              {t('battery_setup_d')}
            </Txt>
            <Button label={t('battery_open')} onPress={() => void openBatteryOptimisation()} />
            {isXiaomi() ? (
              <>
                <Button label={t('autostart_open')} onPress={() => void openAutostart()} />
                <Txt muted className="text-[14px]">
                  {t('xiaomi_steps')}
                </Txt>
              </>
            ) : null}
          </Row>
        ) : null}
        <Row>
          <View className="flex-1">
            <Txt weight="semibold">{t('push_label')}</Txt>
            <StatusLine text={pushText} tone={push?.status === 'on' ? 'ok' : 'muted'} />
          </View>
        </Row>
      </GroupCard>

      <GroupCard title={t('g_alerts')} note={t('alerts_note')}>
        {FAMILY_TYPES.map(({ type, icon, key }, i) => (
          <SwitchRow key={type} first={i === 0} icon={icon} tone={type === 'sos' || type === 'fall' ? 'danger' : type === 'other' ? 'info' : 'warn'} label={t(key)} value={prefs[type]} onChange={on => update({ [type]: on })} />
        ))}
        <SwitchRow icon="portable-wifi-off" tone="neutral" label={t('al_offline')} detail={t('al_offline_d')} value={prefs.offline} onChange={on => update({ offline: on })} />
        {prefs.offline ? (
          <Row className="flex-col items-stretch gap-2">
            <Txt weight="semibold">{t('offline_after')}</Txt>
            <Segmented<number>
              label={t('offline_after')}
              value={prefs.offlineMinutes}
              onChange={m => update({ offlineMinutes: m })}
              options={OFFLINE_PRESETS.map(m => ({ value: m, label: m < 60 ? t('min_n', { n: m }) : t('h_n', { n: m / 60 }) }))}
            />
          </Row>
        ) : null}
      </GroupCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  statusRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowTitle: { fontSize: 14.5, lineHeight: 19 },
  healthFooter: {
    padding: 14,
    gap: 10,
  },
  btnPair: { flexDirection: 'row', gap: 10 },
  offlineBlock: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  footnote: { marginTop: 8, paddingHorizontal: 2 },
});
