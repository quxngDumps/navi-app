import { BottomSheetFooter, BottomSheetScrollView, type BottomSheetFooterProps } from '@gorhom/bottom-sheet';
import { useQueryClient } from '@tanstack/react-query';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import BleManager from 'react-native-ble-manager';
import WifiManager from 'react-native-wifi-reborn';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { LocationAnchor } from '@/api/schemas';
import { AnimatedSheetModal } from '@/components/AnimatedSheet';
import { Icon } from '@/components/parts';
import { PhIcon } from '@/components/safety/PhIcon';
import {
  SafetyCard,
  SafetyScreen,
  SafetySegmented,
  SafetySymbolBox,
} from '@/components/safety/SafetyChrome';
import { SafetyTopBar } from '@/components/safety/SafetyPrimitives';
import { toast } from '@/components/Toast';
import { Banner, Button, Txt } from '@/components/ui';
import { qk, useBeacons, usePlaceName, useWifiAnchors } from '@/hooks/queries';
import { fetchPhoneCoords, formatCoords, normalizeMac, parseBeaconQr, parseNaviBeaconAdvert, type PhoneCoords } from '@/lib/anchorUtils';
import { errorMessage } from '@/lib/format';
import { useAccount, useApi } from '@/session/session';
import { radius, useTheme } from '@/theme';

type PlaceTab = 'beacon' | 'wifi';
type BeaconAddMode = 'qr' | 'ble' | 'manual';
type BleHit = { id: string; name: string; mac: string | null; rssi: number };
type WifiHit = { ssid: string; bssid: string; level?: number };

async function requestBlePerms(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const api = Number(Platform.Version);
  const perms =
    api >= 31
      ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const res = await PermissionsAndroid.requestMultiple(perms);
  return Object.values(res).every(v => v === PermissionsAndroid.RESULTS.GRANTED);
}

async function requestWifiScanPerm(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
  return res === PermissionsAndroid.RESULTS.GRANTED;
}

function AnchorRow({
  item,
  kind,
  first,
  editable,
  onPress,
}: {
  item: LocationAnchor;
  kind: PlaceTab;
  first: boolean;
  editable: boolean;
  onPress: () => void;
}) {
  const { c } = useTheme();
  const address = usePlaceName({ lat: item.lat, lon: item.lon, address: null });

  return (
    <Pressable
      onPress={editable ? onPress : undefined}
      disabled={!editable}
      accessibilityRole={editable ? 'button' : undefined}
      className={editable ? 'active:opacity-75' : undefined}
      style={[
        styles.anchorRow,
        !first ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border } : null,
      ]}
    >
      <SafetySymbolBox icon={kind === 'beacon' ? 'pin' : 'wifi'} tone="navy" size={40} />
      <View style={styles.anchorBody}>
        <Txt weight="bold" numberOfLines={1} style={{ color: c.title, fontSize: 15.5, lineHeight: 20 }}>
          {item.name}
        </Txt>
        {address ? (
          <Txt numberOfLines={1} style={{ color: c.text, fontSize: 13, lineHeight: 18 }}>
            {address}
          </Txt>
        ) : null}
        <View style={styles.metaRow}>
          <View style={[styles.macChip, { backgroundColor: c.surface2 }]}>
            <Txt variant="caption" weight="semibold" style={[styles.monoText, { color: c.text2 }]}>
              {item.mac.toUpperCase()}
            </Txt>
          </View>
          <Txt variant="caption" muted numberOfLines={1} style={[styles.coordsText, { flexShrink: 1 }]}>
            {formatCoords(item.lat, item.lon)}
          </Txt>
        </View>
      </View>
      {editable ? <Icon name="chevron-right" size={18} color={c.text2} /> : null}
    </Pressable>
  );
}

