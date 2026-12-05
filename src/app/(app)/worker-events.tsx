// Navi Safety Worker Events stack route: chronological event & incident timeline for one worker.
// Pushed from /worker so the supervisor gets a dedicated stack screen with a real Back button.
import { FlashList } from '@shopify/flash-list';
import * as Haptics from 'expo-haptics';
import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { QueryRecovery } from '@/components/QueryRecovery';
import { SafetyScreen, SafetyStackHeader } from '@/components/safety/SafetyChrome';
import { PhIcon } from '@/components/safety/PhIcon';
import { SectionHeader } from '@/components/safety/SafetyPrimitives';
import { SafetyTimelineRow } from '@/components/safety/SafetyTimelineRow';
import { StateView } from '@/components/safety/StateView';
import { Txt } from '@/components/ui';
import { useAlarms, useDevice, useDevices, useZoneEvents, useZones } from '@/hooks/queries';
import { useIncidentNow } from '@/hooks/useIncidents';
import { useWearer } from '@/hooks/useWearer';
import { currentLang } from '@/i18n';
import { alertItems, filterAlerts, groupAlertItems, needsReview, summarizeAlertItems, type AlertFilter, type AlertItem } from '@/lib/alertList';
import { dayKey } from '@/lib/days';
import { siteOf as zoneSiteOf } from '@/lib/safetySites';
import { useHandling, useProfiles } from '@/state/profiles';
import { useSelectedWatch } from '@/state/selection';
import { useServerIncidents } from '@/state/serverIncidents';
import { useTheme } from '@/theme';
import type { PhName } from '@/theme/phosphor';

type TimelineEntry =
  | { type: 'day'; key: string; label: string; icon: PhName }
  | { type: 'event'; key: string; item: AlertItem; first: boolean; last: boolean };

const FILTERS: { value: AlertFilter; labelKey: 'f_all' | 'f_fall' | 'f_zone' | 'f_battery' | 'f_other'; fixed?: string; icon: PhName }[] = [
  { value: 'all', labelKey: 'f_all', icon: 'list' },
  { value: 'sos', labelKey: 'f_all', fixed: 'SOS', icon: 'siren' },
  { value: 'fall', labelKey: 'f_fall', icon: 'fall' },
  { value: 'zone', labelKey: 'f_zone', icon: 'geofence' },
  { value: 'battery', labelKey: 'f_battery', icon: 'batteryLow' },
  { value: 'other', labelKey: 'f_other', icon: 'info' },
];

