// The full-screen alert: red only while nobody is handling it. It reads the same incident rules as the rest of the app.
import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAlarms, useDevice, usePlaceName } from '@/hooks/queries';
import { useAlertTitle } from '@/hooks/useAlertTitle';
import { useIncidents } from '@/hooks/useIncidents';
import { kindText, splitKinds } from '@/lib/alarms';
import { alertItems } from '@/lib/alertList';
import { formatTime } from '@/lib/format';
import { endOf, signalOf } from '@/lib/status';
import { directionsUrl } from '@/platform/system';
import { deviceTitle, useSmartDevice } from '@/smart/hooks';
import { ActionBtn, goBack, Group, IconBtn, LinkText, Message, Meta, Pin, Row, T } from '@/smart/kit';
import { SHAPE, useM3 } from '@/smart/m3';
import { callNumber } from '@/smart/save';
import { SmartIcon } from '@/smart/SmartIcon';
import { SmartMap } from '@/smart/SmartMap';
import { markFalseAlarm, markHandled } from '@/state/profiles';

const WHITE = '#FFFFFF';

export default function SmartAlert() {
  const { id, alarm: alarmId } = useLocalSearchParams<{ id: string; alarm: string }>();
  const { t } = useTranslation();
  const { c, dark } = useM3();
  const insets = useSafeAreaInsets();
  const { device } = useSmartDevice(id);
  const detail = useDevice(id);
  const alarms = useAlarms(id);
  const lifecycle = useIncidents(alarms.data ?? []);
  const title = useAlertTitle();
  const incident = lifecycle.find(i => i.id === alarmId && i.device === id);
  const alarm = alarms.data?.find(a => a.id === alarmId);
  const item = alarm ? alertItems([alarm], [], id)[0] : undefined;
  const urgent = incident?.state === 'open';
  const handled = incident?.state === 'acknowledged';
  const ended = alarm ? endOf(alarm, alarms.data ?? []) : undefined;
  const fg = urgent ? WHITE : c.onSurface;
  const heading = urgent ? WHITE : c.title;
  const name = device ? deviceTitle(device) : t('sos_title');
  // Where the alarm happened if the device had a fix then, otherwise its newest known position.
  const atAlarm = alarm?.lat != null && alarm.lon != null;
  const lat = atAlarm ? alarm.lat! : device?.position?.lat ?? null;
  const lon = atAlarm ? alarm.lon! : device?.position?.lon ?? null;
  const hasFix = lat !== null && lon !== null;
  const place = usePlaceName(hasFix ? { lat, lon, address: atAlarm ? null : device?.position?.address } : null);
  const loading = alarms.isPending || detail.isPending;
  return (
    <View style={{ flex: 1, backgroundColor: urgent ? c.urgent : c.surface }}>
      <StatusBar style={urgent || dark ? 'light' : 'dark'} />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 4, paddingBottom: insets.bottom + 24, paddingHorizontal: 16, gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: -4 }}>
          <IconBtn icon="back" label={t('back')} onPress={goBack} color={heading} />
          <T variant="titleLarge" color={heading} accessibilityRole="header" style={{ flex: 1 }}>{t('sos_title')}</T>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 64, height: 64, borderRadius: SHAPE.lg, backgroundColor: urgent ? WHITE : c.primaryContainer, alignItems: 'center', justifyContent: 'center' }}>
            <SmartIcon name={urgent ? 'warning' : handled ? 'handling' : 'welfare'} size={36} color={urgent ? c.urgent : c.title} filled />
          </View>
          <View style={{ flex: 1 }}>
            <T variant="headlineSmall" color={heading}>{item ? title(item, name) : name}</T>
            <T variant="bodyLarge" color={fg}>{formatTime(alarm?.ts)}</T>
          </View>
        </View>

        {!item ? <Group><Message>{loading ? t('loading') : t('sos_unavailable')}</Message></Group> : null}
        {ended ? <Group><Row><T variant="bodyLarge" style={{ flex: 1 }}>{t('sos_ended', { time: formatTime(ended.ts), what: splitKinds(ended.kind).map(k => kindText(t, k)).join(', ') })}</T></Row></Group> : null}
        {incident ? (
          <View style={{ gap: 4 }}>
            <View style={{ alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 4, borderRadius: SHAPE.full, backgroundColor: urgent ? WHITE : c.primaryContainer }}>
              <T variant="labelLarge" color={urgent ? c.urgent : c.title}>{t(`incident_${incident.state}`)}</T>
            </View>
            {incident.closedReason === 'expired' ? <T variant="bodySmall" color={fg}>{t(alarm?.historical ? 'incident_historical' : 'incident_expired')}</T> : null}
          </View>
        ) : null}

        {hasFix ? (
          <View style={{ height: 200, borderRadius: SHAPE.lg, overflow: 'hidden' }}>
            <SmartMap lon={lon} lat={lat} satellite={false} label={t('sm_map_label', { name })}>
              <Pin online={device?.online ?? false} size={32} />
            </SmartMap>
          </View>
        ) : null}

        <Group>
          <Row>
            <SmartIcon name="pin" size={22} color={c.title} />
            <T variant="bodyLarge" style={{ flex: 1 }} selectable>{place ?? (hasFix ? `${lat.toFixed(5)}, ${lon.toFixed(5)}` : t('sm_no_position'))}</T>
          </Row>
          {device ? (
            <Row>
              <Meta icon="batteryMedium" text={device.battery === null ? '—' : `${device.battery}%`} size="bodyMedium" />
              <Meta icon="beacon" text={t(`signal_${signalOf(detail.data)}`)} size="bodyMedium" />
            </Row>
          ) : null}
        </Group>

        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row' }}>
            <ActionBtn icon="phone" label={t('sm_call_now')} onPress={() => callNumber(t, device?.phone)} primary urgent={urgent} />
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <ActionBtn icon="siren" label={t('call_115')} onPress={() => void Linking.openURL('tel:115')} urgent={urgent} />
            <ActionBtn icon="directions" label={t('directions')} disabled={!hasFix} onPress={() => { if (hasFix) void Linking.openURL(directionsUrl(lat, lon)); }} urgent={urgent} />
          </View>
          {incident && (urgent || handled) ? (
            <View style={{ flexDirection: 'row' }}>
              <ActionBtn icon={handled ? 'check' : 'handling'} label={t(handled ? 'handling_marked' : 'handling')} disabled={handled} onPress={() => markHandled(alarmId)} urgent={urgent} />
            </View>
          ) : null}
        </View>

        {incident && (urgent || handled) ? (
          urgent ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('incident_false_alarm')} onPress={() => markFalseAlarm(alarmId)} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
              <T variant="titleSmall" color={WHITE} style={{ textDecorationLine: 'underline' }}>{t('incident_false_alarm')}</T>
            </Pressable>
          ) : <LinkText label={t('incident_false_alarm')} onPress={() => markFalseAlarm(alarmId)} />
        ) : null}
        <T variant="bodySmall" color={fg} style={{ textAlign: 'center' }}>{t('handling_note')}</T>
      </ScrollView>
    </View>
  );
}
