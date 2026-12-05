import { useQueryClient } from '@tanstack/react-query';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { WatchWifiScanSheet } from '@/components/WatchWifiScanSheet';
import { Icon } from '@/components/parts';
import { SafetyScreen, SafetyStackHeader, SafetySymbolBox } from '@/components/safety/SafetyChrome';
import { toast } from '@/components/Toast';
import { Banner, Button, Txt } from '@/components/ui';
import { qk, useBeacons, useDevice, useDeviceSettings, usePlaceName, useWifiAnchors } from '@/hooks/queries';
import {
  fetchPhoneCoords,
  formatCoords,
  normalizeMac,
  parseBeaconQr,
  parseNaviBeaconAdvert,
} from '@/lib/anchorUtils';
import { freeSlot, removeAnchor, upsertAnchor, withAnchorId } from '@/lib/anchorCache';
import { errorMessage } from '@/lib/format';
import { hapticNotify } from '@/platform/haptics';
import { useApi } from '@/session/session';
import { readDeviceAnchorsBle, writeDeviceAnchorBle } from '@/smart/ble/anchorBleSync';
import type { BleAnchorSlot } from '@/smart/ble/codecs';
import { isEviewAdvert } from '@/smart/ble/frame';
import { loadBle, permitted as blePermitted, ready as bleReady } from '@/smart/ble/session';
import { radius, useTheme } from '@/theme';

type ExpoCameraModule = typeof import('expo-camera');

function loadExpoCamera(): { mod: ExpoCameraModule | null; reason?: string } {
  try {
    const native = requireOptionalNativeModule('ExpoCamera');
    if (!native) return { mod: null, reason: 'ExpoCamera native module not linked' };
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy load so iOS builds without ExpoCamera never crash
    const mod = require('expo-camera') as ExpoCameraModule;
    if (!mod?.CameraView || !mod?.Camera?.requestCameraPermissionsAsync) {
      return { mod: null, reason: 'expo-camera API incomplete' };
    }
    return { mod };
  } catch (e) {
    return { mod: null, reason: (e as Error)?.message || 'expo-camera load failed' };
  }
}

type BleHit = { id: string; name: string; mac: string | null; rssi: number | null };
type WifiHit = { ssid: string; bssid: string; level: number | null };
type Coords = { lat: number; lon: number; accuracy: number | null };
// `id` is the server's entry; an entry the device holds in a slot but the server list lacks has none.
type AnchorItem = { id?: string; mac: string; name: string; lat?: number | null; lon?: number | null };

function AnchorRow({
  item,
  kind,
  onPress,
  isLast,
}: {
  item: AnchorItem;
  kind: 'beacon' | 'wifi';
  onPress: () => void;
  isLast: boolean;
}) {
  const { c } = useTheme();
  const pos = useMemo(
    () => (item.lat != null && item.lon != null ? { lat: item.lat, lon: item.lon } : null),
    [item.lat, item.lon],
  );
  const address = usePlaceName(pos);
  const coords = item.lat != null && item.lon != null ? formatCoords(item.lat, item.lon) : null;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="active:opacity-70"
      style={styles.anchorRow}
    >
      <SafetySymbolBox icon={kind === 'beacon' ? 'beacon' : 'wifi'} tone="navy" size={38} />
      <View
        style={[
          styles.anchorRowBody,
          !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
        ]}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Txt weight="bold" numberOfLines={1} style={{ color: c.title, fontSize: 15 }}>
            {item.name || item.mac}
          </Txt>
          {address ? (
            <Txt numberOfLines={1} style={{ color: c.text, fontSize: 13 }}>
              {address}
            </Txt>
          ) : null}
          <View style={styles.metaRow}>
            <View style={[styles.macPill, { backgroundColor: c.surface2 }]}>
              <Txt variant="caption" weight="semibold" style={{ color: c.text2, fontSize: 11, fontVariant: ['tabular-nums'] }}>
                {item.mac}
              </Txt>
            </View>
            {coords ? (
              <Txt variant="caption" muted numberOfLines={1} style={{ fontSize: 11, flexShrink: 1 }}>
                {coords}
              </Txt>
            ) : null}
          </View>
        </View>
        <Icon name="chevron-right" size={18} color={c.text2} />
      </View>
    </Pressable>
  );
}

