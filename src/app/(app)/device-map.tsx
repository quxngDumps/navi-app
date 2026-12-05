import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedSheetModal } from '@/components/AnimatedSheet';
import { Icon } from '@/components/parts';
import { WatchMap } from '@/components/WatchMap';
import { toast } from '@/components/Toast';
import { Txt } from '@/components/ui';
import { useDevice, useDevices, useDeviceSettings, usePlaceName } from '@/hooks/queries';
import { fetchPhoneCoords, formatCoords } from '@/lib/anchorUtils';
import { ago, errorMessage } from '@/lib/format';
import { signalOf } from '@/lib/status';
import { openUrl } from '@/platform/openUrl';
import { directionsUrl } from '@/platform/system';
import type { MapIntent } from '@/lib/locationMap';
import type { PhoneFix } from '@/lib/phoneLocation';
import { useAccount, useApi } from '@/session/session';
import { useDeviceActions } from '@/smart/save';
import { selectWatch } from '@/state/selection';
import { radius, useTheme } from '@/theme';

const DEFAULT_CENTER: [number, number] = [105.8542, 21.0285];

function shortSourceLabel(
  t: ReturnType<typeof useTranslation>['t'],
  pos: { source?: string | null; provider?: string | null } | null,
) {
  if (!pos) return null;
  if (pos.provider === 'beacon') return 'Navi Beacon';
  if (pos.provider === 'ble') return 'BLE';
  if (pos.provider === 'wifi-anchor' || pos.provider === 'home-wifi') return 'Navi Wi-Fi';
  if (pos.source === 'lbs') return 'LBS';
  return t('gps');
}

