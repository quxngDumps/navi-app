// The device page: the map on top, then who and where, Call and Locate, quick settings and the device's sections.
// Single Locate asks the device for a fresh fix; Continue Locate starts its own continuous reporting.
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Device } from '@/api/schemas';
import { useDevice, useDeviceSettings, usePlaceName } from '@/hooks/queries';
import { ago } from '@/lib/format';
import { fmtDate, fmtLatLon, fmtTime, signalQuality, signalType } from '@/smart/format';
import { deviceTitle, useSmartDevice } from '@/smart/hooks';
import type { IconName } from '@/smart/icons';
import { ActionBtn, goBack, Group, Header, IconBtn, Message, Meta, OptionSheet, Pin, Row, T } from '@/smart/kit';
import { SHAPE, useM3 } from '@/smart/m3';
import { HealthStats } from '@/smart/HealthStats';
import { QuickSettings } from '@/smart/QuickSettings';
import { callNumber, useDeviceActions } from '@/smart/save';
import { SmartIcon } from '@/smart/SmartIcon';
import { SmartMap } from '@/smart/SmartMap';

/** The full details, opened by tapping the pin. */
function Callout({ device, mode, quality, address }: { device: Device; mode: number | null; quality: number | null | undefined; address: string | null }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const p = device.position;
  const lines: [string, string][] = [
    [t('sm_ci_date'), fmtDate(p?.ts)],
    [t('sm_ci_time'), fmtTime(p?.ts)],
    [t('sm_ci_latlon'), fmtLatLon(p)],
    [t('sm_ci_signal'), signalType(t, p)],
    [t('sm_ci_quality'), signalQuality(quality)],
    [t('sm_ci_mode'), mode ? t('sm_mode_n', { n: mode }) : '—'],
    [t('sm_ci_address'), address ?? '—'],
  ];
  return (
    <View style={{ width: 280, backgroundColor: c.surfaceContainerHigh, borderRadius: SHAPE.md, paddingHorizontal: 14, paddingVertical: 10, elevation: 3, shadowColor: c.shadow, shadowOpacity: 0.2, shadowRadius: 4, marginBottom: 10 }}>
      {lines.map(([k, v]) => <T key={k} variant="bodySmall" accessibilityLabel={`${k}: ${v}`}>{`${k}: ${v}`}</T>)}
    </View>
  );
}

