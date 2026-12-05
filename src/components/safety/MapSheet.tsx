// The slim pull-up panel under the Navi Safety map (Direction A):
//   overview    grabber + complete top 1-2 rows + "+{n} nhân sự" bar when calm; header only when filtered, urgent, or expanded
//   sites       work zones + immediate Roll Call ("Điểm danh") buttons + Manage zones shortcut
//   worker      worker essentials + actions right on the first stop; pull up for device & recent events
//   cluster     short list of co-located workers
import BottomSheet, { BottomSheetFlatList, BottomSheetScrollView, useBottomSheetSpringConfigs, type BottomSheetFlatListMethods } from '@gorhom/bottom-sheet';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Extrapolation, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { demoPhotoFor } from '@/api/fake/demoPhotos';
import type { Device } from '@/api/schemas';
import { Avatar } from '@/components/parts';
import { askPhoneAndCall, dial } from '@/components/PhoneSheet';
import { statusLine } from '@/components/SafetyTeamList';
import { Txt } from '@/components/ui';
import { ago } from '@/lib/format';
import type { Incident } from '@/lib/incidents';
import { buildSafetyStatusMap, type SafetyStatus } from '@/lib/safetyMap';
import type { SiteGroup } from '@/lib/safetySites';
import type { WearerColor } from '@/lib/wearerIdentity';
import { hapticImpact } from '@/platform/haptics';
import { useProfiles } from '@/state/profiles';
import { floating, radius, TOUCH, useTheme } from '@/theme';
import { enterFade, SHEET_SPRING, useReducedMotion } from '@/theme/motion';
import type { PhName } from '@/theme/phosphor';

import { batteryIconOf } from './incidentDisplay';
import { PhIcon } from './PhIcon';
import { PressableScale } from './PressableScale';
import { SafetyGlyph, SafetySymbolBox } from './SafetyChrome';
import { SectionHeader } from './SafetyPrimitives';
import { WorkerMore, WorkerPeek } from './WorkerPanel';

export type MapSheetMode =
  | { kind: 'overview' }
  | { kind: 'worker'; id: string }
  | { kind: 'cluster'; ids: string[] }
  | { kind: 'sites' };
export type TeamFilter = 'all' | 'attention' | 'offline' | 'lowbat' | 'overdue' | 'profile';
export type TeamCounts = Record<TeamFilter, number>;

const HANDLE_H = 22;
const GUESS_PEEK_H = 290;
const GUESS_HEADER_H = 40;
const VISIBLE_ROWS = 2;
const ROW_H = 58;
const MORE_BAR_H = 44;
const EMPTY_H = 68;

const statusAvatarColor = (status: SafetyStatus, stale: boolean): WearerColor =>
  stale || status === 'offline' ? 'text2' : status === 'incident' ? 'sos' : status === 'problem' ? 'warn' : 'accent';

const GROUP_ICON: Record<SafetyStatus, PhName> = { incident: 'siren', handled: 'hand', offline: 'offline', problem: 'batteryLow', ok: 'check' };

type Item =
  | { type: 'header'; key: string; label: string; icon: PhName }
  | { type: 'row'; key: string; device: Device };