export function DeviceAnchorManager({
  deviceId,
  kind,
}: {
  deviceId: string;
  kind: 'beacon' | 'wifi';
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const api = useApi();
  const qc = useQueryClient();

  const deviceQ = useDevice(deviceId, Boolean(deviceId));
  const settingsQ = useDeviceSettings(deviceId);
  const beaconsQ = useBeacons();
  const wifiQ = useWifiAnchors();

  const serverSlots = kind === 'beacon' ? settingsQ.data?.settings?.beacon_slots : settingsQ.data?.settings?.home_wifi_slots;
  // Entries deleted here stay hidden while the device still reports them in a slot.
  const [removing, setRemoving] = useState<ReadonlySet<string>>(() => new Set());
  // Slots given to adds that the device has not reported yet, so two quick adds never share a slot.
  const pendingSlots = useRef(new Map<string, number>());
  const items: AnchorItem[] = useMemo(() => {
    const all = kind === 'beacon' ? (beaconsQ.data ?? []) : (wifiQ.data ?? []);
    const base = removing.size ? all.filter(b => !removing.has(b.mac.toLowerCase())) : all;
    if (!serverSlots?.length) return base;
    const byMac = new Map<string, AnchorItem>();
    for (const b of base) {
      if (b?.mac) byMac.set(b.mac.toLowerCase(), b);
    }
    for (const s of serverSlots) {
      if (!s.enabled || !s.mac) continue;
      const key = s.mac.toLowerCase();
      if (removing.has(key)) continue;
      if (!byMac.has(key)) {
        byMac.set(key, {
          mac: s.mac,
          name: s.name || s.mac,
          lat: s.lat,
          lon: s.lon,
        });
      }
    }
    return [...byMac.values()];
  }, [beaconsQ.data, kind, removing, serverSlots, wifiQ.data]);
  const maxSlots = kind === 'beacon' ? 20 : 10;
  const title = kind === 'beacon' ? 'Navi Beacon' : 'Navi Wi-Fi';
  const deviceName = deviceQ.data?.name || deviceQ.data?.imei || deviceId;

  // Direct BLE device link state (for writing key 115 / key 98 directly to EV07B)
  const [eviewPeripherals, setEviewPeripherals] = useState<BleHit[]>([]);
  const [selectedPeripheral, setSelectedPeripheral] = useState<BleHit | null>(null);
  const [scanningEview, setScanningEview] = useState(false);
  const [bleSlots, setBleSlots] = useState<BleAnchorSlot[] | null>(null);
  const [bleStatus, setBleStatus] = useState<string | null>(null);

  // Add/Edit sheet state
  const [sheetOpen, setSheetOpen] = useState(false);
  const [watchWifiOpen, setWatchWifiOpen] = useState(false);
  const [addMode, setAddMode] = useState<'manual' | 'qr' | 'ble' | 'wifi'>('manual');
  const [editing, setEditing] = useState<AnchorItem | null>(null);
  const [mac, setMac] = useState('');
  const [name, setName] = useState('');
  const [coords, setCoords] = useState<Coords | null>(null);
  const [locBusy, setLocBusy] = useState(false);

  // QR + Beacon BLE scan + Wi-Fi scan
  const [qrOpen, setQrOpen] = useState(false);
  const qrLock = useRef(false);
  const [scanningBeacons, setScanningBeacons] = useState(false);
  const [beaconHits, setBeaconHits] = useState<BleHit[]>([]);
  const [scanningWifi, setScanningWifi] = useState(false);
  const [wifiHits, setWifiHits] = useState<WifiHit[]>([]);
  const [showAllWifi, setShowAllWifi] = useState(false);

  const formPos = useMemo(() => (coords ? { lat: coords.lat, lon: coords.lon } : null), [coords]);
  const formAddress = usePlaceName(formPos);

  const fetchGps = useCallback(async () => {
    setLocBusy(true);
    const res = await fetchPhoneCoords();
    setLocBusy(false);
    if (res.ok) setCoords(res.coords);
    else toast(res.reason === 'denied' ? t('anchor_gps_denied') : t('anchor_gps_failed'), true);
  }, [t]);

  const openAdd = (mode: 'manual' | 'qr' | 'ble' | 'wifi' = 'manual') => {
    setAddMode(mode);
    setEditing(null);
    setMac('');
    setName('');
    setCoords(null);
    setBeaconHits([]);
    setWifiHits([]);
    setShowAllWifi(false);
    if (mode === 'qr') {
      void openQr();
      return;
    }
    setSheetOpen(true);
    setTimeout(() => {
      void fetchGps();
      if (mode === 'ble') void scanNaviBeacons();
      if (mode === 'wifi') void scanNearbyWifi();
    }, 400);
  };

  const openEdit = (item: AnchorItem) => {
    setAddMode('manual');
    setEditing(item);
    setMac(item.mac);
    setName(item.name);
    setCoords(item.lat != null && item.lon != null ? { lat: item.lat, lon: item.lon, accuracy: null } : null);
    setBeaconHits([]);
    setWifiHits([]);
    setShowAllWifi(false);
    setSheetOpen(true);
  };

  // Scan for nearby EV07B trackers to write BLE key 115 / key 98 directly
  const scanNearbyEview = useCallback(async () => {
    setScanningEview(true);
    setEviewPeripherals([]);
    setBleStatus(null);
    try {
      if (!(await blePermitted())) {
        toast(t('ble_perm_denied'), true);
        setScanningEview(false);
        return;
      }
      const ble = await loadBle();
      if (!(await bleReady(ble))) {
        toast(t('sm_bl_off'), true);
        setScanningEview(false);
        return;
      }
      const seen = new Map<string, BleHit>();
      const sub = ble.onDiscoverPeripheral((p: { id: string; name?: string | null; rssi?: number; advertising?: { manufacturerRawData?: { bytes?: number[] } } }) => {
        const raw = p.advertising?.manufacturerRawData?.bytes;
        if (!isEviewAdvert(raw)) return;
        const label = p.name?.trim() || p.id.slice(-8);
        seen.set(p.id, { id: p.id, name: label, mac: null, rssi: p.rssi ?? null });
        setEviewPeripherals([...seen.values()]);
      });
      await ble.scan({ seconds: 4 });
      setTimeout(() => {
        sub.remove();
        setScanningEview(false);
      }, 4200);
    } catch (e) {
      setScanningEview(false);
      toast(errorMessage(t, e), true);
    }
  }, [t]);

  const connectAndReadBle = useCallback(
    async (hit: BleHit) => {
      setSelectedPeripheral(hit);
      setBleStatus(t('sm_bl_connecting'));
      const res = await readDeviceAnchorsBle(hit.id, kind);
      if (res.ok) {
        setBleSlots(res.slots);
        setBleStatus(`${hit.name} (${res.slots.length}/${maxSlots})`);
      } else {
        setBleSlots(null);
        setBleStatus(null);
        toast(res.detail || t('sm_bl_failed'), true);
      }
    },
    [kind, maxSlots, t],
  );

  // Strict 0xBEAC Navi Beacon BLE scanner
  const scanNaviBeacons = useCallback(async () => {
    setScanningBeacons(true);
    setBeaconHits([]);
    try {
      if (!(await blePermitted())) {
        toast(t('ble_perm_denied'), true);
        setScanningBeacons(false);
        return;
      }
      const ble = await loadBle();
      if (!(await bleReady(ble))) {
        toast(t('sm_bl_off'), true);
        setScanningBeacons(false);
        return;
      }
      const seen = new Map<string, BleHit>();
      const sub = ble.onDiscoverPeripheral(p => {
        const parsed = parseNaviBeaconAdvert(p.advertising as Parameters<typeof parseNaviBeaconAdvert>[0], p.id);
        if (!parsed) return;
        const key = parsed.mac ?? p.id;
        seen.set(key, {
          id: p.id,
          name: p.name?.trim() || parsed.mac || p.id,
          mac: parsed.mac,
          rssi: p.rssi ?? null,
        });
        setBeaconHits([...seen.values()]);
      });
      await ble.scan({ seconds: 4 });
      setTimeout(() => {
        sub.remove();
        setScanningBeacons(false);
      }, 4200);
    } catch (e) {
      setScanningBeacons(false);
      toast(errorMessage(t, e), true);
    }
  }, [t]);

  // Android nearby Wi-Fi scan (collapses list on pick)
  const scanNearbyWifi = useCallback(async () => {
    if (Platform.OS !== 'android') return;
    setScanningWifi(true);
    setWifiHits([]);
    try {
      const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        toast(t('anchor_gps_denied'), true);
        setScanningWifi(false);
        return;
      }
      const WifiManager = (await import('react-native-wifi-reborn')).default;
      const list = await WifiManager.reScanAndLoadWifiList();
      const hits: WifiHit[] = (Array.isArray(list) ? list : [])
        .map((w: { SSID?: string; BSSID?: string; level?: number }) => ({
          ssid: (w.SSID ?? '').trim(),
          bssid: normalizeMac(w.BSSID ?? '') ?? '',
          level: typeof w.level === 'number' ? w.level : null,
        }))
        .filter(w => Boolean(w.bssid))
        .sort((a, b) => (b.level ?? -999) - (a.level ?? -999));
      setShowAllWifi(false);
      setWifiHits(hits);
    } catch (e) {
      toast(errorMessage(t, e), true);
    } finally {
      setScanningWifi(false);
    }
  }, [t]);

  useEffect(() => {
    if (!qrOpen) qrLock.current = false;
  }, [qrOpen]);

  const openQr = async () => {
    const { mod: cam, reason } = loadExpoCamera();
    if (!cam) {
      // Camera support is missing from this build (e.g. an ios/ folder generated before expo-camera was added).
      // Say so plainly, and keep the exact reason for whoever is debugging the build.
      toast(reason ? `${t('beacon_qr_unavailable')} (${reason})` : t('beacon_qr_unavailable'), true);
      return;
    }
    try {
      const cur = await cam.Camera.getCameraPermissionsAsync();
      if (!cur.granted) {
        if (!cur.canAskAgain && cur.status === 'denied') {
          Alert.alert(t('beacon_mode_qr'), t('beacon_qr_denied'), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('open_settings'), onPress: () => void Linking.openSettings() },
          ]);
          return;
        }
        const res = await cam.Camera.requestCameraPermissionsAsync();
        if (!res.granted) {
          if (!res.canAskAgain) {
            Alert.alert(t('beacon_mode_qr'), t('beacon_qr_denied'), [
              { text: t('cancel'), style: 'cancel' },
              { text: t('open_settings'), onPress: () => void Linking.openSettings() },
            ]);
          } else {
            toast(t('beacon_qr_denied'), true);
          }
          return;
        }
      }
      setQrOpen(true);
    } catch (e) {
      toast((e as Error)?.message || t('beacon_qr_denied'), true);
    }
  };

  const handleQr = ({ data }: { data: string }) => {
    if (qrLock.current) return;
    const parsed = parseBeaconQr(data);
    if (!parsed) return;
    qrLock.current = true;
    setMac(parsed);
    if (!name.trim()) setName(`Beacon ${parsed.slice(-5).toUpperCase()}`);
    setQrOpen(false);
    setTimeout(() => {
      setSheetOpen(true);
      void fetchGps();
    }, 300);
  };

  const listKey = kind === 'beacon' ? qk.beacons : qk.wifiAnchors;
  const slotCommand = kind === 'beacon' ? 'set_beacon_list' : 'set_home_wifi';

  /** Device slots in use: reported by the device, waiting in the server queue, or handed to an add still being sent. */
  const usedSlots = (exceptMac: string) => {
    const lower = exceptMac.toLowerCase();
    const used: number[] = [];
    for (const s of serverSlots ?? []) if (s.enabled && s.slot !== null && s.mac.toLowerCase() !== lower) used.push(s.slot);
    for (const q of settingsQ.data?.queue ?? []) {
      const args = q.args as { slot?: unknown; mac?: unknown } | undefined;
      if (q.name === slotCommand && typeof args?.slot === 'number' && String(args.mac ?? '').toLowerCase() !== lower) used.push(args.slot);
    }
    for (const [m, slot] of pendingSlots.current) if (m !== lower) used.push(slot);
    return used;
  };

  // The list changes at once and the sheet closes; the server save, the device slot and Bluetooth follow in the background.
  const handleSave = () => {
    const cleanMac = normalizeMac(mac);
    if (!cleanMac) {
      toast(t('anchor_bad_mac'), true);
      return;
    }
    const cleanName = name.trim() || cleanMac;
    const lower = cleanMac.toLowerCase();
    const prevList = qc.getQueryData<AnchorItem[]>(listKey);
    const id = editing?.id ?? prevList?.find(x => x.mac.toLowerCase() === lower)?.id;
    const savedItem = { mac: cleanMac, name: cleanName, lat: coords?.lat ?? 0, lon: coords?.lon ?? 0 };

    const existingSrv = serverSlots?.find(s => s.mac.toLowerCase() === lower && s.slot !== null)
      ?? (editing ? serverSlots?.find(s => s.mac.toLowerCase() === editing.mac.toLowerCase() && s.slot !== null) : undefined);
    const srvSlot = existingSrv?.slot ?? pendingSlots.current.get(lower) ?? freeSlot(maxSlots, usedSlots(cleanMac));
    if (deviceId && srvSlot === null) {
      toast(t('anchor_slots_full', { n: maxSlots }), true);
      return;
    }

    qc.setQueryData<AnchorItem[]>(listKey, prev => upsertAnchor(prev, { ...savedItem, ...(id ? { id } : {}) }, editing?.mac));
    setRemoving(prev => { if (!prev.has(lower)) return prev; const next = new Set(prev); next.delete(lower); return next; });
    if (deviceId && srvSlot !== null) pendingSlots.current.set(lower, srvSlot);
    setSheetOpen(false);
    hapticNotify('success');
    toast(t('saved'));

    const peripheral = selectedPeripheral;
    const slotsNow = bleSlots;
    void (async () => {
      try {
        const input = { ...savedItem, ...(id ? { id } : {}) };
        const newId = kind === 'beacon' ? await api.saveBeacon(input) : await api.saveWifiAnchor(input);
        qc.setQueryData<AnchorItem[]>(listKey, prev => withAnchorId(prev, cleanMac, newId));
        void qc.invalidateQueries({ queryKey: listKey });
      } catch (e) {
        pendingSlots.current.delete(lower);
        qc.setQueryData(listKey, prevList);
        hapticNotify('error');
        toast(errorMessage(t, e), true);
        return;
      }

      // The device's on-board slot (0..19 for Beacon, 0..9 for Home Wi-Fi). The server queues it while the device is offline.
      if (deviceId && srvSlot !== null) {
        const payload = { slot: srvSlot, enabled: true, mac: cleanMac, name: cleanName.slice(0, 15), ...(coords ? { lat: coords.lat, lon: coords.lon } : {}) };
        try {
          await api.command(deviceId, slotCommand, payload);
        } catch {
          // The server list is saved; the device gets the slot the next time it is written (it may not have reported its settings yet).
          pendingSlots.current.delete(lower);
        }
        void qc.invalidateQueries({ queryKey: qk.settings(deviceId) });
      }

      if (peripheral) {
        const existingIdx = slotsNow?.findIndex(s => s.mac.toLowerCase() === lower) ?? -1;
        const slotIdx = existingIdx >= 0 ? slotsNow![existingIdx]!.index : (freeSlot(maxSlots, (slotsNow ?? []).map(s => s.index)) ?? 0);
        const bleRes = await writeDeviceAnchorBle(peripheral.id, kind, { index: slotIdx, enabled: true, mac: cleanMac, lat: coords?.lat ?? 0, lon: coords?.lon ?? 0, name: cleanName });
        if (bleRes.ok) {
          setBleSlots(bleRes.slots);
          setBleStatus(`${peripheral.name} (${bleRes.slots.length}/${maxSlots})`);
        } else {
          toast(t('sm_bl_failed'), true);
        }
      }
    })();
  };

  // Removed from the list at once; put back with an error if the server refuses.
  const handleDelete = () => {
    if (!editing) return;
    const item = editing;
    const lower = item.mac.toLowerCase();
    Alert.alert(t('delete'), item.name || item.mac, [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: () => {
          const prevList = qc.getQueryData<AnchorItem[]>(listKey);
          qc.setQueryData<AnchorItem[]>(listKey, prev => removeAnchor(prev, item.mac));
          setRemoving(prev => new Set(prev).add(lower));
          pendingSlots.current.delete(lower);
          setSheetOpen(false);
          const unhide = () => setRemoving(prev => { const next = new Set(prev); next.delete(lower); return next; });
          const peripheral = selectedPeripheral;
          const slotsNow = bleSlots;
          void (async () => {
            try {
              // An entry only the device holds has no server id: there is nothing to delete on the server.
              if (item.id) {
                if (kind === 'beacon') await api.deleteBeacon(item.id);
                else await api.deleteWifiAnchor(item.id);
              }
              void qc.invalidateQueries({ queryKey: listKey });
            } catch (e) {
              qc.setQueryData(listKey, prevList);
              unhide();
              hapticNotify('error');
              toast(errorMessage(t, e), true);
              return;
            }
            const srvMatch = deviceId ? serverSlots?.find(s => s.mac.toLowerCase() === lower && s.slot !== null) : undefined;
            if (deviceId && srvMatch?.slot != null) {
              try {
                if (kind === 'beacon') await api.command(deviceId, 'clear_beacon_slot', { slot: srvMatch.slot });
                else await api.command(deviceId, 'clear_home_wifi', { slot: srvMatch.slot });
              } catch {
                // Best effort: the server list no longer has it, and the slot is cleared the next time it is written.
              }
              void qc.invalidateQueries({ queryKey: qk.settings(deviceId) });
            } else {
              unhide();
            }
            const match = peripheral ? slotsNow?.find(s => s.mac.toLowerCase() === lower) : undefined;
            if (peripheral && match) {
              const res = await writeDeviceAnchorBle(peripheral.id, kind, { ...match, enabled: false });
              if (res.ok) setBleSlots(res.slots);
            }
          })();
        },
      },
    ]);
  };

  const addMenuActions =
    kind === 'beacon'
      ? [
          { key: 'qr', label: t('beacon_mode_qr'), onSelect: () => openAdd('qr') },
          { key: 'ble', label: t('beacon_mode_ble'), onSelect: () => openAdd('ble') },
          { key: 'manual', label: t('beacon_mode_manual'), onSelect: () => openAdd('manual') },
        ]
      : [
          ...(deviceId ? [{ key: 'wifi', label: t('wifi_scan_nearby'), onSelect: () => setWatchWifiOpen(true) }] : []),
          { key: 'manual', label: t('beacon_mode_manual'), onSelect: () => openAdd('manual') },
        ];

  const openAddMenu = () => {
    if (Platform.OS === 'ios') {
      const options = [...addMenuActions.map(a => a.label), t('cancel')];
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: `${t('add')} ${title}`,
          options,
          cancelButtonIndex: options.length - 1,
        },
        idx => {
          if (idx < addMenuActions.length) {
            const action = addMenuActions[idx];
            if (action) setTimeout(() => action.onSelect(), 250);
          }
        },
      );
      return;
    }
    Alert.alert(`${t('add')} ${title}`, undefined, [
      ...addMenuActions.map(a => ({ text: a.label, onPress: a.onSelect })),
      { text: t('cancel'), style: 'cancel' },
    ]);
  };

  return (
    <SafetyScreen
      header={
        <SafetyStackHeader
          title={title}
          subtitle={deviceName}
          onBack={() => router.back()}
          right={
            items.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('add')}
                onPress={openAddMenu}
                className="active:opacity-75"
                style={[styles.addBtn, { backgroundColor: c.accent }]}
              >
                <Icon name="plus" size={18} color={c.onAccent} />
              </Pressable>
            ) : undefined
          }
        />
      }
    >
      {beaconsQ.error || wifiQ.error ? (
        <Banner tone="warn" text={errorMessage(t, kind === 'beacon' ? beaconsQ.error : wifiQ.error)} />
      ) : null}

      {items.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <SafetySymbolBox icon={kind === 'beacon' ? 'beacon' : 'wifi'} tone="neutral" size={48} />
          <Txt weight="semibold" style={{ color: c.title, marginTop: 10 }}>
            {t('sm_no_data')}
          </Txt>
          <View style={{ marginTop: 14 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('add')}
              onPress={openAddMenu}
              className="active:opacity-80"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: 18,
                paddingVertical: 11,
                borderRadius: 999,
                backgroundColor: c.accent,
              }}
            >
              <Icon name="plus" size={16} color={c.onAccent} />
              <Txt weight="semibold" style={{ color: c.onAccent, fontSize: 14 }}>
                {t('add')}
              </Txt>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={[styles.listGroup, { backgroundColor: c.surface, borderColor: c.border }]}>
          {items.map((item, idx) => (
            <AnchorRow
              key={item.mac}
              item={item}
              kind={kind}
              isLast={idx === items.length - 1}
              onPress={() => openEdit(item)}
            />
          ))}
        </View>
      )}

      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSheetOpen(false)} accessibilityLabel={t('close')} />
          <View
            style={{
              backgroundColor: c.surface,
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              paddingTop: 10,
              maxHeight: '85%',
            }}
          >
            <View
              style={{
                width: 38,
                height: 4,
                borderRadius: 2,
                backgroundColor: c.border,
                alignSelf: 'center',
                marginBottom: 4,
              }}
            />
            <ScrollView
              contentContainerStyle={{ padding: 20, paddingBottom: Math.max(insets.bottom, 16) + 24, gap: 12 }}
              keyboardShouldPersistTaps="handled"
              bounces={false}
            >
          <View style={styles.sheetTop}>
            <Txt weight="bold" style={{ color: c.title, fontSize: 17 }}>
              {editing ? t('edit') : t('add')} {title}
            </Txt>
            {editing ? (
              <Pressable accessibilityRole="button" onPress={handleDelete} className="active:opacity-70">
                <Txt weight="semibold" style={{ color: c.sosText, fontSize: 14 }}>
                  {t('delete')}
                </Txt>
              </Pressable>
            ) : null}
          </View>

          {/* Contextual scanner only for the chosen scan mode */}
          {!editing && kind === 'beacon' && addMode === 'ble' ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void scanNaviBeacons()}
              disabled={scanningBeacons}
              className="active:opacity-75"
              style={[styles.scanBtn, { backgroundColor: c.surface2 }]}
            >
              {scanningBeacons ? (
                <ActivityIndicator size="small" color={c.accent} />
              ) : (
                <Icon name="bluetooth" size={16} color={c.accent} />
              )}
              <Txt variant="caption" weight="semibold" style={{ color: c.title }}>
                {scanningBeacons ? t('sm_bt_scanning') : t('sm_scan')}
              </Txt>
            </Pressable>
          ) : null}

          {!editing && kind === 'wifi' && addMode === 'wifi' && Platform.OS === 'android' ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void scanNearbyWifi()}
              disabled={scanningWifi}
              className="active:opacity-75"
              style={[styles.scanBtn, { backgroundColor: c.surface2 }]}
            >
              {scanningWifi ? (
                <ActivityIndicator size="small" color={c.accent} />
              ) : (
                <Icon name="wifi" size={16} color={c.accent} />
              )}
              <Txt variant="caption" weight="semibold" style={{ color: c.title }}>
                {scanningWifi ? t('sm_bt_scanning') : t('wifi_scan_nearby')}
              </Txt>
            </Pressable>
          ) : null}

          {beaconHits.length > 0 ? (
            <View style={{ gap: 6 }}>
              {beaconHits.map(h => {
                const hasDistinctName = h.name && h.mac && h.name.toLowerCase() !== h.mac.toLowerCase();
                return (
                  <Pressable
                    key={h.id}
                    onPress={() => {
                      if (h.mac) setMac(h.mac);
                      if (!name.trim()) setName(hasDistinctName ? h.name : `Beacon ${(h.mac ?? h.id).slice(-5).toUpperCase()}`);
                      setBeaconHits([]);
                    }}
                    className="active:opacity-75"
                    style={[styles.hitRow, { backgroundColor: c.surface2 }]}
                  >
                    <Icon name="access-point" size={16} color={c.accent} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 13.5 }}>
                        {hasDistinctName ? h.name : 'Navi Beacon'}
                      </Txt>
                      {h.mac ? (
                        <Txt variant="caption" muted style={{ fontVariant: ['tabular-nums'] }}>
                          {h.mac}
                        </Txt>
                      ) : null}
                    </View>
                    {h.rssi != null ? (
                      <Txt variant="caption" muted style={{ fontVariant: ['tabular-nums'] }}>
                        {h.rssi} dBm
                      </Txt>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {wifiHits.length > 0 ? (
            <View style={{ gap: 6 }}>
              {(showAllWifi ? wifiHits : wifiHits.slice(0, 5)).map(w => (
                <Pressable
                  key={w.bssid}
                  onPress={() => {
                    setMac(w.bssid);
                    setName(w.ssid || w.bssid);
                    setWifiHits([]);
                    setShowAllWifi(false);
                  }}
                  className="active:opacity-75"
                  style={[styles.hitRow, { backgroundColor: c.surface2 }]}
                >
                  <Icon name="wifi" size={16} color={c.accent} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 13.5 }}>
                      {w.ssid || w.bssid}
                    </Txt>
                    {w.ssid ? (
                      <Txt variant="caption" muted style={{ fontVariant: ['tabular-nums'] }}>
                        {w.bssid}
                      </Txt>
                    ) : null}
                  </View>
                </Pressable>
              ))}
              {!showAllWifi && wifiHits.length > 5 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setShowAllWifi(true)}
                  className="active:opacity-70"
                  style={{ alignSelf: 'center', paddingVertical: 6, paddingHorizontal: 12 }}
                >
                  <Txt variant="caption" weight="semibold" style={{ color: c.accent }}>
                    {t('sm_see_all', { n: wifiHits.length })}
                  </Txt>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <View style={{ gap: 6 }}>
            <Txt variant="caption" weight="semibold" muted>
              {kind === 'beacon' ? t('anchor_name_label') : t('wifi_name_label')}
            </Txt>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={kind === 'beacon' ? t('beacon_name_ph') : t('wifi_name_ph')}
              placeholderTextColor={c.text2}
              style={[styles.input, { backgroundColor: c.surface2, color: c.title }]}
            />
          </View>

          <View style={{ gap: 6 }}>
            <Txt variant="caption" weight="semibold" muted>
              {kind === 'beacon' ? t('anchor_mac_label') : t('wifi_mac_label')}
            </Txt>
            <TextInput
              value={mac}
              onChangeText={setMac}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="e9:77:9e:a0:81:5a"
              placeholderTextColor={c.text2}
              style={[styles.input, { backgroundColor: c.surface2, color: c.title }]}
            />
          </View>

          <View style={[styles.gpsBox, { backgroundColor: c.surface2 }]}>
            <View style={{ flex: 1 }}>
              <Txt variant="caption" weight="semibold" style={{ color: c.title }}>
                {formAddress || (coords ? formatCoords(coords.lat, coords.lon) : t('anchor_gps_needed'))}
              </Txt>
              {coords ? (
                <Txt variant="caption" muted style={{ marginTop: 2 }}>
                  {formatCoords(coords.lat, coords.lon)}
                </Txt>
              ) : null}
            </View>
            <Pressable onPress={() => void fetchGps()} disabled={locBusy} className="active:opacity-70">
              {locBusy ? (
                <ActivityIndicator size="small" color={c.accent} />
              ) : (
                <Icon name="crosshairs-gps" size={18} color={c.accent} />
              )}
            </Pressable>
          </View>

          <Button label={t('save')} onPress={handleSave} />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {qrOpen ? (() => {
        const { mod: cam } = loadExpoCamera();
        const CamView = cam?.CameraView;
        return (
          <Modal visible animationType="slide" onRequestClose={() => setQrOpen(false)}>
            <View style={{ flex: 1, backgroundColor: '#000' }}>
              {CamView ? (
                <CamView
                  style={StyleSheet.absoluteFill}
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={handleQr}
                />
              ) : null}
              <Pressable
                onPress={() => setQrOpen(false)}
                style={[styles.closeQr, { top: insets.top + 14 }]}
              >
                <Txt weight="semibold" style={{ color: '#fff' }}>
                  {t('close')}
                </Txt>
              </Pressable>
            </View>
          </Modal>
        );
      })() : null}
      {kind === 'wifi' && deviceId ? (
        <WatchWifiScanSheet
          visible={watchWifiOpen}
          deviceId={deviceId}
          onClose={() => setWatchWifiOpen(false)}
        />
      ) : null}
    </SafetyScreen>
  );
}

const styles = StyleSheet.create({
  addBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listGroup: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  anchorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    gap: 12,
  },
  anchorRowBody: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingRight: 12,
    gap: 8,
  },
  bleSheetBox: {
    borderRadius: 12,
    padding: 12,
  },
  bleSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  hitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 3,
  },
  macPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  emptyCard: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 28,
    alignItems: 'center',
  },
  sheetTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scanBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  input: {
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 12,
    fontSize: 15,
  },
  gpsBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    padding: 12,
  },
  closeQr: {
    position: 'absolute',
    right: 16,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
});
