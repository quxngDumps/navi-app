// Navi Safety: devices that reported in after their server SMS and belong to nobody yet. Tap one to give it to a person.
// Add-by-ID only waits for the ID to report; the app never texts or commands a device.
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AssignDeviceSheet } from '@/components/AssignDeviceSheet';
import { DeviceLoadState, QueryRecovery } from '@/components/QueryRecovery';
import { PhIcon } from '@/components/safety/PhIcon';
import {
  SafetyCard,
  SafetyScreen,
  SafetyGlyph,
  SafetySectionLabel,
  SafetyStackHeader,
  SafetySymbolBox,
} from '@/components/safety/SafetyChrome';
import { SetupInput } from '@/components/safety/SetupParts';
import { StateView } from '@/components/safety/StateView';
import { Banner, Txt } from '@/components/ui';
import { useDevices, useWaitingDevices } from '@/hooks/queries';
import { needsSetup } from '@/lib/deviceSetup';
import { ago } from '@/lib/format';
import { useAccount } from '@/session/session';
import { TOUCH, useTheme } from '@/theme';

const ID = /^\d{15}$/;
const HAIR = StyleSheet.hairlineWidth;

export default function NewDevices() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const unassigned = useWaitingDevices();
  const { canConfigure, canSetupDevices, canWrite } = useAccount();
  const all = useDevices();
  const [pick, setPick] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const typed = code.replace(/\s+/g, '');
  const bad = typed.length > 0 && !ID.test(typed);
  const found = ID.test(typed) ? (unassigned.data ?? []).find(d => d.id === typed) : undefined;
  // An ID that already has a holder is not new: say so by showing it as known instead of waiting forever.
  const known = ID.test(typed) && !found ? (all.data ?? []).some(d => d.id === typed) : false;
  const rows = unassigned.data ?? [];
  // A device the server has not had the wizard run for goes through it (platform admin); the rest are handed to a person.
  const open = (id: string) => {
    void Promise.resolve(Haptics.selectionAsync()).catch(() => undefined);
    const d = rows.find(x => x.id === id);
    if (canSetupDevices && d && needsSetup(d)) router.push({ pathname: '/device-setup', params: { device: id } });
    else setPick(id);
  };

  if (!canWrite) {
    return (
      <SafetyScreen header={<SafetyStackHeader title={t('new_devices_title')} />}>
        <StateView icon="lock" title={t('new_devices_title')} text={t('settings_not_allowed')} />
      </SafetyScreen>
    );
  }

  return (
    <SafetyScreen
      refreshing={unassigned.isRefetching}
      onRefresh={() => void unassigned.refetch()}
      header={<SafetyStackHeader title={t('new_devices_title')} />}
    >
      {unassigned.isLoading ? <DeviceLoadState loading error={null} retry={() => void unassigned.refetch()} busy /> : null}
      {unassigned.isError ? (
        <QueryRecovery error={unassigned.error} retry={() => void unassigned.refetch()} busy={unassigned.isFetching} />
      ) : null}

      <Banner tone="info" text={t('new_devices_note')} />

      {canConfigure ? (
        <SafetyCard>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('ble_srv_title')}
            onPress={() => {
              void Promise.resolve(Haptics.selectionAsync()).catch(() => undefined);
              router.push('/ble-server');
            }}
            className="active:opacity-75"
            style={styles.row}
          >
            <SafetySymbolBox icon="bluetooth" tone="navy" size={38} />
            <View style={styles.flex}>
              <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 15 }}>
                {t('ble_srv_title')}
              </Txt>
              <Txt variant="caption" numberOfLines={1} style={{ color: c.text2 }}>
                {t('ble_srv_row_d')}
              </Txt>
            </View>
            <PhIcon name="next" size={16} color={c.text2} />
          </Pressable>
        </SafetyCard>
      ) : null}

      <SafetyCard padding={16} style={styles.cardBody}>
        <Txt weight="semibold" accessibilityRole="header" style={{ color: c.title, fontSize: 15 }}>
          {t('add_by_id')}
        </Txt>
        <View style={styles.fieldWrap}>
          <SetupInput
            label={t('add_id_label')}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            maxLength={20}
            clearable
            clearLabel={t('safety_clear_filters')}
            error={bad ? t('add_id_bad') : null}
          />
          {!bad ? (
            <Txt variant="caption" style={{ color: c.text2 }}>
              {t('add_id_help')}
            </Txt>
          ) : null}
        </View>
        {ID.test(typed) ? (
          found ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => open(found.id)}
              className="active:opacity-75"
              style={[styles.found, { backgroundColor: c.accentWeak, borderColor: c.border }]}
            >
              <PhIcon name="check" size={18} color={c.accent} />
              <Txt weight="semibold" style={[styles.flex, { color: c.title, fontSize: 14 }]}>
                {t('add_id_found')}
              </Txt>
              <PhIcon name="next" size={16} color={c.text2} />
            </Pressable>
          ) : known ? (
            <Txt variant="caption" style={{ color: c.text2 }}>
              {t('assign_done')}
            </Txt>
          ) : (
            <Txt variant="caption" style={{ color: c.text2 }} accessibilityLiveRegion="polite">
              {t('add_id_waiting')}
            </Txt>
          )
        ) : null}
      </SafetyCard>

      {rows.length ? (
        <View>
          <SafetySectionLabel label={`${t('new_devices_title')} (${rows.length})`} />
          <SafetyCard>
            {rows.map((d, idx) => {
              const lowBat = d.battery !== null && d.battery <= 20;
              return (
                <Pressable
                  key={d.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('device_tail', { tail: d.id.slice(-4) })}, ${ago(t, d.last_seen)}`}
                  onPress={() => open(d.id)}
                  className="active:opacity-75"
                  style={[styles.row, idx > 0 && { borderTopWidth: HAIR, borderTopColor: c.border }]}
                >
                  <SafetyGlyph icon="watch" tone={needsSetup(d) ? 'navy' : 'neutral'} width={32} size={24} />
                  <View style={styles.flex}>
                    <Txt weight="semibold" numberOfLines={1} style={[styles.numerals, { color: c.title, fontSize: 15 }]}>
                      {t('device_tail', { tail: d.id.slice(-4) })}
                    </Txt>
                    <Txt variant="caption" numberOfLines={1} style={[styles.numerals, { color: lowBat ? c.warn : c.text2 }]}>
                      {ago(t, d.last_seen)}
                      {d.battery !== null ? `, ${d.battery}%` : ''}
                    </Txt>
                  </View>
                  <PhIcon name="next" size={16} color={c.text2} />
                </Pressable>
              );
            })}
          </SafetyCard>
        </View>
      ) : unassigned.isLoading || unassigned.isError ? null : (
        <StateView icon="watch" title={t('new_devices_empty')} />
      )}

      <AssignDeviceSheet device={pick} onClose={() => setPick(null)} />
    </SafetyScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  numerals: { fontVariant: ['tabular-nums'] },
  cardBody: { gap: 12 },
  fieldWrap: { gap: 6 },
  row: {
    minHeight: TOUCH + 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  found: {
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderCurve: 'continuous',
  },
});
