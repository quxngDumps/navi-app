// Watch-based "Nearby Navi Wi-Fi" scanner (EView protocol 3.4.1B via server).
// Starts POST /api/command { command: 'scan_wifi', args: { min_rssi: -90 } } and polls GET /api/wifi_scan every 2s.
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { DeviceSettings, WifiScanNetwork } from '@/api/schemas';
import { Icon } from '@/components/parts';
import { toast } from '@/components/Toast';
import { Txt } from '@/components/ui';
import { qk, useDevice, useDeviceSettings } from '@/hooks/queries';
import { removeAnchor, upsertAnchor, withAnchorId } from '@/lib/anchorCache';
import { errorMessage } from '@/lib/format';
import { hapticNotify, hapticSelection } from '@/platform/haptics';
import { useApi } from '@/session/session';
import { radius, useTheme } from '@/theme';

const POLL_MS = 2_000;
const MAX_SCAN_MS = 30_000;
const IDLE_GROWTH_MS = 6_000;
const MAX_HOME_WIFI = 10;

/** Truncate SSID to <= 15 UTF-8 bytes as required by EView set_home_wifi. */
function truncateUtf8Bytes(str: string, maxBytes: number): string {
  const trimmed = str.trim();
  if (!trimmed) return '';
  let bytes = 0;
  let out = '';
  for (const ch of trimmed) {
    const code = ch.codePointAt(0) ?? 0;
    const len = code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
    if (bytes + len > maxBytes) break;
    bytes += len;
    out += ch;
  }
  return out;
}