export function MapSheet({
  containerH,
  mode,
  workers,
  clusterWorkers,
  reports,
  oldIds,
  overdueIds,
  siteGroups,
  urgentBySite,
  nameOf,
  focused,
  filtered,
  addPhone,
  total,
  onPick,
  onClear,
  onClearFilters,
  onOpenSite,
  onCloseSites,
  onLowHeight,
}: {
  containerH: number;
  mode: MapSheetMode;
  workers: Device[];
  clusterWorkers: Device[];
  reports: Incident[];
  oldIds: Set<string>;
  overdueIds?: ReadonlySet<string>;
  siteGroups: SiteGroup[];
  urgentBySite: ReadonlyMap<string, number>;
  nameOf: (d: Device) => string;
  focused: boolean;
  filtered: boolean;
  addPhone: boolean;
  total: number;
  onPick: (id: string) => void;
  onClear: () => void;
  onClearFilters: () => void;
  onOpenSite?: (zoneId: string, rollcall?: boolean) => void;
  onCloseSites: () => void;
  onLowHeight: (h: number) => void;
}) {
  const { t } = useTranslation();
  const { c, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  // On iOS the sheet extends full-bleed behind the floating Liquid Glass tab bar; keep interactive controls just above the pill.
  const tabBarClearance = Platform.OS === 'ios' ? insets.bottom + 42 : 0;
  const reduced = useReducedMotion();
  const animationConfigs = useBottomSheetSpringConfigs(SHEET_SPRING);
  const ref = useRef<BottomSheet>(null);
  const listRef = useRef<BottomSheetFlatListMethods>(null);
  const [peekH, setPeekH] = useState(GUESS_PEEK_H);
  const [moreH, setMoreH] = useState(180);
  const [headerH, setHeaderH] = useState(GUESS_HEADER_H);
  const [rowH, setRowH] = useState(ROW_H);
  const [index, setIndex] = useState(0);
  const settle = (set: (fn: (prev: number) => number) => void) => (h: number) => set(prev => (Math.abs(prev - h) > 3 ? h : prev));

  const modeKey =
    mode.kind === 'worker' ? `w:${mode.id}` : mode.kind === 'cluster' ? `c:${mode.ids.join(',')}` : mode.kind === 'sites' ? 's' : 'o';

  const statusById = useMemo(() => buildSafetyStatusMap(workers, reports), [workers, reports]);
  const attentionCount = useMemo(() => {
    let n = 0;
    for (const d of workers) {
      const st = statusById.get(d.id) ?? 'ok';
      if (st === 'incident' || st === 'problem' || !!overdueIds?.has(d.id)) n++;
    }
    return n;
  }, [workers, statusById, overdueIds]);
  const restingHasHeader = filtered || attentionCount > 0;

  const { hiddenCount, overviewLow } = useMemo(() => {
    const maxLow = Math.round(containerH * 0.48) + tabBarClearance;
    const restingHeaderH = restingHasHeader ? headerH : 0;
    const twoRowsNeed =
      HANDLE_H +
      restingHeaderH +
      Math.min(workers.length, VISIBLE_ROWS) * rowH +
      (workers.length > VISIBLE_ROWS ? MORE_BAR_H : 0) +
      tabBarClearance;
    const visibleRows = workers.length === 0 ? 0 : twoRowsNeed <= maxLow ? Math.min(workers.length, VISIBLE_ROWS) : 1;
    const hidden = mode.kind === 'overview' ? Math.max(0, workers.length - visibleRows) : 0;
    const lowNeed = HANDLE_H + restingHeaderH + (visibleRows > 0 ? visibleRows * rowH : EMPTY_H) + (hidden > 0 ? MORE_BAR_H : 0) + tabBarClearance;
    return {
      hiddenCount: hidden,
      overviewLow: Math.min(lowNeed, maxLow),
    };
  }, [containerH, restingHasHeader, headerH, rowH, workers.length, mode.kind, tabBarClearance]);

  const distinctGroupCount = useMemo(() => {
    if (filtered) return 0;
    const seen = new Set<SafetyStatus>();
    for (const d of workers) seen.add(statusById.get(d.id) ?? 'ok');
    return seen.size;
  }, [workers, statusById, filtered]);

  const snaps = useMemo(() => {
    const frac = (f: number) => Math.round(containerH * f);
    const rising = (list: number[]) => list.filter((v, i) => i === 0 || v > list[i - 1]! + 12);
    if (mode.kind === 'worker') {
      const workerLow = Math.min(peekH + HANDLE_H + 6 + tabBarClearance, frac(0.8));
      const workerFull = Math.min(peekH + moreH + HANDLE_H + 28 + tabBarClearance, frac(0.92));
      return rising([workerLow, workerFull]);
    }
    if (mode.kind === 'cluster') {
      const clusterFull = Math.min(HANDLE_H + 52 + clusterWorkers.length * rowH + 36 + tabBarClearance, frac(0.92));
      return rising([Math.min(frac(0.42), clusterFull), clusterFull]);
    }
    if (mode.kind === 'sites') {
      const sitesFull = Math.min(HANDLE_H + 64 + siteGroups.length * 64 + 56 + 32 + tabBarClearance, frac(0.88));
      return rising([Math.min(280 + tabBarClearance, sitesFull), sitesFull]);
    }
    const overviewFull = Math.min(
      HANDLE_H + headerH + (workers.length > 0 ? workers.length * rowH + distinctGroupCount * 40 : EMPTY_H) + 40 + tabBarClearance,
      frac(0.92),
    );
    const mid = Math.min(frac(0.72), overviewFull);
    return rising([overviewLow, mid, overviewFull]);
  }, [mode.kind, peekH, moreH, overviewLow, containerH, tabBarClearance, clusterWorkers.length, siteGroups.length, workers.length, rowH, headerH, distinctGroupCount]);

  const first = useRef(true);
  const programmatic = useRef(false);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    programmatic.current = true;
    ref.current?.snapToIndex(0);
    setIndex(0);
  }, [modeKey]);
  const low = snaps[0] ?? 0;
  useEffect(() => { if (low > 0) onLowHeight(low); }, [low, onLowHeight]);

  const expanded = index > 0;
  const showHeader = restingHasHeader || expanded;
  const toggle = useCallback(() => {
    if (expanded) ref.current?.snapToIndex(0);
    else ref.current?.snapToIndex(snaps.length - 1);
  }, [expanded, snaps.length]);

  // Rows, with a header per status while expanded & unfiltered (the list is already ordered worst first).
  const items = useMemo<Item[]>(() => {
    const groups = !filtered && expanded;
    const label: Record<SafetyStatus, string> = {
      incident: t('safety_kpi_unowned'), handled: t('safety_kpi_progress'), offline: t('safety_kpi_offline'), problem: t('safety_kpi_lowbat'), ok: t('safety_group_online'),
    };
    const groupCounts: Record<SafetyStatus, number> = { incident: 0, handled: 0, offline: 0, problem: 0, ok: 0 };
    for (const d of workers) {
      groupCounts[statusById.get(d.id) ?? 'ok']++;
    }
    const out: Item[] = [];
    let last: SafetyStatus | null = null;
    for (const d of workers) {
      const status = statusById.get(d.id) ?? 'ok';
      if (groups && status !== last) {
        out.push({ type: 'header', key: `h:${status}`, label: `${label[status]} (${groupCounts[status]})`, icon: GROUP_ICON[status] });
        last = status;
      }
      out.push({ type: 'row', key: d.id, device: d });
    }
    return out;
  }, [workers, statusById, filtered, expanded, t]);

  const sheetBgStyle = useMemo(
    () => [{ backgroundColor: c.surface, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card }, floating],
    [c.surface],
  );
  const renderHandle = useCallback(
    () => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={expanded ? t('peek_less') : t('peek_more')}
        onPress={toggle}
        hitSlop={{ top: 12, bottom: 12, left: 40, right: 40 }}
        style={styles.handle}
      >
        <View style={[styles.handleBar, { backgroundColor: c.borderStrong }]} />
      </Pressable>
    ),
    [expanded, t, toggle, c.borderStrong],
  );

  const position = useSharedValue(containerH);
  const topLow = containerH - (snaps[0] ?? 0);
  const topHigh = containerH - (snaps[snaps.length - 1] ?? 0);
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: topLow - topHigh > 1 ? interpolate(position.get(), [topHigh, topLow], [0.5, 0], Extrapolation.CLAMP) : 0,
  }));
  const showMoreBar = mode.kind === 'overview' && !expanded && hiddenCount > 0;
  const moreBarStyle = useAnimatedStyle(() => ({
    opacity: topLow - topHigh > 1 ? interpolate(position.get(), [topLow - 48, topLow], [0, 1], Extrapolation.CLAMP) : 1,
    transform: [{
      translateY: reduced || topLow - topHigh <= 1 ? 0 : interpolate(position.get(), [topLow - 48, topLow], [14, 0], Extrapolation.CLAMP),
    }],
  }));

  if (containerH <= 0) return null;

  return (
    <>
      <Animated.View pointerEvents={expanded ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]}>
        <Pressable testID="map-scrim" accessible={false} importantForAccessibility="no" onPress={() => ref.current?.snapToIndex(0)} style={styles.flex} />
      </Animated.View>
    <BottomSheet
      ref={ref}
      index={0}
      snapPoints={snaps}
      animationConfigs={animationConfigs}
      animatedPosition={position}
      enableDynamicSizing={false}
      enablePanDownToClose={false}
      overrideReduceMotion={reduced ? ReduceMotion.Always : ReduceMotion.System}
      keyboardBehavior="extend"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      onAnimate={(from, to) => {
        if (to >= 0) setIndex(to);
        if (to === 0) listRef.current?.scrollToOffset({ offset: 0, animated: false });
        if (programmatic.current) { programmatic.current = false; return; }
        if (from >= 0 && to >= 0 && from !== to) hapticImpact('light');
      }}
      backgroundStyle={sheetBgStyle}
      handleComponent={renderHandle}
    >
      <Animated.View key={modeKey} entering={reduced ? undefined : enterFade} style={styles.flex}>
      {mode.kind === 'worker' ? (
        <BottomSheetScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scroll, { paddingBottom: 24 + tabBarClearance }]}>
          <WorkerPeek id={mode.id} onClose={onClear} autoLocate={focused} onLayout={h => settle(setPeekH)(Math.ceil(h))} />
          <View onLayout={e => settle(setMoreH)(Math.ceil(e.nativeEvent.layout.height))}>
            <WorkerMore id={mode.id} />
          </View>
        </BottomSheetScrollView>
      ) : mode.kind === 'cluster' ? (
        <BottomSheetFlatList
          testID="map-cluster-card"
          data={clusterWorkers}
          keyExtractor={(d: Device) => d.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.list, { paddingBottom: 32 + tabBarClearance }]}
          ListHeaderComponent={(
            <View style={styles.listHead}>
              <Txt weight="bold" style={[styles.listTitle, styles.flex, { color: c.title }]}>{t('map_cluster_people', { n: clusterWorkers.length })}</Txt>
              <Pressable accessibilityRole="button" accessibilityLabel={t('loc_close')} onPress={onClear} style={styles.close} className="active:opacity-70">
                <PhIcon name="close" size={20} color={c.text2} />
              </Pressable>
            </View>
          )}
          renderItem={({ item }: { item: Device }) => (
            <WorkerRow device={item} status={statusById.get(item.id) ?? 'ok'} reports={reports} stale={oldIds.has(item.id)} overdue={overdueIds?.has(item.id)} name={nameOf(item)} onPick={onPick} />
          )}
        />
      ) : mode.kind === 'sites' ? (
        <BottomSheetFlatList
          testID="map-sites-sheet"
          data={siteGroups}
          keyExtractor={(s: SiteGroup) => s.zone.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.list, { paddingBottom: 32 + tabBarClearance }]}
          ListHeaderComponent={(
            <View style={styles.sitesHeader}>
              <SafetySymbolBox icon="building" tone="navy" size={36} />
              <View style={styles.flex}>
                <Txt weight="bold" numberOfLines={1} style={[styles.listTitle, { color: c.title }]}>
                  {t('map_sites_title', { n: siteGroups.length })}
                </Txt>
                <Txt variant="caption" numberOfLines={1} style={{ color: c.text2 }}>
                  {t('map_sites_sub')}
                </Txt>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={t('loc_close')} onPress={onCloseSites} style={styles.close} className="active:opacity-70">
                <PhIcon name="close" size={20} color={c.text2} />
              </Pressable>
            </View>
          )}
          ListFooterComponent={(
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/zones')}
              className="active:opacity-75"
              style={[styles.manageZonesBtn, { borderTopColor: c.surface2 }]}
            >
              <PhIcon name="geofence" size={16} color={c.title} />
              <Txt variant="caption" weight="semibold" style={{ color: c.title }}>
                {t('map_sites_manage')}
              </Txt>
              <PhIcon name="next" size={14} color={c.text2} />
            </Pressable>
          )}
          renderItem={({ item: site }: { item: SiteGroup }) => {
            const urgentCount = urgentBySite.get(site.zone.id) ?? 0;
            const hot = urgentCount > 0;
            return (
              <View style={[styles.siteRowWrap, { borderTopColor: c.surface2 }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${site.zone.name}, ${t('map_sites_people', { n: site.people.length })}${hot ? `, ${t('map_sites_urgent', { n: urgentCount })}` : ''}`}
                  onPress={() => onOpenSite?.(site.zone.id, false)}
                  className="active:opacity-75"
                  style={styles.siteRowMain}
                >
                  {hot ? <SafetySymbolBox icon="building" tone="danger" size={34} /> : <SafetyGlyph icon="building" tone="navy" width={34} size={22} />}
                  <View style={styles.flex}>
                    <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 15 }}>
                      {site.zone.name}
                    </Txt>
                    <Txt variant="caption" numberOfLines={1} style={{ color: hot ? c.sosText : c.text2 }}>
                      {t('map_sites_people', { n: site.people.length })}
                      {hot ? `, ${t('map_sites_urgent', { n: urgentCount })}` : ''}
                    </Txt>
                  </View>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${t('site_rollcall')}: ${site.zone.name}`}
                  hitSlop={4}
                  onPress={() => onOpenSite?.(site.zone.id, true)}
                  className="active:opacity-75"
                  style={[
                    styles.rollCallBtn,
                    hot
                      ? { backgroundColor: c.accent }
                      : { backgroundColor: c.surface2 },
                  ]}
                >
                  <PhIcon name="list" size={14} color={hot ? c.onAccent : c.title} />
                  <Txt variant="caption" weight="semibold" style={{ color: hot ? c.onAccent : c.title, fontSize: 12.5 }}>
                    {t('site_rollcall')}
                  </Txt>
                </Pressable>
              </View>
            );
          }}
        />
      ) : (
        <View style={styles.flex}>
          {showHeader ? (
            <OverviewHeader
              shown={workers.length}
              total={total}
              attention={attentionCount}
              filtered={filtered}
              expanded={expanded}
              onToggle={toggle}
              onClearFilters={onClearFilters}
              onLayout={h => settle(setHeaderH)(Math.ceil(h))}
            />
          ) : null}
          <BottomSheetFlatList
            ref={listRef}
            testID="map-sheet-overview"
            data={items}
            keyExtractor={(item: Item) => item.key}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.list, { paddingBottom: 32 + tabBarClearance }]}
            ListEmptyComponent={<Txt variant="caption" style={[styles.empty, { color: c.text2 }]}>{t('safety_team_empty')}</Txt>}
            renderItem={({ item, index: rowIdx }: { item: Item; index: number }) =>
              item.type === 'header' ? (
                <View
                  style={[
                    styles.groupHead,
                    rowIdx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, marginTop: 6, paddingTop: 6 },
                  ]}
                >
                  <SectionHeader icon={item.icon} label={item.label} />
                </View>
              ) : (
                <WorkerRow
                  device={item.device}
                  status={statusById.get(item.device.id) ?? 'ok'}
                  reports={reports}
                  stale={oldIds.has(item.device.id)}
                  overdue={overdueIds?.has(item.device.id)}
                  name={nameOf(item.device)}
                  addPhone={addPhone}
                  separator={rowIdx > 0 && items[rowIdx - 1]?.type === 'row'}
                  onLayout={!expanded && rowIdx === 0 ? h => settle(setRowH)(Math.max(ROW_H, Math.min(92, Math.ceil(h)))) : undefined}
                  onPick={onPick}
                />
              )
            }
          />
        </View>
      )}
      </Animated.View>
    </BottomSheet>
    {showMoreBar ? (
      <Animated.View
        style={[
          styles.moreBar,
          { backgroundColor: c.surface, borderTopColor: c.border, height: MORE_BAR_H + tabBarClearance, paddingBottom: tabBarClearance },
          moreBarStyle,
        ]}
      >
        <Pressable
          testID="map-sheet-more"
          accessibilityRole="button"
          accessibilityLabel={t('map_sheet_more', { n: hiddenCount })}
          onPress={toggle}
          hitSlop={{ top: 4, bottom: 4 }}
          className="active:opacity-70"
          style={styles.moreBarBtn}
        >
          <Txt variant="caption" weight="semibold" numberOfLines={1} style={[styles.numerals, { color: c.title, fontSize: 13 }]}>
            {t('map_sheet_more', { n: hiddenCount })}
          </Txt>
          <PhIcon name="collapse" size={14} color={c.title} />
        </Pressable>
      </Animated.View>
    ) : null}
    {Platform.OS === 'ios' ? (
      <LinearGradient
        pointerEvents="none"
        colors={
          isDark
            ? [
                'rgba(19, 27, 46, 0)',
                'rgba(19, 27, 46, 0.25)',
                'rgba(19, 27, 46, 0.65)',
                'rgba(19, 27, 46, 0.90)',
                'rgba(19, 27, 46, 0.98)',
              ]
            : [
                'rgba(255, 255, 255, 0)',
                'rgba(255, 255, 255, 0.28)',
                'rgba(255, 255, 255, 0.68)',
                'rgba(255, 255, 255, 0.92)',
                'rgba(255, 255, 255, 0.98)',
              ]
        }
        locations={[0, 0.22, 0.52, 0.78, 1]}
        style={[styles.bottomScrim, { height: insets.bottom + 76 }]}
      />
    ) : null}
    </>
  );
}

