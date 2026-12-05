// The hub's status card: each person, where they last reported and how long ago, with an active alert first and in red.
// It uses NaviCare's status and incident rules, so old data and alerts read the same as everywhere else.
import { useQueries } from '@tanstack/react-query';
import { router } from 'expo-router';
import { View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import type { Device } from '@/api/schemas';
import { qk, usePlaceName, useZones } from '@/hooks/queries';
import { useIncidentNow } from '@/hooks/useIncidents';
import { kindText, splitKinds } from '@/lib/alarms';
import { freshness } from '@/lib/freshness';
import { ago } from '@/lib/format';
import { watchStatus, type StatusKey, type WatchStatus } from '@/lib/status';
import { useApi } from '@/session/session';
import { useHandling } from '@/state/profiles';

import { deviceTitle, smartFamily, useSmartDevices } from './hooks';
import { Group, Meta, Row, T } from './kit';
import { useM3 } from './m3';
import { SmartIcon } from './SmartIcon';

const SHOWN = 3;
/** Alarm checks per hub refresh. Family accounts sit far below this. */
const MAX_WATCHED = 12;
const REFRESH_MS = 30_000;
const RANK: Record<StatusKey, number> = { alert: 0, acknowledged: 1, removed: 2, lowbat: 3, outside: 4, offline: 5, safe: 6 };

function PersonRow({ device, status }: { device: Device; status: WatchStatus }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const place = usePlaceName(device.position);
  const name = deviceTitle(device);
  const urgent = status.key === 'alert';
  const what = status.alarm ? splitKinds(status.alarm.kind).map(k => kindText(t, k)).join(', ') : '';
  const stale = freshness(device.position?.ts, device.online).state === 'stale';
  const where = smartFamily(device) === 'radar' ? t('sm_room') : place ? (stale ? t('sm_hub_last', { place }) : place) : t('sm_no_position');
  const headline = urgent ? what : status.key === 'acknowledged' ? t('sm_hub_handling', { what }) : where;
  const fg = urgent ? '#FFFFFF' : c.onSurface;
  const sub = urgent ? '#FFFFFF' : c.onSurfaceVariant;
  const room = smartFamily(device) === 'radar';
  const low = device.battery !== null && device.battery < 20;
  const facts = urgent || status.key === 'acknowledged'
    ? [{ icon: 'clock' as const, text: ago(t, status.alarm?.ts) }, ...(place ? [{ icon: 'pin' as const, text: place }] : [])]
    : device.online
      ? [{ icon: 'clock' as const, text: ago(t, device.position?.ts ?? device.last_seen) }, ...(device.battery !== null ? [{ icon: low ? 'batteryLow' as const : 'batteryMedium' as const, text: `${device.battery}%`, color: low ? c.warn : undefined }] : [])]
      : [{ icon: 'offline' as const, text: t('sm_offline') }, { icon: 'clock' as const, text: t('sm_hub_last_report', { ago: ago(t, device.last_seen) }) }];
  return (
    <TouchableRipple
      onPress={() => (status.alarm && (urgent || status.key === 'acknowledged')
        ? router.push({ pathname: '/smart/device/[id]/alert/[alarm]', params: { id: device.id, alarm: status.alarm.id } })
        : room ? router.push({ pathname: '/smart/room/[id]', params: { id: device.id } })
        : router.push({ pathname: '/smart/device/[id]', params: { id: device.id } }))}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${headline}, ${facts.map(f => f.text).join(', ')}`}
      style={{ backgroundColor: urgent ? c.urgent : undefined }}
    >
      <View style={{ flexDirection: 'row', gap: 14, padding: 16, alignItems: 'flex-start' }}>
        <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderColor: urgent ? '#FFFFFF' : device.online ? c.positive : c.outline, backgroundColor: urgent ? '#FFFFFF' : c.primaryContainer, alignItems: 'center', justifyContent: 'center' }}>
          <T variant="titleLarge" color={urgent ? c.urgent : c.title}>{name.charAt(0).toUpperCase()}</T>
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <T variant="titleLarge" color={urgent ? '#FFFFFF' : c.title} numberOfLines={1}>{name}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <SmartIcon name={urgent ? 'warning' : status.key === 'acknowledged' ? 'handling' : 'pin'} size={18} color={fg} filled />
            <T variant="bodyLarge" color={fg} numberOfLines={1} style={{ flex: 1 }}>{headline}</T>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 2 }}>
            {facts.map(f => <Meta key={f.text} icon={f.icon} text={f.text} color={urgent ? sub : 'color' in f ? f.color : undefined} />)}
          </View>
        </View>
        <SmartIcon name="chevronRight" size={20} color={sub} />
      </View>
    </TouchableRipple>
  );
}

export function StatusCard() {
  const { t } = useTranslation();
  const { c } = useM3();
  const api = useApi();
  const { list } = useSmartDevices();
  const zones = useZones().data ?? [];
  const handling = useHandling();
  const watched = list.slice(0, MAX_WATCHED);
  const results = useQueries({ queries: watched.map(d => ({ queryKey: qk.alarms(d.id), queryFn: () => api.alarms(d.id), refetchInterval: REFRESH_MS })) });
  const alarms = results.flatMap(r => r.data ?? []);
  const now = useIncidentNow(alarms);
  if (!list.length) return null;
  const rows = watched
    .map(device => ({ device, status: watchStatus(device, alarms, zones, handling, now) }))
    .sort((a, b) => RANK[a.status.key] - RANK[b.status.key]);
  return (
    <Group>
      {rows.slice(0, SHOWN).map(r => <PersonRow key={r.device.id} device={r.device} status={r.status} />)}
      {list.length > SHOWN ? (
        <Row minHeight={48} label={t('sm_see_all', { n: list.length })} onPress={() => router.push('/smart/devices')}>
          <T variant="titleSmall" color={c.title} style={{ flex: 1, textAlign: 'center' }}>{t('sm_see_all', { n: list.length })}</T>
        </Row>
      ) : null}
    </Group>
  );
}