export default function DeviceMapScreen() {
  const { id: paramId } = useLocalSearchParams<{ id?: string }>();
  const { t } = useTranslation();
  const { c, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const api = useApi();
  const { canConfigure } = useAccount();

  const devicesQ = useDevices();
  const device = useMemo(() => {
    const list = devicesQ.data ?? [];
    if (paramId) return list.find(d => d.id === paramId) ?? list[0] ?? null;
    return list[0] ?? null;
  }, [devicesQ.data, paramId]);

  const id = device?.id ?? paramId ?? '';
  const deviceActions = useDeviceActions(id);
  const detailQ = useDevice(id, Boolean(id));
  const settingsQ = useDeviceSettings(id, Boolean(id));
  const pos = device?.position ?? detailQ.data?.position ?? null;
  const address = usePlaceName(pos);

  const [locateSheetOpen, setLocateSheetOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [phoneFix, setPhoneFix] = useState<PhoneFix | undefined>(undefined);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [intent, setIntent] = useState<MapIntent | undefined>(undefined);
  const intentSeqRef = useRef(0);

  const deviceLonLat = useMemo<[number, number] | null>(
    () => (pos?.lon != null && pos?.lat != null ? [pos.lon, pos.lat] : null),
    [pos],
  );

  const camera = useMemo(
    () => ({ center: deviceLonLat ?? DEFAULT_CENTER, zoom: deviceLonLat ? 16 : 12 }),
    [deviceLonLat],
  );

  const focusDevice = useCallback(() => {
    if (!deviceLonLat) return;
    intentSeqRef.current += 1;
    setIntent({ revision: intentSeqRef.current, frame: { center: deviceLonLat, zoom: 16 } });
  }, [deviceLonLat]);

  const focusPhone = useCallback(async () => {
    setPhoneBusy(true);
    const res = await fetchPhoneCoords();
    setPhoneBusy(false);
    if (!res.ok) {
      toast(res.reason === 'denied' ? t('anchor_gps_denied') : t('anchor_gps_failed'), true);
      return;
    }
    const coordinate: [number, number] = [res.coords.lon, res.coords.lat];
    setPhoneFix({
      coordinate,
      accuracy: res.coords.accuracy ?? 20,
      timestamp: Date.now(),
      approximate: false,
      simulated: false,
    });
    intentSeqRef.current += 1;
    setIntent({ revision: intentSeqRef.current, frame: { center: coordinate, zoom: 16 } });
  }, [t]);

  const runSingleLocate = useCallback(async () => {
    if (!id) return;
    setLocateSheetOpen(false);
    setLocating(true);
    try {
      await api.command(id, 'locate', {});
      toast(t('locating_sent'));
      void devicesQ.refetch();
      void detailQ.refetch();
    } catch (e) {
      toast(errorMessage(t, e), true);
    } finally {
      setLocating(false);
    }
  }, [api, detailQ, devicesQ, id, t]);

  const runContinuousLocate = useCallback(async () => {
    if (!id) return;
    setLocateSheetOpen(false);
    setLocating(true);
    try {
      await api.command(id, 'track', {});
      toast(t('locating_sent'));
    } catch (e) {
      toast(errorMessage(t, e), true);
    } finally {
      setLocating(false);
    }
  }, [api, id, t]);

  const openSection = (
    pathname:
      | '/smart/device/[id]/history'
      | '/smart/device/[id]/geofence'
      | '/smart/device/[id]/alerts'
      | '/smart/device/[id]/settings',
  ) => {
    if (!id) return;
    selectWatch(id);
    router.push({ pathname, params: { id } });
  };

  const title = device?.name || device?.imei || t('sm_my_devices');
  const online = Boolean(device?.online);
  const battery = device?.battery ?? null;
  const lowBat = battery !== null && battery <= 20;
  // Mobile signal from the last report. Offline already shows as the status dot and battery pill, so no reading then.
  const signal = signalOf(detailQ.data);
  const showSignal = online && signal !== 'unknown';
  const srcText = shortSourceLabel(t, pos);
  const updatedText = ago(t, pos?.ts ?? device?.last_seen ?? null);
  const workMode = settingsQ.data?.settings?.report?.mode;
  const zonesShort = t('sm_geofence') === 'Vùng an toàn' ? 'Vùng' : t('sm_geofence');

  const sheetPadding = useMemo(() => ({ top: insets.top + 60, right: 20, bottom: 20, left: 20 }), [insets.top]);
  const mapOrnaments = useMemo(() => ({ bottom: 10, left: 10 }), []);

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <View style={styles.mapWrap}>
        <WatchMap
          style={StyleSheet.absoluteFill}
          accessibilityLabel={title}
          camera={camera}
          dot={deviceLonLat}
          accuracy={pos?.accuracy ?? null}
          pulsing={locating}
          phone={phoneFix}
          cameraIntent={intent}
          mapPadding={sheetPadding}
          mapOrnaments={mapOrnaments}
          mapTheme={isDark ? 'dark' : 'light'}
          interactive
          name={title}
          pinColor={online ? c.accent : c.text2}
          stale={!online}
        />

        <View style={[styles.topBar, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('back')}
            onPress={() => router.back()}
            className="active:opacity-75"
            style={[styles.pillBtn, { backgroundColor: c.surface, borderColor: c.border }]}
          >
            <Icon name="chevron-left" size={20} color={c.title} />
            <Txt weight="semibold" style={{ color: c.title, fontSize: 14 }}>
              {t('back')}
            </Txt>
          </Pressable>
        </View>

        <View style={styles.fabCol} pointerEvents="box-none">
          {deviceLonLat ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={title}
              onPress={focusDevice}
              className="active:opacity-75"
              style={[styles.fab, { backgroundColor: c.surface, borderColor: c.border }]}
            >
              <Icon name="crosshairs-gps" size={20} color={c.title} />
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('phone_location_action')}
            onPress={() => void focusPhone()}
            className="active:opacity-75"
            style={[styles.fab, { backgroundColor: c.surface, borderColor: c.border }]}
          >
            {phoneBusy ? (
              <ActivityIndicator size="small" color={c.accent} />
            ) : (
              <Icon name="navigation-variant-outline" size={20} color={c.accent} />
            )}
          </Pressable>
        </View>
      </View>

      <View
        style={[
          styles.sheet,
          {
            backgroundColor: c.surface,
            borderTopColor: c.border,
            paddingBottom: Math.max(insets.bottom, 14) + 8,
          },
        ]}
      >
        <View style={[styles.handle, { backgroundColor: c.border }]} />

        <View style={styles.sheetHead}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={styles.titleRow}>
              <View style={[styles.statusDot, { backgroundColor: online ? c.ok : c.text2 }]} />
              <Txt weight="bold" numberOfLines={1} style={{ color: c.title, fontSize: 18, lineHeight: 23, flexShrink: 1 }}>
                {title}
              </Txt>
            </View>
            {workMode ? (
              <Txt variant="caption" muted numberOfLines={1} style={{ marginTop: 2 }}>
                {t('sm_mode_n', { n: workMode })}
              </Txt>
            ) : null}
          </View>

          <View style={styles.pills}>
            {showSignal ? (
              <View
                accessibilityLabel={`${t('sm_ci_quality')}: 4G ${t(`signal_${signal}`)}`}
                style={[styles.batPill, { backgroundColor: signal === 'weak' ? c.warnWeak : c.surface2 }]}
              >
                <Icon name="signal-cellular-outline" size={14} color={signal === 'weak' ? c.warn : c.text2} />
                <Txt variant="caption" weight="bold" style={{ color: signal === 'weak' ? c.warn : c.title }}>
                  4G {t(`signal_${signal}`)}
                </Txt>
              </View>
            ) : null}
            <View
              style={[
                styles.batPill,
                {
                  backgroundColor: !online ? c.surface2 : lowBat ? c.sosWeak : c.okWeak,
                },
              ]}
            >
              <Icon
                name={lowBat ? 'battery-alert' : 'battery'}
                size={14}
                color={!online ? c.text2 : lowBat ? c.sosText : c.ok}
              />
              <Txt
                variant="caption"
                weight="bold"
                style={{ color: !online ? c.text2 : lowBat ? c.sosText : c.ok }}
              >
                {battery !== null ? `${battery}%` : t('offline')}
              </Txt>
            </View>
          </View>
        </View>

        <View style={[styles.locCard, { backgroundColor: c.surface2 }]}>
          <View style={styles.locMetaRow}>
            {srcText ? (
              <View style={[styles.srcBadge, { backgroundColor: c.surface, borderColor: c.border }]}>
                <Txt variant="caption" weight="semibold" style={{ color: c.title, fontSize: 11.5 }}>
                  {srcText}
                </Txt>
              </View>
            ) : null}
            <Txt variant="caption" muted numberOfLines={1} style={{ flex: 1 }}>
              {updatedText}
            </Txt>
          </View>

          <Txt numberOfLines={2} style={{ color: c.title, fontSize: 13.5, lineHeight: 19, marginTop: 6 }}>
            {address || (pos?.lat != null && pos?.lon != null ? formatCoords(pos.lat, pos.lon) : t('sm_no_position'))}
          </Txt>

          {pos?.lat != null && pos?.lon != null ? (
            <Txt variant="caption" muted numberOfLines={1} style={{ marginTop: 3 }}>
              {formatCoords(pos.lat, pos.lon)}
            </Txt>
          ) : null}
        </View>

        {/* Directions to where the device is now, in Google Maps (the app if installed, else the browser). */}
        {pos?.lat != null && pos?.lon != null ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('directions')}
            onPress={() => openUrl(directionsUrl(pos.lat!, pos.lon!))}
            className="active:opacity-80"
            style={[styles.dirBtn, { backgroundColor: c.surface, borderColor: c.borderStrong }]}
          >
            <Icon name="directions" size={20} color={c.accent} />
            <Txt weight="semibold" style={{ color: c.accent, fontSize: 14 }}>
              {t('directions')}
            </Txt>
          </Pressable>
        ) : null}

        <View style={styles.actionStrip}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('sm_locate')}
            onPress={() => setLocateSheetOpen(true)}
            disabled={locating}
            className="active:opacity-80"
            style={[styles.actBtn, { backgroundColor: c.accent }]}
          >
            {locating ? (
              <ActivityIndicator size="small" color={c.onAccent} />
            ) : (
              <Icon name="crosshairs-gps" size={20} color={c.onAccent} />
            )}
            <Txt weight="semibold" numberOfLines={1} style={{ color: c.onAccent, fontSize: 11 }}>
              {t('sm_locate')}
            </Txt>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('sm_history')}
            onPress={() => openSection('/smart/device/[id]/history')}
            className="active:opacity-75"
            style={[styles.actBtn, { backgroundColor: c.surface2 }]}
          >
            <Icon name="history" size={20} color={c.title} />
            <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 11 }}>
              {t('sm_history')}
            </Txt>
          </Pressable>

          {canConfigure ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('sm_geofence')}
              onPress={() => openSection('/smart/device/[id]/geofence')}
              className="active:opacity-75"
              style={[styles.actBtn, { backgroundColor: c.surface2 }]}
            >
              <Icon name="shield-outline" size={20} color={c.title} />
              <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 11 }}>
                {zonesShort}
              </Txt>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('sm_tile_find')}
              onPress={() => void deviceActions.find()}
              className="active:opacity-75"
              style={[styles.actBtn, { backgroundColor: c.surface2 }]}
            >
              <Icon name="bell-ring-outline" size={20} color={c.title} />
              <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 11 }}>
                {t('sm_tile_find')}
              </Txt>
            </Pressable>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('sm_alerts')}
            onPress={() => openSection('/smart/device/[id]/alerts')}
            className="active:opacity-75"
            style={[styles.actBtn, { backgroundColor: c.surface2 }]}
          >
            <Icon name="bell-outline" size={20} color={c.title} />
            <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 11 }}>
              {t('sm_alerts')}
            </Txt>
          </Pressable>

          {canConfigure ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('sm_settings_short')}
              onPress={() => openSection('/smart/device/[id]/settings')}
              className="active:opacity-75"
              style={[styles.actBtn, { backgroundColor: c.surface2 }]}
            >
              <Icon name="cog-outline" size={20} color={c.title} />
              <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 11 }}>
                {t('sm_settings_short')}
              </Txt>
            </Pressable>
          ) : null}
        </View>
      </View>

      <AnimatedSheetModal
        visible={locateSheetOpen}
        onClose={() => setLocateSheetOpen(false)}
        dismissLabel={t('close')}
      >
        <View style={{ padding: 20, paddingBottom: Math.max(insets.bottom, 16) + 12, gap: 10 }}>
          <Txt weight="bold" style={{ color: c.title, fontSize: 16, textAlign: 'center', marginBottom: 4 }}>
            {t('sm_locate')}
          </Txt>
          <Pressable
            accessibilityRole="button"
            onPress={() => void runSingleLocate()}
            className="active:opacity-80"
            style={[styles.sheetOption, { backgroundColor: c.accent }]}
          >
            <Icon name="crosshairs-gps" size={18} color={c.onAccent} />
            <Txt weight="semibold" style={{ color: c.onAccent, fontSize: 15 }}>
              {t('sm_single_locate')}
            </Txt>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => void runContinuousLocate()}
            className="active:opacity-75"
            style={[styles.sheetOption, { backgroundColor: c.surface2 }]}
          >
            <Icon name="radar" size={18} color={c.title} />
            <Txt weight="semibold" style={{ color: c.title, fontSize: 15 }}>
              {t('sm_continue_locate')}
            </Txt>
          </Pressable>
        </View>
      </AnimatedSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  mapWrap: { flex: 1, position: 'relative' },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  fabCol: {
    position: 'absolute',
    right: 14,
    bottom: 18,
    gap: 10,
  },
  fab: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 10,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  locCard: {
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  dirBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: -4,
    marginBottom: 12,
  },
  locMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  srcBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 7,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pills: { alignItems: 'flex-end', gap: 6 },
  batPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  actionStrip: {
    flexDirection: 'row',
    gap: 7,
  },
  actBtn: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
  },
});
