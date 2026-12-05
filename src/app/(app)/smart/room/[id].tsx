// A room sensor (AeroSense radar) in the Smart kit: is anyone in the room, when it last reported, and what it raised.
// It has no position, battery, Locate or Find, so it never opens the device page. Read-only on purpose: radar settings
// are not sent from this app yet.
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useAlarms, useDeviceSettings } from '@/hooks/queries';
import { ago } from '@/lib/format';
import { kindText, splitKinds } from '@/lib/alarms';
import { deviceTitle, useSmartDevice } from '@/smart/hooks';
import { FormBox, Group, Message, NoData, Page, Round, Row, T } from '@/smart/kit';
import { useM3 } from '@/smart/m3';
import { SmartIcon } from '@/smart/SmartIcon';

export default function SmartRoom() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { c } = useM3();
  const { device, isPending } = useSmartDevice(id);
  const settings = useDeviceSettings(id);
  const alarms = useAlarms(id);
  if (!device) return <Page title={t('sm_room')}><Message>{isPending ? t('loading') : t('sm_device_missing')}</Message></Page>;
  const presence = settings.data?.live?.presence ?? null;
  const present = presence ? presence.present : null;
  const recent = (alarms.data ?? []).filter(a => a.device === id).slice(0, 5);
  const firmware = device.firmware;
  return (
    <Page title={deviceTitle(device)} refreshing={settings.isRefetching} onRefresh={() => { void settings.refetch(); void alarms.refetch(); }}>
      <FormBox>
        <Group>
          <Row minHeight={72} label={`${t('sm_room_presence')}: ${t(present === null ? 'radar_presence_unknown' : present ? 'radar_present' : 'radar_empty')}`}>
            <Round icon="user" size={44} iconSize={24} dim={!device.online} />
            <View style={{ flex: 1 }}>
              <T variant="titleMedium">{t(present === null ? 'radar_presence_unknown' : present ? 'radar_present' : 'radar_empty')}</T>
              <T variant="bodySmall" color={c.onSurfaceVariant}>{t('sm_room_presence')}</T>
            </View>
          </Row>
          <Row minHeight={56} label={`${t('sm_room_last')}: ${ago(t, device.last_seen)}`}>
            <SmartIcon name={device.online ? 'clock' : 'offline'} size={22} color={c.onSurfaceVariant} />
            <T variant="bodyLarge" style={{ flex: 1 }}>{t('sm_room_last')}</T>
            <T variant="bodyMedium" color={c.onSurfaceVariant}>{ago(t, device.last_seen)}</T>
          </Row>
          {firmware ? (
            <Row minHeight={56} label={`${t('sm_room_firmware')}: ${firmware}`}>
              <SmartIcon name="info" size={22} color={c.onSurfaceVariant} />
              <T variant="bodyLarge" style={{ flex: 1 }}>{t('sm_room_firmware')}</T>
              <T variant="bodyMedium" color={c.onSurfaceVariant}>{firmware}</T>
            </Row>
          ) : null}
        </Group>
        <T variant="titleMedium" accessibilityRole="header">{t('sm_room_alerts')}</T>
        {recent.length ? (
          <Group>
            {recent.map(a => (
              <Row key={a.id} minHeight={56} label={`${splitKinds(a.kind).map(k => kindText(t, k)).join(', ')}, ${ago(t, a.ts)}`} onPress={() => router.push({ pathname: '/smart/device/[id]/alerts', params: { id } })}>
                <SmartIcon name="alerts" size={22} color={c.onSurfaceVariant} />
                <T variant="bodyLarge" style={{ flex: 1 }}>{splitKinds(a.kind).map(k => kindText(t, k)).join(', ')}</T>
                <T variant="bodySmall" color={c.onSurfaceVariant}>{ago(t, a.ts)}</T>
              </Row>
            ))}
          </Group>
        ) : <NoData text={t('sm_room_no_alerts')} />}
      </FormBox>
    </Page>
  );
}