/** Compact 1-line overview header shown only when filtered, urgent, or expanded. */
const OverviewHeader = memo(function OverviewHeader({ shown, total, attention, filtered, expanded, onToggle, onClearFilters, onLayout }: {
  shown: number; total: number; attention: number; filtered: boolean; expanded: boolean;
  onToggle: () => void; onClearFilters: () => void; onLayout: (h: number) => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();

  let leftIcon: PhName = 'users';
  let leftIconColor = c.text2;
  let fillIcon = false;
  let lineColor = c.title;
  let line: string;

  if (filtered) {
    leftIcon = 'sliders';
    line = t('safety_showing_workers', { shown, total });
  } else if (attention > 0) {
    leftIcon = 'siren';
    leftIconColor = c.warn;
    fillIcon = true;
    lineColor = c.warn;
    line = t('map_sheet_attention', { n: attention, total });
  } else {
    line = `${t('map_sheet_title')} (${total})`;
  }

  return (
    <View onLayout={e => onLayout(e.nativeEvent.layout.height)}>
      <View style={[styles.summary, { borderBottomColor: c.surface2 }]}>
        <View style={styles.summaryLeft}>
          <PhIcon name={leftIcon} size={14} color={leftIconColor} fill={fillIcon} />
          <Txt variant="caption" weight="semibold" numberOfLines={1} style={[styles.flex, styles.numerals, styles.summaryText, { color: lineColor }]}>
            {line}
          </Txt>
        </View>
        {(filtered || expanded) ? (
          <View style={styles.summaryRight}>
            {filtered ? (
              <Pressable accessibilityRole="button" onPress={onClearFilters} hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }} style={styles.clear} className="active:opacity-70">
                <PhIcon name="close" size={13} color={c.title} />
                <Txt variant="caption" weight="semibold" style={{ color: c.title, fontSize: 12.5 }}>{t('safety_clear_filters')}</Txt>
              </Pressable>
            ) : null}
            {expanded ? (
              <PressableScale
                accessibilityLabel={t('peek_less')}
                hitSlop={8}
                onPress={onToggle}
                style={[styles.collapsePill, { backgroundColor: c.surface2, borderColor: c.border, borderWidth: 1 }]}
              >
                <Txt variant="caption" weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 12.5 }}>{t('peek_less')}</Txt>
                <PhIcon name="expand" size={14} color={c.title} />
              </PressableScale>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
});

const WorkerRow = memo(function WorkerRow({ device, status, reports, stale, overdue, name, onPick, addPhone, separator, onLayout }: {
  device: Device; status: SafetyStatus; reports: Incident[]; stale: boolean; overdue?: boolean; name: string; onPick: (id: string) => void; addPhone?: boolean; separator?: boolean; onLayout?: (h: number) => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const profiles = useProfiles();
  const line = statusLine(t, device, status, reports);
  const showOverdue = !!overdue && status === 'ok';
  const tone = stale || showOverdue ? c.warn : status === 'incident' ? c.sosText : status === 'problem' ? c.warn : status === 'ok' ? c.ok : c.text2;
  const { fontScale } = useWindowDimensions();
  // Large text: let the status wrap instead of cutting the age off.
  const subLines = fontScale > 1.15 ? 2 : 1;
  // "Position is old" is about the position fix, so its age is the fix's, the same one the worker sheet shows.
  const battery = device.battery;
  const lowBattery = battery !== null && battery < 20;
  const statusDisplayText = !addPhone && status === 'problem' && lowBattery ? t('safety_kpi_lowbat') : line.text;
  const sub = stale
    ? [t('loc_stale_pos'), device.position?.ts ? ago(t, device.position.ts) : ''].filter(Boolean).join(', ')
    : showOverdue
      ? [t('safety_welfare_overdue'), line.age].filter(Boolean).join(', ')
      : [statusDisplayText, line.age].filter(Boolean).join(', ');
  const addNumber = () => router.push({ pathname: '/profile', params: { id: device.id } });
  const callWorker = () => {
    const phone = profiles.wearers[device.id]?.phone || device.phone;
    if (phone) dial(phone);
    else askPhoneAndCall(device.id, name);
  };

  return (
    <View
      onLayout={onLayout ? e => onLayout(e.nativeEvent.layout.height) : undefined}
      style={[
        styles.rowWrap,
        separator && status !== 'incident' && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
        status === 'incident' && [styles.rowWrapUrgent, { backgroundColor: c.sosWeak }],
      ]}
    >
      <Pressable
        testID={`map-sheet-row-${device.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${sub}`}
        onPress={addPhone ? addNumber : () => onPick(device.id)}
        style={[styles.rowMain, status === 'incident' && styles.rowMainUrgent]}
        className="active:opacity-75"
      >
        <Avatar name={name} uri={profiles.wearers[device.id]?.photo ?? demoPhotoFor(device.id)} size={38} color={statusAvatarColor(showOverdue ? 'problem' : status, stale)} ring={status === 'incident' ? c.sosFill : undefined} />
        <View style={styles.flex}>
          <View style={styles.nameRow}>
            <Txt weight="semibold" numberOfLines={1} style={[styles.flex, { color: c.title, fontSize: 15 }]}>{name}</Txt>
            {!addPhone && battery !== null ? (
              <View style={styles.battery}>
                <PhIcon name={batteryIconOf(battery)} size={14} color={lowBattery ? c.sosText : c.text2} />
                <Txt variant="caption" weight="medium" style={[styles.numerals, { color: lowBattery ? c.sosText : c.text2 }]}>{`${battery}%`}</Txt>
              </View>
            ) : null}
          </View>
          <View style={styles.subLine}>
            <PhIcon name={stale || showOverdue ? 'clock' : GROUP_ICON[status]} size={13} color={tone} fill={status === 'incident' && !stale} />
            <Txt variant="caption" numberOfLines={subLines} style={[styles.flex, { color: tone }]}>{sub}</Txt>
          </View>
        </View>
        {addPhone ? (
          <View style={[styles.addPhone, { backgroundColor: c.warmWeak }]}>
            <PhIcon name="phone" size={13} color={c.warn} />
            <Txt variant="caption" weight="semibold" style={{ color: c.warn }}>{t('safety_add_phone')}</Txt>
          </View>
        ) : null}
      </Pressable>
      {!addPhone ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('safety_call_short')} ${name}`}
          hitSlop={4}
          onPress={callWorker}
          className="active:opacity-70"
          style={[styles.rowCallBtn, { backgroundColor: c.accentWeak }]}
        >
          <PhIcon name="phone" size={16} color={c.title} />
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  scrim: { backgroundColor: '#000' },
  handle: { height: HANDLE_H, alignItems: 'center', justifyContent: 'center' },
  handleBar: { width: 36, height: 4, borderRadius: 2 },
  scroll: { paddingBottom: 24 },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 0,
    paddingBottom: 8,
    minHeight: 36,
  },
  summaryLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  summaryText: { fontSize: 13, lineHeight: 18 },
  summaryRight: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  collapsePill: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderCurve: 'continuous',
  },
  moreBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: MORE_BAR_H,
    elevation: 4,
    zIndex: 10,
  },
  bottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 12,
  },
  moreBarBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  clear: { alignSelf: 'center', minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: 4 },
  subLine: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  battery: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 0 },
  numerals: { fontVariant: ['tabular-nums'] },
  listTitle: { fontSize: 15.5, lineHeight: 21 },
  listHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  sitesHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 8 },
  siteRowWrap: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8, },
  siteRowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 11 },
  rollCallBtn: { minHeight: 44, paddingHorizontal: 11, borderRadius: 11, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 5 },
  manageZonesBtn: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 4 },
  close: { width: 48, height: 48, marginRight: -8, alignItems: 'center', justifyContent: 'center' },
  list: { paddingBottom: 32 },
  groupHead: { paddingHorizontal: 16 },
  empty: { padding: 24, textAlign: 'center' },
  rowWrap: { minHeight: ROW_H, flexDirection: 'row', alignItems: 'center', paddingRight: 14 },
  rowWrapUrgent: { marginHorizontal: 10, marginVertical: 2, borderRadius: 12, borderCurve: 'continuous', paddingRight: 8 },
  rowMain: { flex: 1, minWidth: 0, minHeight: ROW_H, flexDirection: 'row', alignItems: 'center', gap: 11, paddingLeft: 16, paddingRight: 10, paddingVertical: 8 },
  rowMainUrgent: { paddingLeft: 10 },
  rowCallBtn: { width: 44, height: 44, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  addPhone: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderCurve: 'continuous' },
});
