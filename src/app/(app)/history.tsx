// History: one local calendar day of positions on the map and connected vertical breadcrumb timeline.
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { InlineDatePicker, pickDate } from '@/components/pickers';
import { Empty, Icon, Screen } from '@/components/parts';
import { DeviceLoadState, QueryRecovery } from '@/components/QueryRecovery';
import { RadarUnavailable } from '@/components/RadarUnavailable';
import { PhIcon } from '@/components/safety/PhIcon';
import { SafetyCard, SafetyScreen, SafetyStackHeader } from '@/components/safety/SafetyChrome';
import { WatchMap } from '@/components/WatchMap';
import { Card, Txt } from '@/components/ui';
import { SafetyWorkerSwitcher, WearerHeader } from '@/components/WearerHeader';
import { isSafetyVariant } from '@/config/variant';
import { useDevices, usePlaceName, usePositionsForDay } from '@/hooks/queries';
import { currentLang } from '@/i18n';
import { addDays, collapse, dayKey, startOfDay, trailLine, type Pt } from '@/lib/days';
import { isEview, isRadar } from '@/lib/family';
import { precision } from '@/lib/format';
import { boundsOf } from '@/lib/geo';
import { googleMapsUrl } from '@/platform/system';
import { selectWatch, useSelectedWatch } from '@/state/selection';
import { palettes, TOUCH, useTheme } from '@/theme';


function HistoryScreen() {
  const { at, device } = useLocalSearchParams<{ at?: string; device?: string }>();
  return <HistoryContent key={`${device ?? ''}:${at ?? ''}`} at={at} routeDevice={device} />;
}

