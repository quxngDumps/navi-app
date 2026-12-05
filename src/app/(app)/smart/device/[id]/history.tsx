// A device's history: one day at a time, the trail on the map and the places it reported, newest first.
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePlaceName, usePositionsForDay } from '@/hooks/queries';
import { currentLang } from '@/i18n';
import { addDays, collapse, dayKey, startOfDay, trailLine, type Pt } from '@/lib/days';
import { precision } from '@/lib/format';
import { boundsOf } from '@/lib/geo';
import { Group, IconBtn, Message, NoData, Page, Pin, Row, T } from '@/smart/kit';
import { SHAPE, useM3 } from '@/smart/m3';
import { useSmartDevice } from '@/smart/hooks';
import { SmartMap } from '@/smart/SmartMap';

function PointRow({ p, selected, onSelect }: { p: Pt; selected: boolean; onSelect: () => void }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const place = usePlaceName(p);
  const time = new Date(p.ts).toLocaleTimeString(currentLang() === 'vi' ? 'vi-VN' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
  const where = place ?? `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;
  const how = precision(t, p, { showSource: true });
  return (
    <Row minHeight={64} onPress={onSelect} label={`${time}, ${where}, ${how}`}>
      <T variant="titleMedium" color={selected ? c.primary : c.title} style={{ width: 56, fontVariant: ['tabular-nums'] }}>{time}</T>
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="bodyLarge" color={selected ? c.primary : c.onSurface}>{where}</T>
        <T variant="bodySmall" color={c.onSurfaceVariant}>{how}</T>
      </View>
    </Row>
  );
}

export default function SmartHistory() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { c } = useM3();
  const insets = useSafeAreaInsets();
  const { device } = useSmartDevice(id);
  const [today] = useState(() => startOfDay(new Date()));
  const [day, setDay] = useState(today);
  const [picked, setPicked] = useState<Pt | null>(null);
  const positions = usePositionsForDay(id, dayKey(day));
  const pts = positions.data ?? [];
  const rows = collapse([...pts].reverse()).slice(0, 150);
  const bounds = boundsOf(pts);
  const spread = !!bounds && (bounds[0] !== bounds[2] || bounds[1] !== bounds[3]);
  const focus = picked && pts.some(p => p.ts === picked.ts) ? picked : rows[0] ?? null;
  const isToday = day.getTime() === today.getTime();
  const label = isToday ? t('today') : dayKey(addDays(today, -1)) === dayKey(day) ? t('yesterday') : day.toLocaleDateString(currentLang() === 'vi' ? 'vi-VN' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' });
  const shift = (n: number) => { setPicked(null); setDay(d => addDays(d, n)); };
  return (
    <Page title={t('sm_history')} scroll={false} refreshing={positions.isRefetching} onRefresh={() => void positions.refetch()}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 16 }} refreshControl={undefined}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <IconBtn icon="back" label={t('prev_day')} onPress={() => shift(-1)} color={c.title} />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <T variant="titleMedium" accessibilityRole="header">{label}</T>
            <T variant="bodySmall" color={c.onSurfaceVariant}>{t('n_points', { n: pts.length })}</T>
          </View>
          <View style={{ opacity: isToday ? 0.3 : 1 }}>
            <IconBtn icon="chevronRight" label={t('next_day')} onPress={() => { if (!isToday) shift(1); }} color={c.title} />
          </View>
        </View>
        {focus ? (
          <View style={{ height: 260, borderRadius: SHAPE.lg, overflow: 'hidden' }}>
            <SmartMap lon={focus.lon} lat={focus.lat} satellite={false} label={t('sm_history')} trail={trailLine(pts)} fit={!picked && spread ? bounds : null}>
              <Pin online={device?.online ?? false} size={28} />
            </SmartMap>
          </View>
        ) : null}
        {rows.length ? (
          <Group>{rows.map((p, i) => <PointRow key={`${p.ts}-${i}`} p={p} selected={focus?.ts === p.ts} onSelect={() => setPicked(p)} />)}</Group>
        ) : positions.error ? <Message>{t('history_unavailable')}</Message> : <NoData text={positions.isLoading ? t('loading') : t('no_positions')} />}
      </ScrollView>
    </Page>
  );
}
