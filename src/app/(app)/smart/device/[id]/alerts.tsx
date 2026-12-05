// Per-device Alerts: clean OEM-inspired chronological alert list with category filters and tap-to-view detail.
import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/parts';
import { Txt } from '@/components/ui';
import { useAlarms, usePlaceName, useZoneEvents } from '@/hooks/queries';
import { currentLang } from '@/i18n';
import { kindText } from '@/lib/alarms';
import { alertItems, type AlertItem } from '@/lib/alertList';
import { dayKey } from '@/lib/days';
import { deviceTitle, useSmartDevice } from '@/smart/hooks';
import { radius, useTheme } from '@/theme';

type Filter = 'all' | 'urgent' | 'zone' | 'device';

function formatClock(ts: string | number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function eventVisual(item: AlertItem, c: ReturnType<typeof useTheme>['c']) {
  if (item.category === 'sos') {
    return { icon: 'alert-octagon' as const, bg: c.sosWeak, fg: c.sosText };
  }
  if (item.category === 'fall') {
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

function AlertRow({
  item,
  deviceId,
  isLast,
  isVi,
}: {
  item: AlertItem;
  deviceId: string;
  isLast: boolean;
  isVi: boolean;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const place = usePlaceName(
    item.lat !== null && item.lon !== null ? { lat: item.lat, lon: item.lon, address: null } : null,
  );
  const vis = eventVisual(item, c);
  const title = eventTitle(item, t, isVi);
  const timeText = formatClock(item.ts);
  const canOpen = Boolean(item.alarm?.id);

  const onPress = canOpen
    ? () => router.push({ pathname: '/smart/device/[id]/alert/[alarm]', params: { id: deviceId, alarm: item.alarm!.id } })
    : undefined;

  return (
    <Pressable
      accessibilityRole={canOpen ? 'button' : undefined}
      onPress={onPress}
      disabled={!canOpen}
      className={canOpen ? 'active:opacity-70' : undefined}
      style={styles.row}
    >
      <View style={[styles.iconBox, { backgroundColor: vis.bg }]}>
        <Icon name={vis.icon} size={20} color={vis.fg} />
      </View>

      <View
        style={[
          styles.rowBody,
          !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
        ]}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={styles.titleLine}>
            <Txt weight="bold" numberOfLines={1} style={{ color: c.title, fontSize: 15, flex: 1 }}>
              {title}
            </Txt>
            <Txt variant="caption" muted style={{ fontVariant: ['tabular-nums'], fontSize: 12 }}>
              {timeText}
            </Txt>
          </View>
          {place ? (
            <Txt variant="caption" muted numberOfLines={1} style={{ fontSize: 13 }}>
              {place}
            </Txt>
          ) : item.lat !== null && item.lon !== null ? (
            <Txt variant="caption" muted numberOfLines={1} style={{ fontSize: 12, fontVariant: ['tabular-nums'] }}>
              {item.lat.toFixed(5)}, {item.lon.toFixed(5)}
            </Txt>
          ) : null}
        </View>
        {canOpen ? <Icon name="chevron-right" size={18} color={c.text2} /> : null}
      </View>
    </Pressable>
  );
}

type DaySection = { key: string; title: string; items: AlertItem[] };

export default function SmartAlerts() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith('vi');
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { device } = useSmartDevice(id);
  const alarms = useAlarms(id);
  const zones = useZoneEvents(id);
  const [filter, setFilter] = useState<Filter>('all');

  const deviceName = device ? deviceTitle(device) : '';

  const allItems = useMemo(
    () => alertItems(alarms.data ?? [], zones.data ?? [], id),
    [alarms.data, zones.data, id],
  );

  const filtered = useMemo(() => {
    if (filter === 'all') return allItems;
    if (filter === 'urgent') return allItems.filter(i => i.category === 'sos' || i.category === 'fall');
    if (filter === 'zone') return allItems.filter(i => i.category === 'zone');
    return allItems.filter(i => i.category !== 'sos' && i.category !== 'fall' && i.category !== 'zone');
  }, [allItems, filter]);

  const sections = useMemo<DaySection[]>(() => {
    const locale = currentLang() === 'vi' ? 'vi-VN' : 'en-GB';
    const todayKey = dayKey(new Date());
    const yest = new Date();
    yest.setDate(yest.getDate() - 1);
    const yesterdayKey = dayKey(yest);

    const map = new Map<string, AlertItem[]>();
    for (const item of filtered) {
      const k = dayKey(new Date(item.ts));
      const arr = map.get(k);
      if (arr) arr.push(item);
      else map.set(k, [item]);
    }
    return [...map.entries()].map(([k, list]) => {
      const title =
        k === todayKey
          ? isVi
            ? 'Hôm nay'
            : 'Today'
          : k === yesterdayKey
            ? isVi
              ? 'Hôm qua'
              : 'Yesterday'
            : new Date(list[0]!.ts).toLocaleDateString(locale);
      return { key: k, title, items: list };
    });
  }, [filtered, isVi]);

  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: isVi ? 'Tất cả' : 'All' },
    { key: 'urgent', label: isVi ? 'Khẩn cấp' : 'Emergency' },
    { key: 'zone', label: isVi ? 'Vùng an toàn' : 'Geofence' },
    { key: 'device', label: isVi ? 'Thiết bị' : 'Device' },
  ];

  const failed = alarms.error || zones.error;

  return (
    <View style={[styles.root, { backgroundColor: c.bg, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('back')}
          onPress={() => router.back()}
          className="active:opacity-70"
          style={styles.backBtn}
        >
          <Icon name="chevron-left" size={24} color={c.title} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt weight="bold" numberOfLines={1} style={{ color: c.title, fontSize: 18 }}>
            {t('sm_alerts')}
          </Txt>
          {deviceName ? (
            <Txt variant="caption" muted numberOfLines={1}>
              {deviceName}
            </Txt>
          ) : null}
        </View>
      </View>

      <View style={styles.filterWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {filters.map(f => {
            const active = filter === f.key;
            return (
              <Pressable
                key={f.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setFilter(f.key)}
                className="active:opacity-75"
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? c.accent : c.surface,
                    borderColor: active ? c.accent : c.border,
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
        data={sections}
        keyExtractor={s => s.key}
        refreshing={alarms.isRefetching || zones.isRefetching}
        onRefresh={() => {
          void alarms.refetch();
          void zones.refetch();
        }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: insets.bottom + 24 }}
        ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
        renderItem={({ item: s }) => (
          <View style={{ gap: 6 }}>
            <Txt variant="caption" weight="semibold" muted style={{ paddingHorizontal: 4 }}>
              {s.title}
            </Txt>
            <View style={[styles.group, { backgroundColor: c.surface, borderColor: c.border }]}>
              {s.items.map((item, idx) => (
                <AlertRow
                  key={item.key}
                  item={item}
                  deviceId={id}
                  isLast={idx === s.items.length - 1}
                  isVi={isVi}
                />
              ))}
            </View>
          </View>
        )}
        ListEmptyComponent={
          alarms.isPending ? null : (
            <View style={[styles.emptyCard, { backgroundColor: c.surface, borderColor: c.border }]}>
              <Icon name="bell-outline" size={28} color={c.text2} />
              <Txt weight="semibold" style={{ color: c.title, marginTop: 8 }}>
                {failed ? t('alerts_unavailable') : t('sm_no_data')}
              </Txt>
            </View>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 4,
    gap: 8,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterWrap: {
    paddingBottom: 8,
  },
  filterRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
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
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingRight: 12,
    gap: 8,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  emptyCard: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 32,
    alignItems: 'center',
    marginTop: 8,
  },
});