function HistoryContent({ at, routeDevice }: { at?: string; routeDevice?: string }) {
  const { t } = useTranslation();
  const { c, isDark } = useTheme();
  const safety = isSafetyVariant();
  const devices = useDevices();
  const selected = useSelectedWatch(devices.data);
  // A link names its worker: use it at once instead of the previously selected one until the effect below catches up.
  const current = (routeDevice ? devices.data?.find(d => d.id === routeDevice) : undefined) ?? selected;
  const [now] = useState(() => new Date());
  const today = startOfDay(now);
  const focusDate = at && Number.isFinite(Date.parse(at)) && Date.parse(at) <= now.getTime() ? new Date(at) : null;
  const [day, setDay] = useState(() => startOfDay(focusDate ?? new Date()));
  const [selectedPt, setSelectedPt] = useState<Pt | null>(null);
  // A point picked on one worker's day means nothing on another's: drop it when the worker changes.
  const [ptWorker, setPtWorker] = useState(current?.id);
  if (ptWorker !== current?.id) {
    setPtWorker(current?.id);
    setSelectedPt(null);
  }
  useEffect(() => { if (routeDevice) selectWatch(routeDevice); }, [routeDevice]);
  const positions = usePositionsForDay(current?.id, dayKey(day));
  const pts = useMemo(() => positions.data ?? [], [positions.data]);
  const bounds = useMemo(() => boundsOf(pts), [pts]);
  const rows = useMemo(() => collapse([...pts].reverse()).slice(0, 150), [pts]);
  const trail = useMemo(() => trailLine(pts), [pts]);
  const mapPoints = useMemo(
    () => pts.map(p => ({ lonlat: [p.lon, p.lat] as [number, number], gps: p.source !== 'lbs' })),
    [pts],
  );

  const safetyHeader = (
    <SafetyStackHeader
      title={t('history_title')}
      right={<SafetyWorkerSwitcher devices={devices.data} current={current} />}
    />
  );
  const header = <WearerHeader title={t('history_title')} current={current} devices={devices.data} back />;

  if (!current) {
    if (safety) {
      return (
        <SafetyScreen header={safetyHeader}>
          <DeviceLoadState error={devices.error} loading={devices.isLoading} retry={() => void devices.refetch()} busy={devices.isFetching} />
        </SafetyScreen>
      );
    }
    return <Screen header={header}><DeviceLoadState error={devices.error} loading={devices.isLoading} retry={() => void devices.refetch()} busy={devices.isFetching} /></Screen>;
  }

  const isToday = day.getTime() === today.getTime();
  const isYesterday = dayKey(addDays(today, -1)) === dayKey(day);
  const label = isToday
    ? t('today')
    : isYesterday
      ? t('yesterday')
      : day.toLocaleDateString(currentLang() === 'vi' ? 'vi-VN' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' });
  const shift = (n: number) => { setSelectedPt(null); setDay(d => addDays(d, n)); };
  const single = pts.length === 1 || (bounds && bounds[0] === bounds[2] && bounds[1] === bounds[3]);
  const lbsColor = isDark ? palettes.dark.warn : palettes.light.warn;
  const routeFocus = focusDate && routeDevice === current.id && dayKey(focusDate) === dayKey(day)
    ? pts.reduce<Pt | null>((best, p) => !best || Math.abs(Date.parse(p.ts) - focusDate.getTime()) < Math.abs(Date.parse(best.ts) - focusDate.getTime()) ? p : best, null)
    : null;
  const focus = selectedPt ?? routeFocus;

  if (safety) {
    return (
      <SafetyScreen
        header={safetyHeader}
        refreshing={positions.isRefetching}
        onRefresh={() => { void devices.refetch(); void positions.refetch(); }}
      >
        <SafetyCard style={styles.dayBarSafety}>
          <Pressable onPress={() => shift(-1)} accessibilityRole="button" accessibilityLabel={t('prev_day')} style={[styles.navBtnSafety, { backgroundColor: c.surface2 }]} hitSlop={6} className="active:opacity-70">
            <PhIcon name="back" color={c.title} size={17} />
          </Pressable>
          <Pressable
            style={styles.dayLabel}
            accessibilityRole="button"
            accessibilityLabel={`${label}. ${t('pick_day')}`}
            onPress={() => pickDate(day, today, d => { setSelectedPt(null); setDay(startOfDay(d)); })}
          >
            <Txt weight="bold" style={{ fontSize: 15.5, textAlign: 'center', color: c.title }}>
              {label}
            </Txt>
            <Txt variant="caption" muted style={[styles.numerals, { textAlign: 'center', fontSize: 12 }]}>
              {positions.isLoading ? '–' : t('n_points', { n: pts.length })}
            </Txt>
          </Pressable>
          {Platform.OS === 'ios' ? <InlineDatePicker value={day} max={today} onPick={d => { setSelectedPt(null); setDay(startOfDay(d)); }} /> : null}
          <Pressable
            onPress={() => shift(1)}
            disabled={isToday}
            accessibilityRole="button"
            accessibilityLabel={t('next_day')}
            accessibilityState={{ disabled: isToday }}
            style={[styles.navBtnSafety, { backgroundColor: c.surface2 }, isToday && { opacity: 0.35 }]}
            hitSlop={6}
            className="active:opacity-70"
          >
            <PhIcon name="next" color={c.title} size={17} />
          </Pressable>
        </SafetyCard>

        <QueryRecovery error={devices.error || positions.error} retry={() => { void devices.refetch(); void positions.refetch(); }} busy={positions.isFetching} />
        {focus ? (
          <View style={{ gap: 6 }}>
            <Txt variant="caption" weight="semibold" style={{ color: c.text2, paddingHorizontal: 2 }}>{t('selected_stop')}</Txt>
            <SafetyCard>
              <SafetyPointRow p={focus} first last selected lbsColor={lbsColor} showSource={isEview(current)} />
            </SafetyCard>
          </View>
        ) : null}

        {pts.length && bounds ? (
          <SafetyCard>
            <WatchMap
              style={styles.safetyMap}
              accessibilityLabel={t('history_title')}
              camera={focus ? { center: [focus.lon, focus.lat], zoom: 16 } : single ? { center: [pts[0]!.lon, pts[0]!.lat], zoom: 15 } : { bounds }}
              dot={focus ? [focus.lon, focus.lat] : null}
              trail={trail}
              points={mapPoints}
            />
            <View style={[styles.legendSafety, { borderTopColor: c.surface2 }]}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: c.ok }]} />
                <Txt variant="caption" muted>{t('src_gps')}</Txt>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: lbsColor }]} />
                <Txt variant="caption" muted>{t('src_lbs')}</Txt>
              </View>
            </View>
          </SafetyCard>
        ) : null}

        <SafetyCard>
          {rows.length ? (
            rows.map((p, i) => (
              <SafetyPointRow
                showSource={isEview(current)}
                key={`${p.ts}-${i}`}
                p={p}
                first={i === 0}
                last={i === rows.length - 1}
                selected={focus?.ts === p.ts}
                onSelect={() => setSelectedPt(p)}
                lbsColor={lbsColor}
              />
            ))
          ) : (
            <Empty text={positions.isLoading ? t('loading') : positions.error ? t('history_unavailable') : t('no_positions')} />
          )}
        </SafetyCard>
      </SafetyScreen>
    );
  }

  return (
    <Screen refreshing={positions.isRefetching} onRefresh={() => { void devices.refetch(); void positions.refetch(); }} header={header}>
      <Card style={styles.dayBar}>
        <Pressable onPress={() => shift(-1)} accessibilityRole="button" accessibilityLabel={t('prev_day')} style={styles.navBtn} hitSlop={6}>
          <Icon name="chevron-left" color={c.accent} size={28} />
        </Pressable>
        <Pressable
          style={styles.dayLabel}
          accessibilityRole="button"
          accessibilityLabel={`${label}. ${t('pick_day')}`}
          onPress={() => pickDate(day, today, d => { setSelectedPt(null); setDay(startOfDay(d)); })}
        >
          <Txt weight="bold" style={{ fontSize: 17, textAlign: 'center' }}>
            {label}
          </Txt>
          <Txt muted style={{ fontSize: 14, textAlign: 'center' }}>
            {positions.isLoading ? '–' : t('n_points', { n: pts.length })}
          </Txt>
        </Pressable>
        {Platform.OS === 'ios' ? <InlineDatePicker value={day} max={today} onPick={d => { setSelectedPt(null); setDay(startOfDay(d)); }} /> : null}
        <Pressable
          onPress={() => shift(1)}
          disabled={isToday}
          accessibilityRole="button"
          accessibilityLabel={t('next_day')}
          accessibilityState={{ disabled: isToday }}
          style={[styles.navBtn, isToday && { opacity: 0.3 }]}
          hitSlop={6}
        >
          <Icon name="chevron-right" color={c.accent} size={28} />
        </Pressable>
      </Card>

      <QueryRecovery error={devices.error || positions.error} retry={() => { void devices.refetch(); void positions.refetch(); }} busy={positions.isFetching} />
      {focus ? <View className="gap-2"><Txt weight="semibold">{t('selected_stop')}</Txt><Card className="p-0"><PointRow p={focus} first selected lbsColor={lbsColor} showSource={isEview(current)} /></Card></View> : null}

      {pts.length && bounds ? (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <WatchMap
            style={{ height: 320 }}
            accessibilityLabel={t('history_title')}
            camera={focus ? { center: [focus.lon, focus.lat], zoom: 16 } : single ? { center: [pts[0]!.lon, pts[0]!.lat], zoom: 15 } : { bounds }}
            dot={focus ? [focus.lon, focus.lat] : null}
            trail={trail}
            points={mapPoints}
          />
          <View style={styles.legend}>
            <View style={[styles.legendDot, { backgroundColor: c.ok }]} />
            <Txt muted style={{ fontSize: 14 }}>
              {t('src_gps')}
            </Txt>
            <View style={[styles.legendDot, { backgroundColor: lbsColor, marginLeft: 12 }]} />
            <Txt muted style={{ fontSize: 14 }}>
              {t('src_lbs')}
            </Txt>
          </View>
        </Card>
      ) : null}

      <Card style={{ padding: 0 }}>
        {rows.length ? (
          rows.map((p, i) => <PointRow showSource={isEview(current)} key={`${p.ts}-${i}`} p={p} first={i === 0} selected={focus?.ts === p.ts} onSelect={() => setSelectedPt(p)} lbsColor={lbsColor} />)
        ) : (
          <Empty text={positions.isLoading ? t('loading') : positions.error ? t('history_unavailable') : t('no_positions')} />
        )}
      </Card>
    </Screen>
  );
}

