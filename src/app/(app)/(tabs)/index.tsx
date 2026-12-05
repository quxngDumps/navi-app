import { useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Device } from '@/api/schemas';
import { Icon } from '@/components/parts';
import { Banner, Txt } from '@/components/ui';
import { qk, useDevices } from '@/hooks/queries';
import { ago, errorMessage } from '@/lib/format';
import { useApi } from '@/session/session';
import { selectWatch } from '@/state/selection';
import { useTheme } from '@/theme';

function formatDeviceTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function batteryIconName(pct: number): 'battery' | 'battery-70' | 'battery-40' | 'battery-outline' {
  if (pct >= 80) return 'battery';
  if (pct >= 45) return 'battery-70';
  if (pct >= 20) return 'battery-40';
  return 'battery-outline';
}

function DeviceListRow({ device, isLast }: { device: Device; isLast: boolean }) {
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith('vi');
  const { c, isDark } = useTheme();
  const qc = useQueryClient();
  const api = useApi();
  const online = device.online;
  const battery = device.battery;
  const lowBat = battery !== null && battery <= 20;
  const name = device.name || device.imei || device.id;
  const imei = device.imei || device.id;
  const tsIso = device.position?.ts ?? device.last_seen ?? null;
  const tsText = formatDeviceTime(tsIso) ?? ago(t, tsIso);
  const onlineBg = isDark ? 'rgba(74, 222, 128, 0.16)' : '#E6F4EA';
  const statusLabel = online ? (isVi ? 'Trực tuyến' : 'Online') : isVi ? 'Ngoại tuyến' : 'Offline';

  const prefetch = () => {
    void qc.prefetchQuery({ queryKey: qk.settings(device.id), queryFn: () => api.settings(device.id), staleTime: 30_000 });
    void qc.prefetchQuery({ queryKey: qk.zones, queryFn: () => api.zones(), staleTime: 30_000 });
  };

  const open = () => {
    selectWatch(device.id);
    router.push(`/device-map?id=${encodeURIComponent(device.id)}` as Href);
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${statusLabel}`}
      onPressIn={prefetch}
      onPress={open}
      className="active:opacity-70"
      style={styles.row}
    >
      <View
        style={[
          styles.pinWrap,
          { backgroundColor: online ? onlineBg : c.surface2 },
          !online && { opacity: 0.6 },
        ]}
      >
        <Icon name="map-marker" size={22} color={online ? c.ok : c.text2} />
        {online ? (
          <View style={[styles.liveDot, { backgroundColor: c.ok, borderColor: c.surface }]} />
        ) : null}
      </View>

      <View
        style={[
          styles.body,
          !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
          !online && { opacity: 0.65 },
        ]}
      >
        <View style={styles.textCol}>
          <View style={styles.nameRow}>
            <Txt
              weight="bold"
              numberOfLines={1}
              style={{ color: online ? c.title : c.text2, fontSize: 15.5, lineHeight: 20, flexShrink: 1 }}
            >
              {name}
            </Txt>
            <View style={[styles.statusPill, { backgroundColor: online ? onlineBg : c.surface2 }]}>
              <Txt
                variant="caption"
                weight="semibold"
                style={{ color: online ? c.ok : c.text2, fontSize: 11, lineHeight: 14 }}
              >
                {statusLabel}
              </Txt>
            </View>
          </View>

          <View style={styles.imeiRow}>
            <Txt
              variant="caption"
              numberOfLines={1}
              style={{
                color: online ? c.text : c.text2,
                fontSize: 13,
                fontVariant: ['tabular-nums'],
              }}
            >
              {imei}
            </Txt>
            {online && battery !== null ? (
              <View style={styles.batInline}>
                <Icon
                  name={batteryIconName(battery)}
                  size={15}
                  color={lowBat ? c.sosText : c.ok}
                />
                <Txt
                  variant="caption"
                  weight="semibold"
                  style={{
                    color: lowBat ? c.sosText : c.ok,
                    fontSize: 12.5,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {battery}%
                </Txt>
              </View>
            ) : null}
          </View>

          <Txt
            variant="caption"
            muted
            numberOfLines={1}
            style={{ fontSize: 12, fontVariant: ['tabular-nums'], marginTop: 1 }}
          >
            {tsText}
          </Txt>
        </View>

        <Icon name="chevron-right" size={18} color={c.text2} />
      </View>
    </Pressable>
  );
}

export default function MyDevicesTab() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const devicesQ = useDevices();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const list = devicesQ.data ?? [];
    const q = query.trim().toLowerCase();
    const matched = !q
      ? list
      : list.filter(
          d =>
            (d.name ?? '').toLowerCase().includes(q) ||
            (d.imei ?? '').toLowerCase().includes(q) ||
            d.id.toLowerCase().includes(q),
        );
    return [...matched].sort((a, b) => Number(b.online) - Number(a.online));
  }, [devicesQ.data, query]);

  return (
    <View style={[styles.root, { backgroundColor: c.bg, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Txt variant="h2" weight="bold" style={{ color: c.title, fontSize: 22, flex: 1 }}>
          {t('sm_my_devices')}
        </Txt>
      </View>

      <View style={styles.searchWrap}>
        <View style={[styles.searchBox, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Icon name="magnify" size={17} color={c.text2} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('sm_my_devices')}
            placeholderTextColor={c.text2}
            style={[styles.searchInput, { color: c.title }]}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 2,
          paddingBottom: insets.bottom + 96,
        }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={devicesQ.isRefetching}
            onRefresh={() => void devicesQ.refetch()}
            tintColor={c.accent}
          />
        }
      >
        {devicesQ.error ? (
          <View style={{ marginBottom: 10 }}>
            <Banner tone="warn" text={errorMessage(t, devicesQ.error)} />
          </View>
        ) : null}

        {filtered.length === 0 ? (
          devicesQ.isPending ? null : (
            <View style={[styles.empty, { backgroundColor: c.surface, borderColor: c.border }]}>
              <Icon name="radar" size={28} color={c.text2} />
              <Txt weight="semibold" style={{ color: c.title, marginTop: 8 }}>
                {t('sm_no_data')}
              </Txt>
            </View>
          )
        ) : (
          <View style={[styles.group, { backgroundColor: c.surface, borderColor: c.border }]}>
            {filtered.map((item, idx) => (
              <DeviceListRow
                key={item.id}
                device={item}
                isLast={idx === filtered.length - 1}
              />
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 8,
    gap: 12,
  },
  addBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    paddingVertical: 0,
  },
  group: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    gap: 12,
  },
  pinWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  liveDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 11,
    height: 11,
    borderRadius: 5.5,
    borderWidth: 2,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  body: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingRight: 12,
    gap: 8,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  imeiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  batInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 8,
  },
});