function DevicePage({ device }: { device: Device }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { c } = useM3();
  const id = device.id;
  const actions = useDeviceActions(id);
  const detail = useDevice(id);
  const settings = useDeviceSettings(id);
  const p = device.position;
  const place = usePlaceName(p);
  const [sheet, setSheet] = useState(false);
  const [open, setOpen] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const name = deviceTitle(device);
  const call = () => callNumber(t, device.phone);
  const sections: { icon: IconName; label: string; onPress: () => void }[] = [
    { icon: 'history', label: t('sm_history'), onPress: () => router.push({ pathname: '/smart/device/[id]/history', params: { id } }) },
    { icon: 'geofence', label: t('sm_geofence'), onPress: () => router.push({ pathname: '/smart/device/[id]/geofence', params: { id } }) },
    { icon: 'alerts', label: t('sm_alerts'), onPress: () => router.push({ pathname: '/smart/device/[id]/alerts', params: { id } }) },
    { icon: 'settings', label: t('sm_settings_short'), onPress: () => router.push({ pathname: '/smart/device/[id]/settings', params: { id } }) },
  ];
  const people: { icon: IconName; label: string; onPress: () => void }[] = [
    { icon: 'heartRate', label: t('sm_health'), onPress: () => router.push({ pathname: '/smart/device/[id]/health', params: { id } }) },
    { icon: 'user', label: t('sm_profile'), onPress: () => router.push({ pathname: '/smart/device/[id]/profile', params: { id } }) },
  ];
  const low = device.battery !== null && device.battery < 20;
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <StatusBar style="dark" />
      <View style={{ flex: 1, minHeight: 200 }}>
        {p ? (
          <SmartMap lon={p.lon!} lat={p.lat!} satellite={satellite} label={t('sm_map_label', { name })}>
            <View style={{ alignItems: 'center' }}>
              {open ? <Callout device={device} mode={settings.data?.settings.report?.mode ?? null} quality={detail.data?.last_report?.gsm} address={place} /> : null}
              <Pressable onPress={() => setOpen(o => !o)} accessibilityRole="button" accessibilityLabel={name}>
                <Pin online={device.online} size={32} />
              </Pressable>
            </View>
          </SmartMap>
        ) : (
          <View style={{ flex: 1, backgroundColor: c.surfaceContainer, justifyContent: 'center' }}>
            <Message>{t('sm_no_position')}</Message>
          </View>
        )}
        {/* Keeps the status bar readable over the map. */}
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: insets.top, backgroundColor: c.surface, opacity: 0.85 }} />
        <View style={{ position: 'absolute', left: 12, top: insets.top + 8 }}>
          <IconBtn icon="back" label={t('back')} onPress={goBack} color={c.title} solid />
        </View>
        {p ? (
          <View style={{ position: 'absolute', right: 12, bottom: 36 }}>
            <IconBtn icon="satellite" label={t('sm_satellite')} onPress={() => setSatellite(x => !x)} color={satellite ? c.onPrimary : c.title} solid={!satellite} tonal={false} />
          </View>
        ) : null}
      </View>
      <ScrollView
        style={{ flexGrow: 0, maxHeight: height * 0.66, marginTop: -24, backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24 }}
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 24, gap: 14 }}
      >
        <View style={{ gap: 2 }}>
          <T variant="titleLarge" accessibilityRole="header" numberOfLines={2}>{name}</T>
          {place ? <Meta icon="pin" text={place} color={c.onSurface} size="bodyLarge" /> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 }}>
            <Meta icon={device.online ? 'clock' : 'offline'} text={device.online ? ago(t, p?.ts ?? device.last_seen) : t('sm_hub_last_report', { ago: ago(t, device.last_seen) })} size="bodyMedium" />
            {device.battery !== null ? <Meta icon={low ? 'batteryLow' : 'batteryMedium'} text={`${device.battery}%`} color={low ? c.warn : undefined} size="bodyMedium" /> : null}
          </View>
        </View>
        <HealthStats device={device} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <ActionBtn icon="phone" label={t('sm_call_now')} onPress={call} primary />
          <ActionBtn icon="locate" label={t('sm_locate')} onPress={() => setSheet(true)} busy={actions.busy} />
        </View>
        <QuickSettings id={id} />
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {sections.map(s => (
            <TouchableRipple
              key={s.label}
              borderless
              onPress={s.onPress}
              accessibilityRole="button"
              accessibilityLabel={s.label}
              style={{ flex: 1, minHeight: 68, borderRadius: SHAPE.md, backgroundColor: c.surfaceContainerLow, justifyContent: 'center' }}
            >
              <View style={{ alignItems: 'center', gap: 4, paddingVertical: 8 }}>
                <SmartIcon name={s.icon} size={24} color={c.title} />
                <T variant="labelMedium" color={c.title} numberOfLines={1}>{s.label}</T>
              </View>
            </TouchableRipple>
          ))}
        </View>
        <Group>
          {people.map(r => (
            <Row key={r.label} minHeight={56} onPress={r.onPress} label={r.label}>
              <SmartIcon name={r.icon} size={24} color={c.title} />
              <T variant="bodyLarge" style={{ flex: 1 }}>{r.label}</T>
              <SmartIcon name="chevronRight" size={20} color={c.onSurfaceVariant} />
            </Row>
          ))}
        </Group>
      </ScrollView>
      <OptionSheet
        visible={sheet}
        onClose={() => setSheet(false)}
        options={[
          { label: t('sm_single_locate'), icon: 'locate', onPress: () => void actions.single() },
          { label: t('sm_continue_locate'), icon: 'continueLocate', onPress: () => void actions.continuous() },
        ]}
      />
    </View>
  );
}

export default function SmartDevice() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { c } = useM3();
  const { device, isPending } = useSmartDevice(id);
  if (device) return <DevicePage device={device} />;
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header />
      <Message>{isPending ? t('loading') : t('sm_device_missing')}</Message>
    </View>
  );
}
