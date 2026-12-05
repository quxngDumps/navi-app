// Device settings: Find Device action at the top, followed by categorized icon tiles.
import { router, useLocalSearchParams, type Href } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Alert, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useDeviceSettings } from '@/hooks/queries';
import { errorMessage } from '@/lib/format';
import { useApi } from '@/session/session';
import { FormBox, Page, T } from '@/smart/kit';
import { SHAPE, useM3 } from '@/smart/m3';
import { notify, useDeviceActions } from '@/smart/save';
import { SmartIcon } from '@/smart/SmartIcon';
import { TileGrid } from '@/smart/TileGrid';
import { useSmartFamily } from '@/smart/hooks';
import { BLE_TILES } from '@/smart/ble/readouts';
import { tilesFor } from '@/smart/tiles';

export default function SmartSettingsGrid() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith('vi');
  const { c } = useM3();
  const api = useApi();
  const family = useSmartFamily(id);
  const actions = useDeviceActions(id);
  // Warm settings cache while viewing the grid so opening any tile is instant.
  const settingsQ = useDeviceSettings(id);
  const loadedSettings = settingsQ.data?.settings;
  // Network settings are kept off the server on purpose (a wrong APN or server address strands the device); say where they are.
  const note = (key: string, soon: boolean) =>
    soon ? t(key === 'internet' ? 'sm_tile_internet_ble' : BLE_TILES.has(key as never) ? 'sm_tile_ble' : 'sm_tile_na') : null;

  const confirmPowerAction = (kind: 'reboot' | 'shutdown') => {
    const title =
      kind === 'reboot'
        ? isVi ? 'Khởi động lại thiết bị?' : 'Restart device?'
        : isVi ? 'Tắt nguồn thiết bị?' : 'Shut down device?';
    const confirmLabel =
      kind === 'reboot'
        ? isVi ? 'Khởi động lại' : 'Restart'
        : isVi ? 'Tắt nguồn' : 'Shut down';
    Alert.alert(title, undefined, [
      { text: t('cancel'), style: 'cancel' },
      {
        text: confirmLabel,
        style: 'destructive',
        onPress: () => {
          void api
            .command(id, kind, {})
            .then(res => notify(res.queued ? t('sm_saved_queued') : t('sm_saved_now')))
            .catch(e => notify(errorMessage(t, e)));
        },
      },
    ]);
  };

  return (
    <Page title={t('sm_device_settings')}>
      <FormBox>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('sm_tile_find')}
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
            void actions.find();
          }}
          className="active:opacity-80"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            backgroundColor: c.primary,
            borderRadius: SHAPE.lg,
            paddingHorizontal: 16,
            paddingVertical: 14,
          }}
        >
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: 'rgba(255,255,255,0.18)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <SmartIcon name="find" size={22} color={c.onPrimary} filled />
          </View>
          <View style={{ flex: 1 }}>
            <T variant="titleMedium" color={c.onPrimary}>{t('sm_tile_find')}</T>
            <T variant="bodySmall" color={c.onPrimary} style={{ opacity: 0.85 }}>{t('sm_bt_find_hint')}</T>
          </View>
          <SmartIcon name="chevronRight" size={20} color={c.onPrimary} />
        </Pressable>

        <TileGrid
          tilesIn={section =>
            tilesFor(section, family).filter(tile => {
              if (!loadedSettings) return true;
              if (tile.key === 'spo2' && !loadedSettings.spo2) return false;
              if (tile.key === 'heartRate' && !loadedSettings.heart_rate) return false;
              return true;
            })
          }
          dimmedNote={tile => note(tile.key, tile.state === 'soon')}
          onOpen={tile => {
            if (tile.key === 'beacon') {
              router.push(`/device-beacons?id=${encodeURIComponent(id)}` as Href);
              return;
            }
            if (tile.key === 'homeWifi') {
              router.push(`/device-wifi?id=${encodeURIComponent(id)}` as Href);
              return;
            }
            if (tile.key === 'reboot' || tile.key === 'shutdown') {
              confirmPowerAction(tile.key);
              return;
            }
            if (tile.state === 'soon') {
              notify(note(tile.key, true)!);
              return;
            }
            router.push({ pathname: '/smart/device/[id]/settings/[key]', params: { id, key: tile.key } });
          }}
        />
      </FormBox>
    </Page>
  );
}
