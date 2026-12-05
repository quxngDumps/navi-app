// One device connected over Bluetooth: its status, then the same settings grid as the server settings. A tile opens when the
// device can show it (or, for the fall alarm and ringtone, change it); the rest are grey.
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { bleSupportFor, hasFullBle } from '@/smart/ble/readouts';
import { useLink } from '@/smart/ble/LinkContext';
import { FormBox, Meta, NoteText, Page, SaveButton, T } from '@/smart/kit';
import { useM3 } from '@/smart/m3';
import { notify } from '@/smart/save';
import { SmartIcon } from '@/smart/SmartIcon';
import { TileGrid } from '@/smart/TileGrid';
import { tilesIn } from '@/smart/tiles';

export default function SmartBluetoothDevice() {
  const { id, name, deviceId } = useLocalSearchParams<{ id: string; name?: string; deviceId?: string }>();
  const { t } = useTranslation();
  const { c } = useM3();
  const link = useLink();
  const connected = link.state === 'connected';
  const connecting = link.state === 'connecting';
  const label = connecting ? t('sm_bl_connecting') : connected ? t('sm_bl_connected') : t('sm_bl_failed');
  const trouble = link.state === 'denied' ? t('sm_bl_denied') : link.state === 'off' ? t('sm_bl_off') : null;
  const tone = connected ? c.positive : connecting ? c.onSurfaceVariant : c.error;
  return (
    <Page title={name ?? t('sm_peripherals')}>
      <FormBox>
        <View accessibilityRole="text" accessibilityLabel={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: c.surfaceContainer }}>
          {connecting ? <ActivityIndicator size="small" color={c.primary} /> : <SmartIcon name={connected ? 'check' : 'warning'} size={16} color={tone} />}
          <T variant="labelLarge" color={tone}>{label}</T>
        </View>
        {trouble ? <NoteText><T variant="bodySmall" color={c.error}>{trouble}</T></NoteText> : null}
        {link.state === 'failed' ? (
          <View style={{ gap: 8 }}>
            {link.problem ? <NoteText><T variant="bodySmall" color={c.onSurfaceVariant}>{link.problem}</T></NoteText> : null}
            <SaveButton label={t('sm_bl_retry')} onPress={link.retry} />
          </View>
        ) : null}
        {connected ? (
          <>
            <TileGrid
              tilesIn={tilesIn}
              dimmedNote={tile => (bleSupportFor(tile.key) ? null : t('sm_tile_bt_na'))}
              onOpen={tile => {
                if (tile.key === 'beacon') {
                  router.push(`/device-beacons?id=${encodeURIComponent(deviceId || id)}` as Href);
                  return;
                }
                if (tile.key === 'homeWifi') {
                  router.push(`/device-wifi?id=${encodeURIComponent(deviceId || id)}` as Href);
                  return;
                }
                if (bleSupportFor(tile.key)) {
                  router.push({ pathname: '/smart/bluetooth/[id]/[key]', params: { id, key: tile.key, name } });
                } else {
                  notify(t('sm_tile_bt_na'));
                }
              }}
            />
            {!hasFullBle() ? <Meta icon="info" text={t('sm_bt_grid_hint')} size="bodyMedium" /> : null}
            <NoteText>{t('sm_bl_hint')}</NoteText>
          </>
        ) : null}
      </FormBox>
    </Page>
  );
}