export default function PlacesTabScreen() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const api = useApi();
  const { canConfigure } = useAccount();
  const qc = useQueryClient();

  const [tab, setTab] = useState<PlaceTab>('beacon');
  const beacons = useBeacons();
  const wifiAnchors = useWifiAnchors();
  const activeQuery = tab === 'beacon' ? beacons : wifiAnchors;
  const list = activeQuery.data ?? [];

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetKind, setSheetKind] = useState<PlaceTab>('beacon');
  const [editing, setEditing] = useState<LocationAnchor | null>(null);
  const [mode, setMode] = useState<BeaconAddMode>('qr');
  const [name, setName] = useState('');
  const [mac, setMac] = useState('');
  const [coords, setCoords] = useState<PhoneCoords | null>(null);
  const [locBusy, setLocBusy] = useState(false);
  const [locErr, setLocErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const coordsAddress = usePlaceName(coords ? { lat: coords.lat, lon: coords.lon, address: null } : null);

  const [camPerm, requestCamPerm] = useCameraPermissions();
  const scannedOnce = useRef(false);

  const [bleScanning, setBleScanning] = useState(false);
  const [bleHits, setBleHits] = useState<BleHit[]>([]);
  const [bleErr, setBleErr] = useState<string | null>(null);
  const bleStarted = useRef(false);

  const [wifiScanning, setWifiScanning] = useState(false);
  const [wifiHits, setWifiHits] = useState<WifiHit[]>([]);
  const [wifiErr, setWifiErr] = useState<string | null>(null);

  const grabGps = useCallback(async () => {
    setLocBusy(true);
    setLocErr(null);
    const res = await fetchPhoneCoords();
    setLocBusy(false);
    if (res.ok) setCoords(res.coords);
    else setLocErr(res.reason === 'denied' ? t('anchor_gps_denied') : t('anchor_gps_failed'));
  }, [t]);

  const stopBleScan = useCallback(() => {
    setBleScanning(false);
    void BleManager.stopScan().catch(() => undefined);
  }, []);

  const startBleScan = useCallback(async () => {
    setBleErr(null);
    setBleHits([]);
    const ok = await requestBlePerms();
    if (!ok) {
      setBleErr(t('anchor_ble_denied'));
      return;
    }
    try {
      if (!bleStarted.current) {
        await BleManager.start({ showAlert: false });
        bleStarted.current = true;
      }
      setBleScanning(true);
      await BleManager.scan({ serviceUUIDs: [], seconds: 6, allowDuplicates: false });
    } catch {
      setBleScanning(false);
      setBleErr(t('anchor_ble_failed'));
    }
  }, [t]);

  useEffect(() => {
    if (!sheetOpen || sheetKind !== 'beacon') return;
    const subDiscover = BleManager.onDiscoverPeripheral(p => {
      const beacon = parseNaviBeaconAdvert(p.advertising, p.id);
      if (!beacon) return;
      const parsedMac = beacon.mac;
      const key = parsedMac ?? p.id;
      const rawName = (p.name || p.advertising?.localName || '').trim();
      const label = rawName || (parsedMac ? `Navi Beacon ${parsedMac.slice(-5).replace(':', '').toUpperCase()}` : 'Navi Beacon');
      setBleHits(prev => {
        const next: BleHit = { id: key, name: label, mac: parsedMac, rssi: p.rssi ?? -99 };
        const idx = prev.findIndex(x => x.id === key);
        const updated = idx >= 0 ? prev.map((x, i) => (i === idx ? next : x)) : [...prev, next];
        return updated.sort((a, b) => b.rssi - a.rssi).slice(0, 20);
      });
    });
    const subStop = BleManager.onStopScan(() => setBleScanning(false));
    return () => {
      subDiscover.remove();
      subStop.remove();
      void BleManager.stopScan().catch(() => undefined);
    };
  }, [sheetOpen, sheetKind]);

  const scanWifi = useCallback(async () => {
    setWifiErr(null);
    setWifiScanning(true);
    try {
      const ok = await requestWifiScanPerm();
      if (!ok) {
        setWifiErr(t('anchor_gps_denied'));
        return;
      }
      const scanned = await WifiManager.reScanAndLoadWifiList().catch(() => WifiManager.loadWifiList());
      const seen = new Set<string>();
      const parsed: WifiHit[] = [];
      for (const item of scanned ?? []) {
        const bssid = normalizeMac(item.BSSID ?? '');
        if (!bssid || seen.has(bssid)) continue;
        seen.add(bssid);
        parsed.push({ ssid: (item.SSID || '').trim() || bssid, bssid, level: item.level });
      }
      parsed.sort((a, b) => (b.level ?? -100) - (a.level ?? -100));
      setWifiHits(parsed.slice(0, 20));
      if (parsed.length === 0) setWifiErr(t('wifi_scan_empty'));
    } catch {
      setWifiErr(t('wifi_scan_failed'));
    } finally {
      setWifiScanning(false);
    }
  }, [t]);

  const openAdd = () => {
    setSheetKind(tab);
    setEditing(null);
    setMode('qr');
    setName('');
    setMac('');
    setCoords(null);
    setLocErr(null);
    setBleHits([]);
    setBleErr(null);
    setWifiHits([]);
    setWifiErr(null);
    scannedOnce.current = false;
    setSheetOpen(true);
    void grabGps();
  };

  const openEdit = (item: LocationAnchor) => {
    setSheetKind(tab);
    setEditing(item);
    setMode('manual');
    setName(item.name);
    setMac(item.mac);
    setCoords({ lat: item.lat, lon: item.lon, accuracy: null });
    setLocErr(null);
    setWifiHits([]);
    setWifiErr(null);
    setSheetOpen(true);
  };

  const closeSheet = () => {
    stopBleScan();
    setSheetOpen(false);
  };

  const handleBarcode = ({ data }: { data: string }) => {
    if (scannedOnce.current) return;
    const parsed = parseBeaconQr(data);
    if (!parsed) {
      toast(t('beacon_qr_invalid'), true);
      return;
    }
    scannedOnce.current = true;
    setMac(parsed);
    if (!name.trim()) setName(`Beacon ${parsed.slice(-5).replace(':', '').toUpperCase()}`);
    setMode('manual');
    toast(t('beacon_qr_ok', { mac: parsed }));
    if (!coords) void grabGps();
  };

  const pickBleHit = (hit: BleHit) => {
    stopBleScan();
    setMac(hit.mac ?? hit.id);
    if (!name.trim() && hit.name !== hit.id) setName(hit.name.slice(0, 40));
    setMode('manual');
    if (!coords) void grabGps();
  };

  const pickWifiHit = (hit: WifiHit) => {
    setName(hit.ssid.slice(0, 40));
    setMac(hit.bssid);
    setWifiHits([]);
    setWifiErr(null);
    if (!coords) void grabGps();
  };

  const save = useCallback(async () => {
    const trimmedName = name.trim();
    const normMac = normalizeMac(mac);
    if (!trimmedName || trimmedName.length > 40) {
      toast(t('anchor_name_err'), true);
      return;
    }
    if (!normMac) {
      toast(t('anchor_mac_err'), true);
      return;
    }
    if (!coords) {
      toast(t('anchor_gps_needed'), true);
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...(editing ? { id: editing.id } : {}),
        name: trimmedName,
        mac: normMac,
        lat: coords.lat,
        lon: coords.lon,
      };
      if (sheetKind === 'beacon') {
        await api.saveBeacon(payload);
        await qc.invalidateQueries({ queryKey: qk.beacons });
      } else {
        await api.saveWifiAnchor(payload);
        await qc.invalidateQueries({ queryKey: qk.wifiAnchors });
      }
      toast(t('anchor_saved'));
      setSheetOpen(false);
    } catch (e) {
      toast(errorMessage(t, e), true);
    } finally {
      setSaving(false);
    }
  }, [api, coords, editing, mac, name, qc, sheetKind, t]);

  const confirmDelete = useCallback(
    (item: LocationAnchor) => {
      Alert.alert(t('anchor_del_title'), t('anchor_del_body', { name: item.name }), [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('delete'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                if (sheetKind === 'beacon') {
                  await api.deleteBeacon(item.id);
                  await qc.invalidateQueries({ queryKey: qk.beacons });
                } else {
                  await api.deleteWifiAnchor(item.id);
                  await qc.invalidateQueries({ queryKey: qk.wifiAnchors });
                }
                setSheetOpen(false);
                toast(t('anchor_deleted'));
              } catch (e) {
                toast(errorMessage(t, e), true);
              }
            })();
          },
        },
      ]);
    },
    [api, qc, sheetKind, t],
  );

  const renderFooter = useCallback(
    (props: BottomSheetFooterProps) => (
      <BottomSheetFooter {...props} bottomInset={0}>
        <View style={[styles.footer, { borderTopColor: c.border, backgroundColor: c.surface, paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Button label={t('save')} onPress={() => void save()} busy={saving} disabled={saving} />
        </View>
      </BottomSheetFooter>
    ),
    [c.border, c.surface, insets.bottom, save, saving, t],
  );

  const isBeacon = tab === 'beacon';
  const sheetIsBeacon = sheetKind === 'beacon';

  return (
    <SafetyScreen
      header={
        <SafetyTopBar
          title={t('tab_places')}
          right={
            canConfigure ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isBeacon ? t('beacon_add') : t('wifi_add')}
                onPress={openAdd}
                className="active:opacity-75"
                style={[styles.addBtn, { backgroundColor: c.accent }]}
              >
                <Icon name="plus" size={18} color={c.onAccent} />
                <Txt weight="semibold" style={{ color: c.onAccent, fontSize: 14 }}>
                  {t('safety_add')}
                </Txt>
              </Pressable>
            ) : undefined
          }
        />
      }
      refreshing={activeQuery.isRefetching}
      onRefresh={() => void activeQuery.refetch()}
    >
      <SafetySegmented<PlaceTab>
        label={t('tab_places')}
        value={tab}
        onChange={setTab}
        options={[
          {
            value: 'beacon',
            label: beacons.data ? `${t('navi_beacon_title')} (${beacons.data.length})` : t('navi_beacon_title'),
            icon: 'pin',
          },
          {
            value: 'wifi',
            label: wifiAnchors.data ? `${t('navi_wifi_title')} (${wifiAnchors.data.length})` : t('navi_wifi_title'),
            icon: 'wifi',
          },
        ]}
      />

      <Txt muted style={{ fontSize: 13, lineHeight: 19, paddingHorizontal: 2 }}>
        {isBeacon ? t('navi_beacon_intro') : t('navi_wifi_intro')}
      </Txt>

      {activeQuery.error ? <Banner tone="bad" text={errorMessage(t, activeQuery.error)} /> : null}

      {activeQuery.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={c.accent} />
        </View>
      ) : list.length === 0 ? (
        <SafetyCard style={styles.emptyCard}>
          <SafetySymbolBox icon={isBeacon ? 'pin' : 'wifi'} tone="navy" size={48} />
          <Txt weight="bold" style={{ color: c.title, fontSize: 16 }}>
            {isBeacon ? t('beacon_empty_title') : t('wifi_empty_title')}
          </Txt>
          <Txt muted style={{ textAlign: 'center', fontSize: 13.5, lineHeight: 19 }}>
            {isBeacon ? t('beacon_empty_sub') : t('wifi_empty_sub')}
          </Txt>
          {canConfigure ? (
            <Button label={isBeacon ? t('beacon_add') : t('wifi_add')} onPress={openAdd} />
          ) : null}
        </SafetyCard>
      ) : (
        <SafetyCard>
          {list.map((item, idx) => (
            <AnchorRow
              key={item.id}
              item={item}
              kind={tab}
              first={idx === 0}
              editable={canConfigure}
              onPress={() => openEdit(item)}
            />
          ))}
        </SafetyCard>
      )}

      <AnimatedSheetModal
        visible={sheetOpen}
        onClose={closeSheet}
        dismissLabel={t('picker_close')}
        scrollable
        snapPoints={['78%', '92%']}
        footerComponent={renderFooter}
      >
        <View style={styles.sheetRoot}>
          <View style={[styles.sheetHeader, { borderBottomColor: c.border }]}>
            <Txt weight="bold" style={{ color: c.title, fontSize: 17, flex: 1 }}>
              {editing
                ? sheetIsBeacon ? t('beacon_edit') : t('wifi_edit')
                : sheetIsBeacon ? t('beacon_add') : t('wifi_add')}
            </Txt>
            {editing ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('delete')}
                onPress={() => confirmDelete(editing)}
                className="active:opacity-70"
                style={[styles.iconCircle, { backgroundColor: c.sosWeak, marginRight: 8 }]}
              >
                <PhIcon name="trash" size={16} color={c.sosText} />
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('picker_close')}
              onPress={closeSheet}
              style={[styles.iconCircle, { backgroundColor: c.surface2 }]}
            >
              <Icon name="close" size={18} color={c.title} />
            </Pressable>
          </View>

          <BottomSheetScrollView
            contentContainerStyle={[styles.sheetContent, { paddingBottom: insets.bottom + 100 }]}
            keyboardShouldPersistTaps="handled"
          >
            {sheetIsBeacon && !editing ? (
              <>
                <SafetySegmented<BeaconAddMode>
                  label={t('beacon_method')}
                  value={mode}
                  onChange={next => {
                    setMode(next);
                    scannedOnce.current = false;
                    if (next === 'ble') void startBleScan();
                    else stopBleScan();
                  }}
                  options={[
                    { value: 'qr', label: t('beacon_mode_qr') },
                    { value: 'ble', label: t('beacon_mode_ble') },
                    { value: 'manual', label: t('beacon_mode_manual') },
                  ]}
                />

                {mode === 'qr' ? (
                  <View style={styles.section}>
                    {!camPerm?.granted ? (
                      <SafetyCard style={styles.emptyCard}>
                        <Icon name="qrcode-scan" size={28} color={c.accent} />
                        <Txt muted style={{ textAlign: 'center', fontSize: 13 }}>
                          {t('beacon_qr_perm_hint')}
                        </Txt>
                        <Button label={t('beacon_qr_allow')} onPress={() => void requestCamPerm()} />
                      </SafetyCard>
                    ) : (
                      <View style={[styles.cameraWrap, { borderColor: c.borderStrong }]}>
                        <CameraView
                          style={StyleSheet.absoluteFill}
                          facing="back"
                          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                          onBarcodeScanned={handleBarcode}
                        />
                        <View style={styles.qrOverlay}>
                          <View style={[styles.qrFrame, { borderColor: c.accent }]} />
                        </View>
                      </View>
                    )}
                    <Txt variant="caption" muted style={{ textAlign: 'center' }}>
                      {t('beacon_qr_hint')}
                    </Txt>
                  </View>
                ) : null}

                {mode === 'ble' ? (
                  <View style={styles.section}>
                    <View style={styles.scanHeader}>
                      <Txt weight="semibold" style={{ color: c.title, fontSize: 14 }}>
                        {bleScanning ? t('anchor_scanning') : t('beacon_ble_results')}
                      </Txt>
                      <Pressable onPress={() => void startBleScan()} disabled={bleScanning}>
                        <Txt weight="semibold" style={{ color: c.accent, fontSize: 13 }}>
                          {t('anchor_rescan')}
                        </Txt>
                      </Pressable>
                    </View>
                    {bleErr ? <Banner tone="bad" text={bleErr} /> : null}
                    {bleScanning && bleHits.length === 0 ? (
                      <View style={styles.center}>
                        <ActivityIndicator color={c.accent} />
                      </View>
                    ) : null}
                    {bleHits.length > 0 ? (
                      <SafetyCard>
                        {bleHits.map((hit, idx) => (
                          <Pressable
                            key={hit.id}
                            onPress={() => pickBleHit(hit)}
                            className="active:opacity-75"
                            style={[
                              styles.scanRow,
                              idx > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border } : null,
                            ]}
                          >
                            <Icon name="bluetooth" size={18} color={c.accent} />
                            <View style={styles.anchorBody}>
                              <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 14 }}>
                                {hit.name}
                              </Txt>
                              <Txt variant="caption" muted style={styles.monoText}>
                                {(hit.mac ?? hit.id).toUpperCase()}
                              </Txt>
                            </View>
                            <Txt variant="caption" muted style={{ fontVariant: ['tabular-nums'] }}>
                              {hit.rssi} dBm
                            </Txt>
                          </Pressable>
                        ))}
                      </SafetyCard>
                    ) : !bleScanning ? (
                      <Txt muted style={{ fontSize: 13 }}>
                        {t('beacon_ble_empty')}
                      </Txt>
                    ) : null}
                  </View>
                ) : null}
              </>
            ) : null}

            {!sheetIsBeacon && !editing && Platform.OS === 'android' ? (
              <View style={styles.section}>
                <Button
                  label={t('wifi_scan_nearby')}
                  variant="secondary"
                  onPress={() => void scanWifi()}
                  busy={wifiScanning}
                  disabled={wifiScanning}
                />
                {wifiErr ? <Banner tone="info" text={wifiErr} /> : null}
                {wifiHits.length > 0 ? (
                  <SafetyCard>
                    {wifiHits.map((hit, idx) => (
                      <Pressable
                        key={hit.bssid}
                        onPress={() => pickWifiHit(hit)}
                        className="active:opacity-75"
                        style={[
                          styles.scanRow,
                          idx > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border } : null,
                        ]}
                      >
                        <Icon name="wifi" size={18} color={c.accent} />
                        <View style={styles.anchorBody}>
                          <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 14 }}>
                            {hit.ssid}
                          </Txt>
                          <Txt variant="caption" muted style={styles.monoText}>
                            {hit.bssid.toUpperCase()}
                          </Txt>
                        </View>
                        {hit.level != null ? (
                          <Txt variant="caption" muted style={{ fontVariant: ['tabular-nums'] }}>
                            {hit.level} dBm
                          </Txt>
                        ) : null}
                      </Pressable>
                    ))}
                  </SafetyCard>
                ) : null}
              </View>
            ) : null}

            <View style={styles.section}>
              <Txt variant="caption" weight="semibold" style={{ color: c.text2 }}>
                {sheetIsBeacon ? t('anchor_name_label') : t('wifi_name_label')}
              </Txt>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder={sheetIsBeacon ? t('beacon_name_ph') : t('wifi_name_ph')}
                placeholderTextColor={c.text2}
                maxLength={40}
                style={[styles.input, { backgroundColor: c.surface, borderColor: c.borderStrong, color: c.title }]}
              />

              <Txt variant="caption" weight="semibold" style={{ color: c.text2, marginTop: 4 }}>
                {sheetIsBeacon ? t('anchor_mac_label') : t('wifi_mac_label')}
              </Txt>
              <TextInput
                value={mac}
                onChangeText={setMac}
                placeholder={sheetIsBeacon ? 'AA:BB:CC:DD:EE:FF' : 'DC:A6:32:10:20:01'}
                placeholderTextColor={c.text2}
                autoCapitalize="characters"
                autoCorrect={false}
                style={[styles.input, styles.monoInput, { backgroundColor: c.surface, borderColor: c.borderStrong, color: c.title }]}
              />
            </View>

            <View style={[styles.gpsBox, { backgroundColor: c.surface2, borderColor: c.border }]}>
              <View style={styles.anchorBody}>
                <Txt variant="caption" weight="semibold" style={{ color: c.text2 }}>
                  {t('anchor_gps_label')}
                </Txt>
                {locBusy ? (
                  <Txt muted style={{ fontSize: 13 }}>
                    {t('anchor_gps_getting')}
                  </Txt>
                ) : coords ? (
                  <>
                    {coordsAddress ? (
                      <Txt weight="semibold" numberOfLines={2} style={{ color: c.title, fontSize: 14, lineHeight: 19 }}>
                        {coordsAddress}
                      </Txt>
                    ) : null}
                    <Txt variant="caption" muted style={{ fontVariant: ['tabular-nums'] }}>
                      {formatCoords(coords.lat, coords.lon)}
                      {coords.accuracy != null ? ` (±${coords.accuracy} m)` : ''}
                    </Txt>
                  </>
                ) : (
                  <Txt style={{ color: c.sosText, fontSize: 13 }}>
                    {locErr ?? t('anchor_gps_needed')}
                  </Txt>
                )}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('anchor_gps_refresh')}
                onPress={() => void grabGps()}
                disabled={locBusy}
                style={[styles.gpsBtn, { backgroundColor: c.surface, borderColor: c.borderStrong }]}
              >
                {locBusy ? (
                  <ActivityIndicator size="small" color={c.accent} />
                ) : (
                  <Icon name="crosshairs-gps" size={18} color={c.accent} />
                )}
              </Pressable>
            </View>
          </BottomSheetScrollView>
        </View>
      </AnimatedSheetModal>
    </SafetyScreen>
  );
}

const styles = StyleSheet.create({
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: radius.pill,
  },
  center: { paddingVertical: 28, alignItems: 'center' },
  emptyCard: { padding: 28, alignItems: 'center', gap: 12 },
  anchorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  anchorBody: { flex: 1, minWidth: 0, gap: 4 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  macChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderCurve: 'continuous',
  },
  monoText: { fontSize: 11.5, fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  coordsText: { fontSize: 11.5, fontVariant: ['tabular-nums'] },
  scanRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  sheetRoot: { flex: 1 },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconCircle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  sheetContent: { padding: 16, gap: 14 },
  section: { gap: 8 },
  cameraWrap: { height: 210, borderRadius: 14, overflow: 'hidden', borderWidth: 1 },
  qrOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  qrFrame: { width: 148, height: 148, borderWidth: 2.5, borderRadius: 14 },
  scanHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  input: {
    height: 46,
    borderWidth: 1,
    borderRadius: 12,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    fontSize: 15,
  },
  monoInput: { fontVariant: ['tabular-nums'] },
  gpsBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  gpsBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
