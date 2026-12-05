// A nearby device in a scan list: a ring button on the left (so you can tell which watch is which), then the device.
import { ActivityIndicator, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Nearby } from '@/smart/ble/useBleProbe';
import { IconBtn, Meta, Row, T } from '@/smart/kit';
import { useM3 } from '@/smart/m3';
import { SmartIcon } from '@/smart/SmartIcon';

export type NearbyRowProps = {
  device: Nearby;
  onOpen: () => void;
  /** The ring button only shows once the scan has finished. */
  showRing: boolean;
  /** The id of the device that is ringing now, if any. */
  ringing: string | null;
  onRing: () => void;
};

export function NearbyRow({ device, onOpen, showRing, ringing, onRing }: NearbyRowProps) {
  const { t } = useTranslation();
  const { c } = useM3();
  const mine = ringing === device.id;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: showRing ? 12 : 0 }}>
      {showRing ? (
        mine ? (
          <View accessibilityLabel={t('sm_ring_busy', { name: device.name })} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="small" color={c.primary} />
          </View>
        ) : (
          <IconBtn icon="find" tonal label={t('sm_ring_label', { name: device.name })} onPress={onRing} />
        )
      ) : null}
      <View style={{ flex: 1 }}>
        <Row minHeight={64} label={device.name} onPress={onOpen}>
          {showRing ? null : <SmartIcon name="bluetooth" size={24} color={c.title} />}
          <View style={{ flex: 1 }}>
            <T variant="titleMedium" numberOfLines={1}>{device.name}</T>
            <Meta icon="beacon" text={`${device.rssi} dBm`} />
          </View>
          <SmartIcon name="chevronRight" size={20} color={c.onSurfaceVariant} />
        </Row>
      </View>
    </View>
  );
}
