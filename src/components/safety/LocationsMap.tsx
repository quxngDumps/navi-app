// Navi Safety Full-Bleed Map View (Direction A):
// Unified floating search, team scope, settings gear and single filter/sites strip at the top;
// slim pull-up sheet (people or worksite roll call) at the bottom so >55% of the screen stays open map.
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { BackHandler, Dimensions, Keyboard, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Device, Zone } from '@/api/schemas';
import { SampleDataPill } from '@/components/DemoBanner';
import { QueryRecovery } from '@/components/QueryRecovery';
import { statusLine } from '@/components/SafetyTeamList';
import { toast } from '@/components/Toast';
import { Txt } from '@/components/ui';
import { WatchMap } from '@/components/WatchMap';
import { usePhoneLocation } from '@/hooks/usePhoneLocation';
import { compareVi, matchesSearch } from '@/i18n/search';
import { ago } from '@/lib/format';
import type { Incident } from '@/lib/incidents';
import { everyoneFrame, locationPoints, positionCoordinate, workerInitials, type MapFrame, type MapIntent, type MapPoint } from '@/lib/locationMap';
import type { PhoneFix } from '@/lib/phoneLocation';
import { missingPhoneIds } from '@/lib/profile';
import { buildSafetyStatusMap, STATUS_RANK } from '@/lib/safetyMap';
import { hasOldPosition, isSite, placeWorkers } from '@/lib/safetySites';
import { wearerName } from '@/lib/wearerIdentity';
import { hapticSelection } from '@/platform/haptics';
import { useProfiles } from '@/state/profiles';
import { floating, useTheme } from '@/theme';
import { enterFade, exitFade, useReducedMotion } from '@/theme/motion';
import type { PhName } from '@/theme/phosphor';

import { MapSheet, type MapSheetMode, type TeamCounts, type TeamFilter } from './MapSheet';
import { PhIcon } from './PhIcon';
import { PressableScale } from './PressableScale';
import { SafetyActionBtn } from './SafetyPrimitives';

type EntryFilter = Record<string, TeamFilter>;
const ENTRY_FILTER: EntryFilter = { all: 'all', alert: 'attention', attention: 'attention', offline: 'offline', lowbat: 'lowbat', overdue: 'overdue', profile: 'profile' };
const isLowBattery = (d: Device) => d.online && d.battery !== null && d.battery < 20;
const EMPTY_OVERDUE: ReadonlySet<string> = new Set();

const HANOI: [number, number] = [105.8542, 21.0285];
const FOCUS_ZOOM = 16;

const hash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
};