export default function WorkerEventsScreen() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const focused = useIsFocused();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const devices = useDevices(focused);
  const direct = useDevice(id);
  const fallback = useSelectedWatch(devices.data);
  // With an id in the link, never show someone else's events while it loads: the selected watch is only for no id.
  const device = direct.data ?? (id ? null : fallback);
  const wearer = useWearer(device ?? null);
  const profiles = useProfiles();
  const siteZones = useZones(focused);
  const alarms = useAlarms(device?.id);
  const zones = useZoneEvents(device?.id);
  const handling = useHandling();
  const serverIncidents = useServerIncidents();
  const [filter, setFilter] = useState<AlertFilter>('all');

  const data = useMemo(() => alarms.data ?? [], [alarms.data]);
  const zoneData = useMemo(() => zones.data ?? [], [zones.data]);
  const now = useIncidentNow(data);

  const items = useMemo(() => {
    if (!device) return [];
    void serverIncidents.updatedAt;
    const all = alertItems(data, zoneData, device.id, handling, now);
    const summaries = summarizeAlertItems(all);
    const selected = filterAlerts(summaries, filter);
    return groupAlertItems(selected)
      .map(item => ({ ...item, section: needsReview(item) ? 'review' : dayKey(new Date(item.ts)) }))
      .sort((a, b) => Number(needsReview(b)) - Number(needsReview(a)) || Date.parse(b.ts) - Date.parse(a.ts));
  }, [device, data, zoneData, handling, now, filter, serverIncidents.updatedAt]);

  const entries = useMemo<TimelineEntry[]>(() => {
    const out: TimelineEntry[] = [];
    let i = 0;
    while (i < items.length) {
      const section = items[i]!.section;
      let j = i;
      while (j < items.length && items[j]!.section === section) j++;
      const label =
        section === 'review'
          ? t('safety_active_all')
          : t('alerts_day', { day: new Date(items[i]!.ts).toLocaleDateString(currentLang() === 'vi' ? 'vi-VN' : 'en-GB') });
      out.push({ type: 'day', key: `d:${section}:${i}`, label, icon: section === 'review' ? 'siren' : 'history' });
      for (let k = i; k < j; k++) {
        out.push({
          type: 'event',
          key: `e:${items[k]!.key}`,
          item: items[k]!,
          first: k === i,
          last: k === j - 1,
        });
      }
      i = j;
    }
    return out;
  }, [items, t]);

  const site = device
    ? zoneSiteOf(device, siteZones.data ?? [], now)?.name ?? profiles.wearers[device.id]?.site ?? device.site
    : undefined;

  const refresh = () => {
    void alarms.refetch();
    void zones.refetch();
  };

  return (
    <SafetyScreen
      scroll={false}
      header={<SafetyStackHeader title={t('worker_events')} subtitle={device ? wearer.name : undefined} />}
    >
      <View style={styles.controls}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t('alerts_categories')}>
          {FILTERS.map(f => {
            const on = filter === f.value;
            return (
              <Pressable
                key={f.value}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  if (!on) {
                    void Promise.resolve(Haptics.selectionAsync()).catch(() => undefined);
                    setFilter(f.value);
                  }
                }}
                className="active:opacity-75"
                style={[
                  styles.chip,
                  {
                    backgroundColor: on ? c.accent : c.surface,
                    borderColor: on ? c.accent : c.border,
                  },
                ]}
              >
                <PhIcon name={f.icon} size={13} color={on ? c.onAccent : c.title} />
                <Txt variant="caption" weight="semibold" style={{ color: on ? c.onAccent : c.title, fontSize: 12.5 }}>
                  {f.fixed ?? t(f.labelKey)}
                </Txt>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={styles.inset}>
          <QueryRecovery error={alarms.error || zones.error} retry={refresh} busy={alarms.isFetching || zones.isFetching} />
        </View>
      </View>

      <FlashList
        data={entries}
        keyExtractor={e => e.key}
        getItemType={e => e.type}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={alarms.isRefetching || zones.isRefetching} colors={[c.accent]} onRefresh={refresh} />
        }
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            {alarms.isLoading || zones.isLoading ? (
              <Txt muted style={styles.center}>
                {t('loading')}
              </Txt>
            ) : (
              <StateView
                icon={alarms.error || zones.error ? 'warning' : 'history'}
                title={alarms.error || zones.error ? t('alerts_unavailable') : filter === 'all' ? t('nothing') : t('alerts_empty_category')}
              />
            )}
          </View>
        }
        renderItem={({ item: entry }) => {
          if (entry.type === 'day') return <SectionHeader icon={entry.icon} label={entry.label} />;
          return (
            <SafetyTimelineRow
              item={entry.item}
              name={wearer.name}
              device={device?.id ?? ''}
              dev={device ?? undefined}
              siteName={site ?? undefined}
              showWorkerName={false}
              first={entry.first}
              last={entry.last}
            />
          );
        }}
      />
    </SafetyScreen>
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: 16 },
  controls: { paddingTop: 4, paddingBottom: 10, gap: 10 },
  chips: { paddingHorizontal: 16, gap: 8 },
  chip: {
    minHeight: 34,
    paddingHorizontal: 11,
    borderRadius: 10,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  listContent: { paddingTop: 4, paddingBottom: 24 },
  emptyWrap: { padding: 24 },
  center: { textAlign: 'center' },
});
