// My Devices: every EView device on the account. "+" opens Add device, which points a device at our server over Bluetooth.
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Device } from '@/api/schemas';
import { fmtDateTime } from '@/smart/format';
import { deviceTitle, smartFamily, useSmartDevices } from '@/smart/hooks';
import { HeaderAction, Message, NoData, Page, Round, Row, T } from '@/smart/kit';
import { useM3 } from '@/smart/m3';
import { SmartIcon } from '@/smart/SmartIcon';

function DeviceRow({ device }: { device: Device }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const on = device.online;
  const room = smartFamily(device) === 'radar';
  const low = device.battery !== null && device.battery <= 20;
  return (
    <Row minHeight={88} label={`${deviceTitle(device)}, ${on ? t('sm_online') : t('sm_offline')}${device.battery !== null ? `, ${device.battery}%` : ''}`} onPress={() => router.push(room ? { pathname: '/smart/room/[id]', params: { id: device.id } } : { pathname: '/smart/device/[id]', params: { id: device.id } })}>
      <Round icon={room ? 'user' : 'pin'} size={44} iconSize={24} dim={!on} />
      <View style={{ flex: 1 }}>
        <T variant="bodyLarge" numberOfLines={1}>{deviceTitle(device)}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T variant="bodyMedium" color={c.onSurfaceVariant}>{device.imei ?? device.id}</T>
          {on && device.battery !== null ? (
            <>
              <SmartIcon name={low ? 'batteryLow' : 'batteryFull'} size={16} color={low ? c.error : c.positive} />
              <T variant="bodySmall" color={low ? c.error : c.onSurfaceVariant}>{device.battery}%</T>
            </>
          ) : null}
        </View>
        <T variant="bodySmall" color={c.onSurfaceVariant}>{fmtDateTime(device.position?.ts ?? device.last_seen)}</T>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <T variant="labelMedium" color={on ? c.primary : c.onSurfaceVariant}>{on ? t('sm_online') : t('sm_offline')}</T>
        <SmartIcon name="chevronRight" size={20} color={c.onSurfaceVariant} />
      </View>
    </Row>
  );
}

export default function SmartDevices() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { list, isPending, error, refetch, isRefetching } = useSmartDevices();
  return (
    <Page title={t('sm_my_devices')} scroll={false} right={<HeaderAction icon="add" label={t('sm_add_device')} onPress={() => router.push('/smart/add-device')} />}>
      <FlashList
        data={list}
        keyExtractor={d => d.id}
        renderItem={({ item }) => <DeviceRow device={item} />}
        refreshing={isRefetching}
        onRefresh={() => void refetch()}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        ListEmptyComponent={error ? <Message>{t('sm_err_generic')}</Message> : isPending ? undefined : <NoData text={t('sm_no_data')} />}
      />
    </Page>
  );
}