function SafetyPointRow({ p, first, last, selected, onSelect, lbsColor, showSource }: { p: Pt; first: boolean; last: boolean; selected?: boolean; onSelect?: () => void; lbsColor: string; showSource: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const place = usePlaceName(p);
  const time = new Date(p.ts).toLocaleTimeString(currentLang() === 'vi' ? 'vi-VN' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
  const where = place ?? `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;
  const openExternal = () => void Linking.openURL(googleMapsUrl(p.lat, p.lon));
  const dotColor = p.source === 'lbs' ? lbsColor : c.ok;
  return (
    <Pressable
      onPress={() => {
        if (onSelect && !selected) onSelect();
        else openExternal();
      }}
      accessibilityRole="link"
      accessibilityLabel={`${time}, ${where}, ${precision(t, p, { showSource })}`}
      accessibilityHint={t('open_maps_hint')}
      className="active:opacity-75"
      style={[
        styles.safetyPtRow,
        selected && onSelect && { backgroundColor: c.accentWeak },
      ]}
    >
      <Txt variant="caption" weight="bold" style={[styles.safetyPtTime, { color: selected ? c.title : c.text2 }]}>
        {time}
      </Txt>
      <View style={styles.spineCol} accessible={false}>
        {!first ? <View style={[styles.spineLineTop, { backgroundColor: c.border }]} /> : null}
        <View style={[styles.spineNodeDot, { backgroundColor: dotColor }]} />
        {!last ? <View style={[styles.spineLineBot, { backgroundColor: c.border }]} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Txt weight={selected ? 'semibold' : 'medium'} style={{ fontSize: 14, color: c.title }}>{where}</Txt>
        <Txt variant="caption" muted style={{ fontSize: 12.5 }}>{precision(t, p, { showSource })}</Txt>
      </View>
      <Pressable onPress={openExternal} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('open_maps_hint')}>
        <PhIcon name="navigate" size={16} color={selected ? c.title : c.text2} />
      </Pressable>
    </Pressable>
  );
}

function PointRow({ p, first, selected, onSelect, lbsColor, showSource }: { p: Pt; first: boolean; selected?: boolean; onSelect?: () => void; lbsColor: string; showSource: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const place = usePlaceName(p);
  const time = new Date(p.ts).toLocaleTimeString(currentLang() === 'vi' ? 'vi-VN' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
  const where = place ?? `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;
  const openExternal = () => void Linking.openURL(googleMapsUrl(p.lat, p.lon));
  return (
    <Pressable
      onPress={() => {
        if (onSelect && !selected) onSelect();
        else openExternal();
      }}
      accessibilityRole="link"
      accessibilityLabel={`${time}, ${where}, ${precision(t, p, { showSource })}`}
      accessibilityHint={t('open_maps_hint')}
      className="active:bg-surface2"
      style={[
        styles.row,
        selected && onSelect && { backgroundColor: c.accentWeak },
      ]}
    >
      <Txt weight="bold" style={{ width: 56, fontVariant: ['tabular-nums'], color: selected ? c.accent : c.title }}>
        {time}
      </Txt>
      <View style={[styles.legendDot, { backgroundColor: p.source === 'lbs' ? lbsColor : c.ok, marginTop: 8 }]} />
      <View style={{ flex: 1 }}>
        <Txt weight={selected ? 'semibold' : 'regular'} style={{ fontSize: 15 }}>{where}</Txt>
        <Txt muted style={{ fontSize: 14 }}>
          {precision(t, p, { showSource })}
        </Txt>
      </View>
      <Pressable onPress={openExternal} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('open_maps_hint')}>
        <Icon name="open-in-new" size={18} color={selected ? c.accent : c.text2} />
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  numerals: { fontVariant: ['tabular-nums'] },
  dayBarSafety: { flexDirection: 'row', alignItems: 'center', padding: 8, gap: 8 },
  navBtnSafety: { width: 38, height: 38, borderRadius: 10, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  safetyMap: { height: 290 },
  legendSafety: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 14, paddingVertical: 10, },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  safetyPtRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, minHeight: 54 },
  safetyPtTime: { width: 44, fontVariant: ['tabular-nums'], fontSize: 12.5 },
  spineCol: { width: 14, alignItems: 'center', alignSelf: 'stretch', marginVertical: -12, justifyContent: 'center' },
  spineLineTop: { position: 'absolute', top: 0, bottom: '50%', width: 1.5 },
  spineLineBot: { position: 'absolute', top: '50%', bottom: 0, width: 1.5 },
  spineNodeDot: { width: 9, height: 9, borderRadius: 4.5, zIndex: 1 },

  dayBar: { flexDirection: 'row', alignItems: 'center', padding: 8, gap: 4 },
  navBtn: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  dayLabel: { flex: 1, minHeight: TOUCH, justifyContent: 'center' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 12, minHeight: TOUCH },
});

export default function History() {
  const { t } = useTranslation();
  const { device: routeDevice } = useLocalSearchParams<{ device?: string }>();
  const devices = useDevices();
  const selected = useSelectedWatch(devices.data);
  // The radar check must look at the worker the link names, not the one selected before it.
  const current = (routeDevice ? devices.data?.find(d => d.id === routeDevice) : undefined) ?? selected;
  if (current && isRadar(current)) return <RadarUnavailable title={t('history_title')} current={current} devices={devices.data} />;
  return <HistoryScreen />;
}