export function LocationsMap({
  devices,
  zones,
  reports,
  overdueIds = EMPTY_OVERDUE,
  now,
  header,
  teamTrigger,
  readOnly,
  refreshError,
  onRetry,
  retrying,
  onOpenSite,
  entryFilter,
  entryKey,
  focused,
}: {
  devices: Device[];
  zones: Zone[];
  reports: Incident[];
  overdueIds?: ReadonlySet<string>;
  now: number;
  /** Optional notice drawn over the top of the map (for example, ElsewhereRow). */
  header?: ReactNode;
  teamTrigger?: ReactNode;
  readOnly?: boolean;
  refreshError?: unknown;
  onRetry?: () => void;
  retrying?: boolean;
  onOpenSite?: (zoneId: string, rollcall?: boolean) => void;
  /** A filter asked for by the Overview (its tiles), applied again each time `entryKey` changes. */
  entryFilter?: string;
  entryKey?: string;
  focused: boolean;
}) {
  const { t } = useTranslation();
  const { c, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const profiles = useProfiles();

  const [selected, setSelected] = useState<string | null>(null);
  // Large text: the filter chips wrap onto a second line instead of hiding off the right edge.
  const wrapChips = useWindowDimensions().fontScale > 1.15;
  const [filter, setFilter] = useState<TeamFilter>(ENTRY_FILTER[entryFilter ?? ''] ?? 'all');
  const [query, setQuery] = useState('');
  const [clusterIds, setClusterIds] = useState<string[] | null>(null);
  const [quiet, setQuiet] = useState(false);
  const [showSites, setShowSites] = useState(false);
  const [showZoneOverlays, setShowZoneOverlays] = useState(false);
  const [fitTick, setFitTick] = useState(0);
  const [focusTarget, setFocusTarget] = useState<{ frame: MapFrame; rev: number } | null>(null);
  const [mapFailed, setMapFailed] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [topH, setTopH] = useState(0);
  // The height of the sheet's lowest stop: the map keeps its pins above it. containerH is the map area's own height.
  const [bottomH, setBottomH] = useState(0);
  // Until the map area is measured, a close guess so the sheet is ready on the first frame.
  const [containerH, setContainerH] = useState(() => Math.round(Dimensions.get('window').height * 0.8));

  const focusRev = useRef(0);
  const cameraAction = useRef(0);

  // The keyboard overlays the screen (edge-to-edge) instead of resizing it, which buries the pull-up sheet.
  // While it is open the map area ends at the keyboard's top edge, so the sheet's low stop stays visible above it.
  // The area's own size changes when the keyboard opens (the tab bar hides), so the fit is redone on every layout.
  const areaRef = useRef<ComponentRef<typeof View>>(null);
  const kbTopRef = useRef<number | null>(null);
  const marginRef = useRef(0);
  const [kbOverlap, setKbOverlap] = useState(0);
  const applyOverlap = useCallback((v: number) => {
    marginRef.current = v;
    setKbOverlap(v);
  }, []);
  const fitToKeyboard = useCallback(() => {
    const top = kbTopRef.current;
    if (top === null) return;
    // y + h + the margin already applied = where the area would end with no keyboard.
    areaRef.current?.measureInWindow((_x, y, _w, h) => applyOverlap(Math.max(0, Math.round(y + h + marginRef.current - top))));
  }, [applyOverlap]);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', e => {
      // On Android screenY is the window's visible bottom, not the keyboard's top, and the height leaves out the nav bar.
      kbTopRef.current = ios ? e.endCoordinates.screenY : Dimensions.get('screen').height - e.endCoordinates.height - insets.bottom;
      fitToKeyboard();
    });
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      kbTopRef.current = null;
      applyOverlap(0);
    });
    return () => { show.remove(); hide.remove(); };
  }, [insets.bottom, fitToKeyboard, applyOverlap]);

  // The Overview's tiles open this tab with a filter; a new tap applies it again.
  const asked = `${entryFilter ?? ''}:${entryKey ?? ''}`;
  const [seen, setSeen] = useState(asked);
  if (asked !== seen) {
    setSeen(asked);
    const wanted = ENTRY_FILTER[entryFilter ?? ''];
    if (wanted) {
      setFilter(wanted);
      setQuery('');
      setSelected(null);
      setClusterIds(null);
      setShowSites(false);
    }
  }

  const nameOf = useCallback((d: Device) => wearerName(t, d, profiles.wearers), [t, profiles.wearers]);
  const statusById = useMemo(() => buildSafetyStatusMap(devices, reports), [devices, reports]);
  const counts = useMemo<TeamCounts>(() => {
    let attention = 0;
    let offline = 0;
    let lowbat = 0;
    let overdue = 0;
    let profile = 0;
    for (const d of devices) {
      const st = statusById.get(d.id) ?? 'ok';
      if (st === 'incident' || st === 'problem' || overdueIds.has(d.id)) attention++;
      if (!d.online) offline++;
      if (isLowBattery(d)) lowbat++;
      if (overdueIds.has(d.id)) overdue++;
      if (missingPhoneIds([d.id], profiles.wearers, [d]).length > 0) profile++;
    }
    return { all: devices.length, attention, offline, lowbat, overdue, profile };
  }, [devices, statusById, profiles.wearers, overdueIds]);
  // Search and filter narrow the pins and the list together.
  const filtered = useMemo(
    () => devices.filter(d => {
      if (filter === 'attention') { const st = statusById.get(d.id) ?? 'ok'; if (st !== 'incident' && st !== 'problem' && !overdueIds.has(d.id)) return false; }
      else if (filter === 'offline') { if (d.online) return false; }
      else if (filter === 'lowbat') { if (!isLowBattery(d)) return false; }
      else if (filter === 'overdue') { if (!overdueIds.has(d.id)) return false; }
      else if (filter === 'profile') { if (missingPhoneIds([d.id], profiles.wearers, [d]).length === 0) return false; }
      return matchesSearch(`${wearerName(t, d, profiles.wearers)} ${d.team ?? profiles.wearers[d.id]?.role ?? ''} ${d.site ?? profiles.wearers[d.id]?.site ?? ''} ${d.id}`, query);
    }),
    [devices, filter, query, statusById, profiles.wearers, t, overdueIds],
  );
  const quietList = useMemo(() => filtered.filter(d => hasOldPosition(d, now)), [filtered, now]);
  const showQuiet = quiet && quietList.length > 0;
  const visible = showQuiet ? quietList : filtered;
  const oldIds = useMemo(() => new Set(devices.filter(d => hasOldPosition(d, now)).map(d => d.id)), [devices, now]);

  const openDeviceIds = useMemo(
    () => new Set(reports.filter(r => r.state === 'open').map(r => r.device)),
    [reports],
  );
  const { siteGroups, urgentBySite } = useMemo(() => {
    const placement = placeWorkers(devices, zones, now);
    const countsMap = new Map<string, number>();
    for (const s of placement.sites) {
      countsMap.set(s.zone.id, s.people.filter(d => openDeviceIds.has(d.id)).length);
    }
    const sorted = [...placement.sites].sort(
      (a, b) =>
        (countsMap.get(b.zone.id) ?? 0) - (countsMap.get(a.zone.id) ?? 0) ||
        b.people.length - a.people.length ||
        compareVi(a.zone.name, b.zone.name),
    );
    return { siteGroups: sorted, urgentBySite: countsMap };
  }, [devices, zones, now, openDeviceIds]);

  // Order workers urgent first: unowned incident -> handled -> warning -> overdue -> offline -> active, with stale first inside each tier.
  const ordered = useMemo(() => {
    const oldestOpenByDevice = new Map<string, string>();
    for (const r of reports) {
      if (r.state === 'open' && !oldestOpenByDevice.has(r.device)) {
        oldestOpenByDevice.set(r.device, r.alarm.ts);
      }
    }
    const keys = new Map(
      visible.map(d => {
        const st = statusById.get(d.id) ?? 'ok';
        return [
          d.id,
          {
            rank: st === 'ok' && overdueIds.has(d.id) ? 3.5 : STATUS_RANK[st],
            staleRank: oldIds.has(d.id) ? 0 : 1,
            oldest: oldestOpenByDevice.get(d.id) ?? '',
            lastSeenMs: Date.parse(d.last_seen ?? ''),
            name: nameOf(d),
          },
        ];
      }),
    );
    return [...visible].sort((x, y) => {
      const kx = keys.get(x.id)!;
      const ky = keys.get(y.id)!;
      return (
        kx.rank - ky.rank ||
        kx.staleRank - ky.staleRank ||
        kx.oldest.localeCompare(ky.oldest) ||
        ky.lastSeenMs - kx.lastSeenMs ||
        compareVi(kx.name, ky.name)
      );
    });
  }, [visible, reports, statusById, oldIds, nameOf, overdueIds]);

  const points = useMemo<MapPoint[]>(
    () =>
      locationPoints(visible, nameOf, now, d => {
        const status = statusById.get(d.id) ?? 'ok';
        const overdue = status === 'ok' && overdueIds.has(d.id);
        const text = oldIds.has(d.id)
          ? [t('loc_stale_pos'), ago(t, d.position?.ts)].join(', ')
          : overdue
            ? t('safety_welfare_overdue')
            : status === 'ok'
              ? undefined
              : statusLine(t, d, status, reports).text;
        return { status: overdue ? 'problem' : status, statusText: text };
      }).map(p => ({ ...p, initials: workerInitials(p.name), stale: oldIds.has(p.id) })),
    [visible, now, reports, statusById, oldIds, t, nameOf, overdueIds],
  );

  const pointsKey = points.map(p => p.id).join(',');
  const fitFrame = useMemo(() => everyoneFrame(points), [points]);
  const fitIntent = useMemo<MapIntent | undefined>(
    () => (fitFrame ? { frame: fitFrame, revision: hash(`${pointsKey}:${fitTick}`) } : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pointsKey, fitTick],
  );
  const intent = useMemo<MapIntent | undefined>(
    () => (focusTarget ? { frame: focusTarget.frame, revision: focusTarget.rev } : fitIntent),
    [focusTarget, fitIntent],
  );

  const centerPhone = useCallback((fix: PhoneFix) => {
    setSelected(null);
    setClusterIds(null);
    setShowSites(false);
    cameraAction.current += 1;
    focusRev.current += 1;
    setFocusTarget({
      frame: { center: fix.coordinate, zoom: fix.approximate ? 13 : 16 },
      rev: 1_000_000 + focusRev.current,
    });
  }, []);
  const phone = usePhoneLocation(focused, centerPhone, cameraAction, intent?.revision ?? 0);

  const padding = useMemo(
    () => ({ top: topH + 16, right: 24, bottom: bottomH + 20, left: 24 }),
    [topH, bottomH],
  );
  const hasSiteZones = useMemo(() => zones.some(isSite), [zones]);
  const zonesVisible = showZoneOverlays || showSites;
  const circles = useMemo(
    () =>
      zonesVisible
        ? zones.filter(isSite).map(z => ({ id: z.id, center: [z.lon!, z.lat!] as [number, number], radius: z.radius!, name: z.name }))
        : [],
    [zones, zonesVisible],
  );

  const picked = selected ? ordered.find(d => d.id === selected) : undefined;
  const clusterWorkers = useMemo(
    () => (clusterIds ? ordered.filter(d => clusterIds.includes(d.id)) : []),
    [clusterIds, ordered],
  );

  const firstCoord = points[0]?.coordinate;
  const initialCamera = useMemo(() => ({ center: firstCoord ?? HANOI, zoom: 14 }), [firstCoord]);
  // On iOS full-bleed maps, MapLibre already adds insets.bottom to ornament positions; keep them right above MapSheet.
  const mapOrnaments = useMemo(
    () => ({ bottom: Math.max(12, bottomH + 8 - (Platform.OS === 'ios' ? insets.bottom + 8 : 0)), left: 12 }),
    [bottomH, insets.bottom],
  );
  const handleSelectZone = useCallback((zoneId: string) => onOpenSite?.(zoneId), [onOpenSite]);
  const handleMapFailure = useCallback(() => setMapFailed(true), []);

  const focusWorker = useCallback((id: string) => {
    if (id !== selected) hapticSelection();
    setShowSites(false);
    setClusterIds(null);
    setSelected(id);
    const dev = ordered.find(d => d.id === id);
    const coord = positionCoordinate(dev?.position);
    if (coord) {
      focusRev.current += 1;
      setFocusTarget({
        frame: { center: coord, zoom: FOCUS_ZOOM, preserveCloserZoom: true },
        rev: 1_000_000 + focusRev.current,
      });
    }
  }, [ordered, selected]);

  const chooseCluster = useCallback((ids: string[]) => {
    if (ids.length <= 1) {
      if (ids[0]) focusWorker(ids[0]);
      return;
    }
    setShowSites(false);
    setSelected(null);
    setClusterIds(ids);
    const first = ordered.find(d => ids.includes(d.id));
    const coord = positionCoordinate(first?.position);
    if (coord) {
      focusRev.current += 1;
      setFocusTarget({
        frame: { center: coord, zoom: FOCUS_ZOOM, preserveCloserZoom: true },
        rev: 1_000_000 + focusRev.current,
      });
    }
  }, [focusWorker, ordered]);

  const dismissCard = useCallback(() => {
    setSelected(null);
    setClusterIds(null);
    setShowSites(false);
  }, []);

  const fitEveryone = () => {
    cameraAction.current += 1;
    phone.cancel();
    setSelected(null);
    setClusterIds(null);
    setShowSites(false);
    setFocusTarget(null);
    setFitTick(v => v + 1);
  };

  const retryMap = () => {
    setMapFailed(false);
    setRetryToken(v => v + 1);
  };

  const mode: MapSheetMode = showSites
    ? { kind: 'sites' }
    : picked
      ? { kind: 'worker', id: picked.id }
      : clusterWorkers.length > 1
        ? { kind: 'cluster', ids: clusterWorkers.map(d => d.id) }
        : { kind: 'overview' };
  const hasSelection = mode.kind !== 'overview';
  // Android Back puts the picked worker or sites sheet away before leaving the screen.
  useEffect(() => {
    if (!focused || !hasSelection) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { dismissCard(); return true; });
    return () => sub.remove();
  }, [focused, hasSelection, dismissCard]);
  const onLowHeight = useCallback((h: number) => setBottomH(h), []);

  const chips: { f: TeamFilter; label: string; icon: PhName }[] = [
    { f: 'all', label: t('fleet_filter_all', { n: counts.all }), icon: 'users' },
    { f: 'attention', label: t('fleet_filter_attention', { n: counts.attention }), icon: 'siren' },
    { f: 'offline', label: t('fleet_filter_offline', { n: counts.offline }), icon: 'offline' },
  ];
  if (filter === 'lowbat') chips.push({ f: 'lowbat', label: t('fleet_filter_lowbat', { n: counts.lowbat }), icon: 'batteryLow' });
  if (filter === 'overdue') chips.push({ f: 'overdue', label: t('fleet_filter_overdue', { n: counts.overdue }), icon: 'clock' });
  if (filter === 'profile') chips.push({ f: 'profile', label: t('fleet_filter_profile', { n: counts.profile }), icon: 'phone' });

  return (
    <View
      ref={areaRef}
      collapsable={false}
      style={[styles.flex, kbOverlap > 0 && { marginBottom: kbOverlap }]}
      onLayout={e => {
        setContainerH(e.nativeEvent.layout.height);
        fitToKeyboard();
      }}
    >
      <WatchMap
        style={StyleSheet.absoluteFill}
        accessibilityLabel={t('location_map_label')}
        camera={initialCamera}
        cameraIntent={intent}
        devices={points}
        selectedId={picked?.id}
        onSelectDevice={focusWorker}
        onChooseDevices={chooseCluster}
        onSelectZone={handleSelectZone}
        onPressMap={dismissCard}
        onCameraInteraction={() => {
          cameraAction.current += 1;
          phone.cancel();
        }}
        onMapFailure={handleMapFailure}
        retryToken={retryToken}
        circles={circles}
        phone={phone.fix ?? undefined}
        mapPadding={padding}
        mapOrnaments={mapOrnaments}
        active={focused}
      />

      {/* Smooth eased status-bar legibility scrim over full-bleed map (light + dark aware) */}
      {insets.top > 0 ? (
        <LinearGradient
          pointerEvents="none"
          colors={
            isDark
              ? [
                  'rgba(11, 17, 30, 0.90)',
                  'rgba(11, 17, 30, 0.68)',
                  'rgba(11, 17, 30, 0.32)',
                  'rgba(11, 17, 30, 0.08)',
                  'rgba(11, 17, 30, 0)',
                ]
              : [
                  'rgba(247, 248, 250, 0.92)',
                  'rgba(247, 248, 250, 0.70)',
                  'rgba(247, 248, 250, 0.32)',
                  'rgba(247, 248, 250, 0.08)',
                  'rgba(247, 248, 250, 0)',
                ]
          }
          locations={[0, 0.35, 0.65, 0.86, 1]}
          style={[styles.statusScrim, { height: insets.top + 32 }]}
        />
      ) : null}

      {/* Unified Floating Top Controls over full-bleed map */}
      <View
        style={[styles.top, { paddingTop: insets.top + 8 }]}
        pointerEvents="box-none"
        onLayout={e => setTopH(e.nativeEvent.layout.height)}
      >
        {header}
        {refreshError && onRetry ? (
          <QueryRecovery error={refreshError} retry={onRetry} busy={!!retrying} />
        ) : null}
        <View style={styles.topRow} pointerEvents="box-none">
          <View style={[styles.searchCapsule, floating, { backgroundColor: c.surface, borderColor: c.border }]}>
            <PhIcon name="search" size={16} color={c.text2} />
            <TextInput
              value={query}
              onChangeText={q => {
                setQuery(q);
                setShowSites(false);
              }}
              placeholder={t('search_wearers')}
              placeholderTextColor={c.text2}
              accessibilityLabel={t('search_wearers')}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              onSubmitEditing={Keyboard.dismiss}
              style={[styles.searchInput, { color: c.title }]}
            />
            {query.length > 0 ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('cancel')} onPress={() => setQuery('')} hitSlop={16}>
                <PhIcon name="close" size={16} color={c.text2} />
              </Pressable>
            ) : null}
          </View>
          {teamTrigger}
          <SampleDataPill />
          {readOnly ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('account_read_only')}
              hitSlop={4}
              onPress={() => toast(t('account_read_only'))}
              style={[styles.readOnlyPill, floating, { backgroundColor: c.surface, borderColor: c.border }]}
              className="active:opacity-75"
            >
              <PhIcon name="lock" size={12} color={c.text2} />
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('app_settings')}
            hitSlop={4}
            onPress={() => router.push('/settings')}
            style={[styles.gearBtn, floating, { backgroundColor: c.surface, borderColor: c.border }]}
            className="active:opacity-75"
          >
            <PhIcon name="gear" size={18} color={c.title} />
          </Pressable>
        </View>

        <ScrollView
          horizontal={!wrapChips}
          scrollEnabled={!wrapChips}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.filterStrip, wrapChips && styles.filterWrap]}
          accessibilityLabel={t('filter')}
        >
          {chips.map(({ f, label, icon }) => {
            const on = !showSites && filter === f;
            const extra = f === 'lowbat' || f === 'overdue' || f === 'profile';
            return (
              <PressableScale
                key={f}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={extra ? `${label}, ${t('safety_clear_filters')}` : label}
                hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                onPress={() => {
                  setShowSites(false);
                  if (extra) setFilter('all');
                  else if (filter !== f) {
                    hapticSelection();
                    setFilter(f);
                  }
                }}
                style={[styles.stripChip, floating, { backgroundColor: on ? c.accent : c.surface, borderColor: on ? c.accent : c.border }]}
              >
                <PhIcon name={icon} size={13} color={on ? c.onAccent : c.text2} fill={on && f === 'attention'} />
                <Txt variant="caption" weight="semibold" numberOfLines={1} style={{ color: on ? c.onAccent : c.title, fontSize: 12.5 }}>{label}</Txt>
                {extra ? <PhIcon name="close" size={12} color={c.onAccent} /> : null}
              </PressableScale>
            );
          })}

          {siteGroups.length > 0 ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityState={{ selected: showSites }}
              accessibilityLabel={t('map_sites_chip', { n: siteGroups.length })}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              onPress={() => {
                hapticSelection();
                setSelected(null);
                setClusterIds(null);
                setShowSites(v => !v);
              }}
              style={[styles.stripChip, floating, { backgroundColor: showSites ? c.accent : c.surface, borderColor: showSites ? c.accent : c.border }]}
            >
              <PhIcon name="building" size={13} color={showSites ? c.onAccent : c.title} />
              <Txt variant="caption" weight="semibold" numberOfLines={1} style={{ color: showSites ? c.onAccent : c.title, fontSize: 12.5 }}>
                {t('map_sites_chip', { n: siteGroups.length })}
              </Txt>
            </PressableScale>
          ) : null}

          {quietList.length > 0 ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityState={{ selected: showQuiet }}
              accessibilityLabel={t('loc_quiet', { n: quietList.length })}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              onPress={() => {
                hapticSelection();
                setQuiet(v => !v);
                setSelected(null);
                setClusterIds(null);
                setShowSites(false);
                setFocusTarget(null);
              }}
              style={[styles.stripChip, floating, { backgroundColor: showQuiet ? c.accent : c.surface, borderColor: showQuiet ? c.accent : c.border }]}
            >
              <PhIcon name="clock" size={13} color={showQuiet ? c.onAccent : c.title} />
              <Txt variant="caption" weight="semibold" numberOfLines={1} style={{ color: showQuiet ? c.onAccent : c.title, fontSize: 12.5 }}>
                {t('loc_quiet', { n: quietList.length })}
              </Txt>
            </PressableScale>
          ) : null}
        </ScrollView>
      </View>

      <View
        style={[styles.fabStack, { top: (topH > 0 ? topH : insets.top + 104) + 8 }]}
        pointerEvents="box-none"
      >
        {phone.supported ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('phone_location_action')}
            disabled={phone.status === 'locating'}
            onPress={() => {
              hapticSelection();
              phone.locate();
            }}
            style={[styles.fab, floating, { backgroundColor: c.surface, borderColor: c.border }]}
            className="active:opacity-80"
          >
            <PhIcon name="gps" size={20} color={phone.status === 'locating' ? c.link : c.title} />
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('loc_fit')}
          onPress={fitEveryone}
          style={[styles.fab, floating, { backgroundColor: c.surface, borderColor: c.border }]}
          className="active:opacity-80"
        >
          <PhIcon name="users" size={20} color={c.title} />
        </Pressable>
        {hasSiteZones ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('tab_zones')}
            accessibilityState={{ selected: zonesVisible }}
            onPress={() => {
              hapticSelection();
              if (showSites) setShowSites(false);
              setShowZoneOverlays(v => !v);
            }}
            style={[
              styles.fab,
              floating,
              {
                backgroundColor: zonesVisible ? c.accent : c.surface,
                borderColor: zonesVisible ? c.accent : c.border,
              },
            ]}
            className="active:opacity-80"
          >
            <PhIcon name="geofence" size={20} color={zonesVisible ? c.onAccent : c.title} />
          </Pressable>
        ) : null}
      </View>

      {/* Notices sit just above the sheet's lowest stop, never under it. */}
      <View style={[styles.bottom, { bottom: bottomH + 12 }]} pointerEvents="box-none">
        {phone.supported && phone.status !== 'idle' && phone.status !== 'ready' ? (
          <View style={[styles.noticeCard, floating, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Txt variant="caption" accessibilityLiveRegion="polite" style={{ color: c.title }}>
              {t(`phone_location_${phone.status}`)}
            </Txt>
            {phone.status === 'settings' || phone.status === 'disabled' ? (
              <View style={styles.cardActions}>
                <SafetyActionBtn variant="primary" icon="gear" label={t('phone_location_open_settings')} onPress={phone.openSettings} style={styles.flex} />
              </View>
            ) : null}
          </View>
        ) : null}
        {mapFailed ? (
          <Animated.View
            entering={reduced ? undefined : enterFade}
            exiting={reduced ? undefined : exitFade}
            style={[styles.noticeCard, floating, { backgroundColor: c.surface, borderColor: c.border }]}
          >
            <Txt variant="caption" style={{ color: c.title }}>
              {t('location_map_failed')}
            </Txt>
            <View style={styles.cardActions}>
              <SafetyActionBtn variant="primary" icon="refresh" label={t('retry')} onPress={retryMap} style={styles.flex} />
            </View>
          </Animated.View>
        ) : null}

        {!mapFailed && points.length === 0 && ordered.length > 0 && !picked && !showSites ? (
          <View style={[styles.emptyPill, floating, { backgroundColor: c.surface, borderColor: c.border }]}>
            <PhIcon name="pin" size={15} color={c.text2} />
            <Txt variant="caption" weight="medium" style={{ color: c.text2 }}>
              {t('loc_no_position')}
            </Txt>
          </View>
        ) : null}
      </View>

      <MapSheet
        containerH={containerH}
        mode={mode}
        workers={ordered}
        clusterWorkers={clusterWorkers}
        reports={reports}
        oldIds={oldIds}
        overdueIds={overdueIds}
        siteGroups={siteGroups}
        urgentBySite={urgentBySite}
        nameOf={nameOf}
        focused={focused}
        filtered={filter !== 'all' || query.trim().length > 0 || showQuiet}
        addPhone={filter === 'profile'}
        total={devices.length}
        onPick={focusWorker}
        onClear={dismissCard}
        onClearFilters={() => {
          setFilter('all');
          setQuery('');
          setQuiet(false);
        }}
        onOpenSite={onOpenSite}
        onCloseSites={() => setShowSites(false)}
        onLowHeight={onLowHeight}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 14, paddingBottom: 4, gap: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  searchCapsule: {
    flex: 1,
    minWidth: 0,
    height: 44,
    borderRadius: 12,
    borderCurve: 'continuous',
    paddingHorizontal: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  searchInput: { flex: 1, minWidth: 0, fontSize: 14, paddingVertical: 8 },
  readOnlyPill: {
    width: 38,
    height: 44,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Icon-only: a fixed square, so the search field gets the free width.
  gearBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterStrip: { gap: 7, paddingRight: 14, alignItems: 'center' },
  filterWrap: { flexDirection: 'row', flexWrap: 'wrap', paddingRight: 0 },
  stripChip: {
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    borderRadius: 12,
    borderCurve: 'continuous',
  },
  fabStack: {
    position: 'absolute',
    right: 14,
    gap: 8,
  },
  fab: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusScrim: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'column' },
  scrimBand: { width: '100%' },
  bottom: { position: 'absolute', left: 0, right: 0, paddingHorizontal: 16, gap: 10 },
  noticeCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 14,
    gap: 10,
  },
  emptyPill: {
    alignSelf: 'center',
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 99,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardActions: { flexDirection: 'row', gap: 10 },
});