export function WatchWifiScanSheet({
  visible,
  deviceId,
  onClose,
}: {
  visible: boolean;
  deviceId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const api = useApi();
  const qc = useQueryClient();
  const deviceQ = useDevice(deviceId, visible && Boolean(deviceId));
  const settingsQ = useDeviceSettings(deviceId, visible && Boolean(deviceId));

  const [scanning, setScanning] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [networks, setNetworks] = useState<WifiScanNetwork[]>([]);
  const [selectedMac, setSelectedMac] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRunRef = useRef(0);

  const stopPolling = useCallback(() => {
    activeRunRef.current += 1;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setScanning(false);
  }, []);

  const usedSlots = useMemo(() => {
    const used = new Set<number>();
    const srv = settingsQ.data?.settings.home_wifi_slots ?? [];
    for (const s of srv) {
      if (s.slot != null && s.slot >= 0 && s.slot < MAX_HOME_WIFI && s.mac) {
        used.add(s.slot);
      }
    }
    for (const n of networks) {
      if (n.slot != null && n.slot >= 0 && n.slot < MAX_HOME_WIFI) {
        used.add(n.slot);
      }
    }
    return used;
  }, [networks, settingsQ.data?.settings.home_wifi_slots]);

  const freeSlots = useMemo(() => {
    const list: number[] = [];
    for (let i = 0; i < MAX_HOME_WIFI; i++) {
      if (!usedSlots.has(i)) list.push(i);
    }
    return list;
  }, [usedSlots]);

  const selectedCount = selectedMac ? 1 : 0;

  const startScan = useCallback(async () => {
    if (!deviceId) return;
    stopPolling();
    const runId = activeRunRef.current;
    setErrorText(null);
    setNetworks([]);
    setSelectedMac(null);
    setScanning(true);

    try {
      const cmdRes = await api.command(deviceId, 'scan_wifi', { min_rssi: -90 });
      if (activeRunRef.current !== runId) return;

      if (!cmdRes.sent) {
        setScanning(false);
        setErrorText('Thiết bị đang ngoại tuyến');
        return;
      }

      const after = cmdRes.after_event ?? 0;
      const startedAt = Date.now();
      let lastGrowthAt = startedAt;
      let maxCount = 0;

      const poll = async () => {
        if (activeRunRef.current !== runId) return;
        try {
          const res = await api.wifiScan(deviceId, after);
          if (activeRunRef.current !== runId) return;

          if (res.result !== null && res.result !== 0) {
            setScanning(false);
            setErrorText('Thiết bị không hỗ trợ quét Wi-Fi');
            return;
          }

          const list = res.networks ?? [];
          setNetworks(list);
          if (list.length > maxCount) {
            maxCount = list.length;
            lastGrowthAt = Date.now();
          }

          const now = Date.now();
          const timedOut = now - startedAt >= MAX_SCAN_MS;
          const settled = maxCount > 0 && now - lastGrowthAt >= IDLE_GROWTH_MS;
          if (timedOut || settled) {
            setScanning(false);
            return;
          }
        } catch (e) {
          if (activeRunRef.current !== runId) return;
          setScanning(false);
          setErrorText(errorMessage(t, e));
          return;
        }

        timerRef.current = setTimeout(() => {
          void poll();
        }, POLL_MS);
      };

      timerRef.current = setTimeout(() => {
        void poll();
      }, POLL_MS);
    } catch (e) {
      if (activeRunRef.current !== runId) return;
      setScanning(false);
      setErrorText(errorMessage(t, e));
    }
  }, [api, deviceId, stopPolling, t]);

  useEffect(() => {
    if (!visible || !deviceId) {
      return () => stopPolling();
    }
    const id = setTimeout(() => {
      void startScan();
    }, 0);
    return () => {
      clearTimeout(id);
      stopPolling();
    };
  }, [deviceId, startScan, stopPolling, visible]);

  const toggleNetwork = (net: WifiScanNetwork) => {
    if (net.slot !== null) return;
    const key = net.mac.toLowerCase();
    const isChecked = selectedMac === key;
    if (!isChecked && usedSlots.size >= MAX_HOME_WIFI) {
      toast('Tối đa 10 Wi-Fi nhà', true);
      return;
    }
    hapticSelection();
    setSelectedMac(isChecked ? null : key);
  };

  type Anchor = { id?: string; name: string; mac: string; lat?: number | null; lon?: number | null };

  // Cleared on screen at once; the device slot and the server list follow, and come back if the device command fails.
  const handleRemoveExisting = (net: WifiScanNetwork) => {
    if (net.slot === null) return;
    const slot = net.slot;
    Alert.alert(t('delete'), `${net.name || 'Mạng ẩn'}\n${net.mac}`, [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: () => {
          const prevAnchors = qc.getQueryData<Anchor[]>(qk.wifiAnchors);
          const prevSettings = qc.getQueryData<DeviceSettings>(qk.settings(deviceId));
          const anchorId = prevAnchors?.find(x => x.mac.toLowerCase() === net.mac.toLowerCase())?.id;
          setNetworks(prev => prev.map(item => (item.mac.toLowerCase() === net.mac.toLowerCase() ? { ...item, slot: null } : item)));
          qc.setQueryData<Anchor[]>(qk.wifiAnchors, prev => removeAnchor(prev, net.mac));
          qc.setQueryData<DeviceSettings>(qk.settings(deviceId), prev =>
            prev ? { ...prev, settings: { ...prev.settings, home_wifi_slots: (prev.settings.home_wifi_slots ?? []).filter(s => s.slot !== slot) } } : prev,
          );
          hapticNotify('success');
          void (async () => {
            try {
              await api.command(deviceId, 'clear_home_wifi', { slot });
            } catch (e) {
              setNetworks(prev => prev.map(item => (item.mac.toLowerCase() === net.mac.toLowerCase() ? { ...item, slot } : item)));
              qc.setQueryData(qk.wifiAnchors, prevAnchors);
              qc.setQueryData(qk.settings(deviceId), prevSettings);
              hapticNotify('error');
              toast(errorMessage(t, e), true);
              return;
            }
            if (anchorId) await api.deleteWifiAnchor(anchorId).catch(() => {});
            void qc.invalidateQueries({ queryKey: qk.wifiAnchors });
          })();
        },
      },
    ]);
  };

  // Shown on the Navi Wi-Fi page at once; the device command and the server list follow in the background.
  const handleSave = () => {
    const net = selectedMac ? networks.find(n => n.slot === null && n.mac.toLowerCase() === selectedMac) : undefined;
    if (!net) return;
    const slot = freeSlots[0];
    if (slot === undefined) {
      toast(t('anchor_slots_full', { n: 10 }), true);
      return;
    }
    const pos = deviceQ.data?.position;
    const hasPos = pos?.lat != null && pos?.lon != null;
    const cleanName = truncateUtf8Bytes(net.name || net.mac.slice(-8), 15);
    const displayName = net.name || cleanName;
    const entry: Anchor = { name: displayName, mac: net.mac, lat: hasPos ? pos!.lat! : 0, lon: hasPos ? pos!.lon! : 0 };
    const prevAnchors = qc.getQueryData<Anchor[]>(qk.wifiAnchors);
    const prevSettings = qc.getQueryData<DeviceSettings>(qk.settings(deviceId));
    qc.setQueryData<Anchor[]>(qk.wifiAnchors, prev => upsertAnchor(prev, entry));
    qc.setQueryData<DeviceSettings>(qk.settings(deviceId), prev => {
      if (!prev) return prev;
      const existing = prev.settings.home_wifi_slots ?? [];
      const nextSlot = { slot, enabled: true, mac: net.mac, name: displayName, lat: hasPos ? pos!.lat! : null, lon: hasPos ? pos!.lon! : null };
      const filtered = existing.filter(s => s.slot !== slot && s.mac.toLowerCase() !== net.mac.toLowerCase());
      return { ...prev, settings: { ...prev.settings, home_wifi_slots: [...filtered, nextSlot] } };
    });
    hapticNotify('success');
    toast(t('saved'));
    onClose();
    void (async () => {
      try {
        await api.command(deviceId, 'set_home_wifi', { slot, enabled: 1, mac: net.mac, name: cleanName, ...(hasPos ? { lat: pos!.lat!, lon: pos!.lon! } : {}) });
      } catch (e) {
        qc.setQueryData(qk.wifiAnchors, prevAnchors);
        qc.setQueryData(qk.settings(deviceId), prevSettings);
        hapticNotify('error');
        toast(errorMessage(t, e), true);
        return;
      }
      const id = await api.saveWifiAnchor(entry as { name: string; mac: string; lat: number; lon: number }).catch(() => null);
      qc.setQueryData<Anchor[]>(qk.wifiAnchors, prev => withAnchorId(prev, net.mac, id));
      // No settings refetch here: the server copy only gains the slot when the device reports, and a refetch now would hide it.
      void qc.invalidateQueries({ queryKey: qk.wifiAnchors });
    })();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('close')} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: c.surface,
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              paddingBottom: Math.max(insets.bottom, 16) + 12,
            },
          ]}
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
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Txt weight="bold" style={{ color: c.title, fontSize: 17 }}>
              Quét Wi-Fi gần đây
            </Txt>
            <Txt variant="caption" muted style={{ marginTop: 2 }}>
              Tối đa 10 Wi-Fi nhà ({usedSlots.size + selectedCount}/10)
            </Txt>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => void startScan()}
            disabled={scanning}
            className="active:opacity-70"
            style={[styles.rescanBtn, { backgroundColor: c.surface2 }]}
          >
            {scanning ? (
              <ActivityIndicator size="small" color={c.accent} />
            ) : (
              <Icon name="refresh" size={16} color={c.accent} />
            )}
            <Txt variant="caption" weight="semibold" style={{ color: c.title }}>
              {scanning ? 'Đang quét…' : 'Quét lại'}
            </Txt>
          </Pressable>
        </View>

        {errorText ? (
          <View style={[styles.msgBox, { backgroundColor: c.sosWeak }]}>
            <Icon name="alert-circle-outline" size={18} color={c.sosText} />
            <Txt variant="caption" weight="semibold" style={{ color: c.sosText, flex: 1 }}>
              {errorText}
            </Txt>
          </View>
        ) : null}

        <ScrollView style={styles.list} contentContainerStyle={{ gap: 8 }}>
          {networks.map(net => {
            const added = net.slot !== null;
            const checked = selectedMac === net.mac.toLowerCase();
            const bandLabel = net.band === '5' ? '5 GHz' : '2.4 GHz';
            return (
              <Pressable
                key={net.mac}
                onPress={() => (added ? handleRemoveExisting(net) : toggleNetwork(net))}
                className="active:opacity-80"
                style={[
                  styles.netRow,
                  {
                    backgroundColor: checked ? c.accentWeak : c.surface2,
                    borderColor: checked ? c.accent : c.border,
                    borderWidth: checked ? 1.5 : StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <Icon
                  name={
                    added
                      ? 'check-circle'
                      : checked
                        ? 'radiobox-marked'
                        : 'radiobox-blank'
                  }
                  size={22}
                  color={added ? c.ok : checked ? c.accent : c.text2}
                />

                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <View style={styles.nameLine}>
                    <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 14, flex: 1 }}>
                      {net.name || 'Mạng ẩn'}
                    </Txt>
                    <View
                      style={[
                        styles.statusPill,
                        { backgroundColor: added ? c.okWeak : c.surface },
                      ]}
                    >
                      <Txt
                        variant="caption"
                        weight="semibold"
                        style={{ color: added ? c.ok : c.text2, fontSize: 11 }}
                      >
                        {added ? 'Đã thêm' : 'Chưa thêm'}
                      </Txt>
                    </View>
                  </View>

                  <View style={styles.metaLine}>
                    <Txt variant="caption" muted style={{ fontVariant: ['tabular-nums'], fontSize: 11.5 }}>
                      {net.mac}
                    </Txt>
                    <Txt variant="caption" muted style={{ fontSize: 11.5 }}>
                      {bandLabel}
                    </Txt>
                    {net.rssi != null ? (
                      <Txt variant="caption" weight="semibold" style={{ color: c.title, fontSize: 11.5 }}>
                        {net.rssi} dBm
                      </Txt>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            );
          })}

          {!scanning && !errorText && networks.length === 0 ? (
            <View style={styles.emptyBox}>
              <Icon name="wifi-off" size={26} color={c.text2} />
              <Txt variant="caption" muted style={{ textAlign: 'center' }}>
                Chưa tìm thấy mạng Wi-Fi nào xung quanh thiết bị.
              </Txt>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            className="active:opacity-75"
            style={[styles.cancelBtn, { backgroundColor: c.surface2 }]}
          >
            <Txt weight="semibold" style={{ color: c.title }}>
              {t('cancel')}
            </Txt>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={selectedCount === 0}
            onPress={handleSave}
            className="active:opacity-80"
            style={[
              styles.saveBtn,
              {
                backgroundColor: c.accent,
                opacity: selectedCount === 0 ? 0.5 : 1,
              },
            ]}
          >
            <Txt weight="bold" style={{ color: c.onAccent }}>
              {selectedCount > 0 ? `Lưu (${selectedCount})` : 'Lưu'}
            </Txt>
          </Pressable>
        </View>
      </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: {
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 12,
    maxHeight: '85%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rescanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  msgBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
  },
  list: {
    maxHeight: 360,
  },
  netRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    gap: 8,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    flex: 2,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
