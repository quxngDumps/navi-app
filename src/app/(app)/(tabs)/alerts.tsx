// General Alarms tab: alarms and warnings across all assigned devices (device name, alert type, street address, battery & time).
import { FlashList } from '@shopify/flash-list';
import { useQueries } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Device } from '@/api/schemas';
import { Icon } from '@/components/parts';
import { SafetyTopBar } from '@/components/safety/SafetyPrimitives';
import { Txt } from '@/components/ui';
import { qk, useDevices, usePlaceName, useZoneEvents } from '@/hooks/queries';
import { currentLang } from '@/i18n';
import { kindText } from '@/lib/alarms';
import { alertItems, type AlertItem } from '@/lib/alertList';
import { dayKey } from '@/lib/days';
import { hapticSelection } from '@/platform/haptics';
import { useApi } from '@/session/session';
import { radius, useTheme } from '@/theme';

type Filter = 'all' | 'urgent' | 'zone' | 'device';

type FleetAlert = {
  item: AlertItem;
  device: Device | undefined;
  deviceId: string;
  deviceName: string;
  battery: number | null;
};

type ListRow =
  | { type: 'day'; key: string; label: string }
  | { type: 'event'; key: string; entry: FleetAlert };

function formatClock(ts: string | number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function eventVisual(item: AlertItem, c: ReturnType<typeof useTheme>['c']) {
  if (item.category === 'sos') {
    return { icon: 'alert-octagon' as const, bg: c.sosWeak, fg: c.sosText };
  }
  if (item.category === 'fall' || item.kinds.includes('NO_MOTION')) {
    return { icon: 'account-alert' as const, bg: c.sosWeak, fg: c.sosText };
  }
  if (item.category === 'zone') {
    const enter = item.zone?.kind === 'enter' || item.kinds.includes('ENTER_FENCE');
    return {
      icon: enter ? ('map-marker-check' as const) : ('map-marker-alert' as const),
      bg: enter ? c.okWeak : c.accentWeak,
      fg: enter ? c.ok : c.accent,
    };
  }
  if (item.category === 'battery') {
    return { icon: 'battery-alert' as const, bg: c.sosWeak, fg: c.sosText };
  }
  return { icon: 'bell-outline' as const, bg: c.surface2, fg: c.text2 };
}

function eventTitle(item: AlertItem, t: ReturnType<typeof useTranslation>['t'], isVi: boolean): string {
  if (item.zone) {
    const action =
      item.zone.kind === 'enter'
        ? isVi
          ? 'Vào vùng'
          : 'Entered'
        : isVi
          ? 'Ra khỏi vùng'
          : 'Left';
    return item.zone.zone_name ? `${action} "${item.zone.zone_name}"` : action;
  }
  if (item.kinds.length > 0) {
    return item.kinds.map(k => kindText(t, k)).join(', ');
  }
  return t('sm_alerts');
}

function FleetAlertRow({
  entry,
  isVi,
  onPress,
}: {
  entry: FleetAlert;
  isVi: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { item, device, deviceName, battery } = entry;
  const vis = eventVisual(item, c);
  const title = eventTitle(item, t, isVi);
  const pos =
    item.lat != null && item.lon != null
      ? { lat: item.lat, lon: item.lon }
      : device?.position?.lat != null && device?.position?.lon != null
        ? { lat: device.position.lat, lon: device.position.lon }
        : null;
  const address = usePlaceName(pos);
  const lowBat = battery != null && battery <= 20;

  return (
    <Pressable
      onPress={onPress}
      className="active:opacity-80"
      style={[
        styles.row,
        {
          backgroundColor: c.surface,
          borderColor: c.border,
          borderWidth: StyleSheet.hairlineWidth,
        },
      ]}
    >
      <View style={[styles.iconBadge, { backgroundColor: vis.bg }]}>
        <Icon name={vis.icon} size={20} color={vis.fg} />
      </View>

      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <View style={styles.topLine}>
          <Txt weight="bold" numberOfLines={1} style={{ color: c.title, fontSize: 15, flex: 1 }}>
            {deviceName}
          </Txt>
          <View style={styles.metaRight}>
            {battery != null ? (
              <View style={[styles.batPill, { backgroundColor: lowBat ? c.sosWeak : c.surface2 }]}>
                <Icon
                  name={lowBat ? 'battery-20' : 'battery-70'}
                  size={12}
                  color={lowBat ? c.sosText : c.text2}
                />
                <Txt
                  variant="caption"
                  weight="semibold"
                  style={{ color: lowBat ? c.sosText : c.text2, fontSize: 11 }}
                >
                  {battery}%
                </Txt>
              </View>
            ) : null}
            <Txt variant="caption" muted style={{ fontSize: 12 }}>
              {formatClock(item.ts)}
            </Txt>
          </View>
        </View>

        <Txt weight="semibold" numberOfLines={1} style={{ color: vis.fg, fontSize: 13.5 }}>
          {title}
        </Txt>

        {address ? (
          <View style={styles.addrLine}>
            <Icon name="map-marker-outline" size={13} color={c.text2} />
            <Txt variant="caption" muted numberOfLines={2} style={{ flex: 1, fontSize: 12.5, lineHeight: 17 }}>
              {address}
            </Txt>
          </View>
        ) : pos ? (
          <View style={styles.addrLine}>
            <Icon name="map-marker-outline" size={13} color={c.text2} />
            <Txt variant="caption" muted numberOfLines={1} style={{ flex: 1, fontSize: 12 }}>
              {pos.lat.toFixed(5)}, {pos.lon.toFixed(5)}
            </Txt>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

export default function AllAlertsTab() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const api = useApi();
  const isVi = currentLang() === 'vi';
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(false);

  const devicesQ = useDevices();
  const devices = useMemo(() => devicesQ.data ?? [], [devicesQ.data]);
  const deviceMap = useMemo(() => new Map(devices.map(d => [d.id, d])), [devices]);

  const alarmQueries = useQueries({
    queries: devices.map(d => ({
      queryKey: qk.alarms(d.id),
      queryFn: () => api.alarms(d.id),
      staleTime: 15_000,
    })),
  });
  const zonesQ = useZoneEvents(undefined);

  const allEntries = useMemo<FleetAlert[]>(() => {
    const out: FleetAlert[] = [];
    devices.forEach((dev, idx) => {
      const alarms = alarmQueries[idx]?.data ?? [];
      const devZones = (zonesQ.data ?? []).filter(z => z.device === dev.id);
      const items = alertItems(alarms, devZones, dev.id);
      for (const item of items) {
        out.push({
          item,
          device: dev,
          deviceId: dev.id,
          deviceName: dev.name || dev.id,
          battery: dev.battery ?? null,
        });
      }
    });
    // Include any zone events whose device wasn't matched above
    const knownIds = new Set(devices.map(d => d.id));
    const orphanZones = (zonesQ.data ?? []).filter(z => z.device && !knownIds.has(z.device));
    for (const item of alertItems([], orphanZones, '')) {
      const did = item.zone?.device ?? '';
      const dev = deviceMap.get(did);
      out.push({
        item,
        device: dev,
        deviceId: did,
        deviceName: dev?.name || did || t('device_fallback'),
        battery: dev?.battery ?? null,
      });
    }
    return out.sort((a, b) => new Date(b.item.ts).getTime() - new Date(a.item.ts).getTime());
  }, [alarmQueries, deviceMap, devices, t, zonesQ.data]);

  const filtered = useMemo(() => {
    if (filter === 'all') return allEntries;
    if (filter === 'urgent') {
      return allEntries.filter(
        e => e.item.severity === 'critical' || e.item.category === 'sos' || e.item.category === 'fall' || e.item.kinds.includes('NO_MOTION'),
      );
    }
    if (filter === 'zone') return allEntries.filter(e => e.item.category === 'zone');
    return allEntries.filter(
      e => e.item.category !== 'sos' && e.item.category !== 'fall' && e.item.category !== 'zone' && !e.item.kinds.includes('NO_MOTION'),
    );
  }, [allEntries, filter]);

  const rows = useMemo<ListRow[]>(() => {
    const now = new Date();
    const todayKey = dayKey(now);
    const yest = new Date(now);
    yest.setDate(yest.getDate() - 1);
    const yestKey = dayKey(yest);
    const out: ListRow[] = [];
    let currentDay = '';
    for (const entry of filtered) {
      const d = new Date(entry.item.ts);
      const dk = dayKey(d);
      if (dk !== currentDay) {
        currentDay = dk;
        const label =
          dk === todayKey
            ? isVi
              ? 'Hôm nay'
              : 'Today'
            : dk === yestKey
              ? isVi
                ? 'Hôm qua'
                : 'Yesterday'
              : d.toLocaleDateString(isVi ? 'vi-VN' : 'en-US', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                });
        out.push({ type: 'day', key: `day:${dk}`, label });
      }
      out.push({ type: 'event', key: `${entry.deviceId}:${entry.item.key}`, entry });
    }
    return out;
  }, [filtered, isVi]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        devicesQ.refetch(),
        zonesQ.refetch(),
        ...alarmQueries.map(q => q.refetch()),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const filters: { id: Filter; label: string }[] = [
    { id: 'all', label: isVi ? 'Tất cả' : 'All' },
    { id: 'urgent', label: isVi ? 'Khẩn cấp' : 'Urgent' },
    { id: 'zone', label: isVi ? 'Vùng an toàn' : 'Safe zones' },
    { id: 'device', label: isVi ? 'Thiết bị' : 'Device' },
  ];

  return (
    <View style={[styles.screen, { backgroundColor: c.bg, paddingTop: insets.top }]}>
      <SafetyTopBar title={t('sm_alerts')} hideSettings />

      <View style={styles.filterWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {filters.map(f => {
            const active = filter === f.id;
            return (
              <Pressable
                key={f.id}
                onPress={() => {
                  if (filter !== f.id) hapticSelection();
                  setFilter(f.id);
                }}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? c.accent : c.surface,
                    borderColor: active ? c.accent : c.border,
                    borderWidth: StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <Txt
                  variant="caption"
                  weight="semibold"
                  style={{ color: active ? c.onAccent : c.title, fontSize: 13 }}
                >
                  {f.label}
                </Txt>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlashList
        data={rows}
        keyExtractor={item => item.key}
        getItemType={item => item.type}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 4,
          paddingBottom: Math.max(insets.bottom, 24) + 84,
        }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={c.accent} />
        }
        renderItem={({ item }) => {
          if (item.type === 'day') {
            return (
              <Txt
                variant="caption"
                weight="semibold"
                muted
                style={styles.dayHeader}
              >
                {item.label}
              </Txt>
            );
          }
          return (
            <FleetAlertRow
              entry={item.entry}
              isVi={isVi}
              onPress={() => {
                if (item.entry.deviceId) {
                  router.push(`/device-map?id=${encodeURIComponent(item.entry.deviceId)}` as Href);
                }
              }}
            />
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <View style={[styles.emptyIcon, { backgroundColor: c.surface2 }]}>
              <Icon name="bell-check-outline" size={28} color={c.text2} />
            </View>
            <Txt weight="semibold" style={{ color: c.title, fontSize: 16 }}>
              {isVi ? 'Chưa có cảnh báo' : 'No alerts yet'}
            </Txt>
            <Txt variant="caption" muted style={{ textAlign: 'center', maxWidth: 260 }}>
              {isVi
                ? 'Cảnh báo SOS, té ngã, vùng an toàn và pin yếu từ tất cả thiết bị sẽ hiện tại đây.'
                : 'SOS, fall, safe zone, and low battery alerts from all devices appear here.'}
            </Txt>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  filterWrap: { paddingVertical: 8 },
  filterRow: { paddingHorizontal: 16, gap: 8 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  dayHeader: {
    marginTop: 14,
    marginBottom: 8,
    marginLeft: 2,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    fontSize: 11.5,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    marginBottom: 10,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  batPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  addrLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
    marginTop: 1,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 64,
    paddingHorizontal: 24,
    gap: 10,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
});
