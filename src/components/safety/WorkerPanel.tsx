// One worker, everything a supervisor needs on the first tap: who, what is wrong, where and how old that position is, and
// the actions (Accept when it is waiting, Call, Directions, Profile). Used by the map's pull-up sheet and by the modal
// sheet in the Incidents list, so there is one panel for a worker, not a card, a sheet and a second sheet.
// `WorkerPeek` is the first screenful; `WorkerMore` is what pulling the sheet up reveals.
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Device } from '@/api/schemas';
import { useDeviceIncident } from '@/components/IncidentOwnership';
import { Avatar } from '@/components/parts';
import { Txt } from '@/components/ui';
import { useAlarms, useDevice, usePlaceName, useZones } from '@/hooks/queries';
import { useAutoLocate } from '@/hooks/useAutoLocate';
import { useIncidentActions } from '@/hooks/useIncidentWorkflow';
import { useDeadlineNow } from '@/hooks/useIncidents';
import { useWatchActions } from '@/hooks/useWatchActions';
import { useWearer } from '@/hooks/useWearer';
import { useWearerRing } from '@/hooks/useWearerRing';
import { kindText, splitKinds } from '@/lib/alarms';
import { POSITION_FRESH_MS } from '@/lib/freshness';
import { ago, precision } from '@/lib/format';
import { positionCoordinate } from '@/lib/locationMap';
import { hasOldPosition, siteOf } from '@/lib/safetySites';
import { useAccount } from '@/session/session';
import { selectWatch } from '@/state/selection';
import { useTheme } from '@/theme';

import { callIncidentWorker, kindGlyph, signalReadout } from './incidentDisplay';
import { PhIcon } from './PhIcon';
import { SafetyActionBtn } from './SafetyPrimitives';

type PeekProps = {
  id: string;
  /** Shown as a close button when given (the map's sheet: back to the overview). */
  onClose?: () => void;
  /** Called before the profile opens (a modal puts itself away). */
  onBeforeOpen?: () => void;
  /** Ask a stale device for a fresh position while this is on screen. */
  autoLocate?: boolean;
  onLayout?: (height: number) => void;
};

export function WorkerPeek(props: PeekProps) {
  const { t } = useTranslation();
  const device = useDevice(props.id).data;
  if (!device) return <View onLayout={e => props.onLayout?.(e.nativeEvent.layout.height)} style={styles.peek}><Txt muted>{t('loading')}</Txt></View>;
  return <PeekInner {...props} device={device} />;
}

function PeekInner({ device, onClose, onBeforeOpen, autoLocate = false, onLayout }: PeekProps & { device: Device }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const { canWrite } = useAccount();
  const id = device.id;
  const wearer = useWearer(device);
  const ring = useWearerRing(device);
  const actions = useWatchActions(device);
  const incident = useDeviceIncident(id);
  const incidentActions = useIncidentActions(incident?.id);
  const zones = useZones().data ?? [];
  const p = device.position;
  const coord = positionCoordinate(p);
  const place = usePlaceName(coord && p ? p : null);
  const now = useDeadlineNow(p ? [Date.parse(p.ts) + POSITION_FRESH_MS + 1] : []);
  const site = siteOf(device, zones, now)?.name ?? wearer.profile.site ?? null;
  const old = hasOldPosition(device, now);
  const signal = signalReadout(t, device);
  const lowBat = device.battery !== null && device.battery < 20;
  const unaccepted = canWrite && incident?.lifecycle === 'new';

  // A profile opened on a stale fix asks the device for a new one, instead of showing "last update 13 hours ago".
  useAutoLocate({ device, enabled: autoLocate && canWrite, busy: actions.locating, ask: () => void actions.refresh({ silent: true }) });

  const what = incident ? splitKinds(incident.kind).map(k => kindText(t, k)).join(', ') : '';
  const statusText = incident
    ? [what, ago(t, incident.ts)].join(', ')
    : !device.online ? `${t('safety_offline')}, ${ago(t, device.last_seen)}`
    : lowBat ? t('safety_status_lowbat', { n: device.battery }) : t('picker_status_ok');
  const statusColor = incident ? c.sosText : !device.online ? c.text2 : lowBat ? c.warn : c.ok;
  const statusGlyph = incident ? kindGlyph(splitKinds(incident.kind)) : !device.online ? 'offline' : lowBat ? 'batteryLow' : 'check';
  const where = site ?? place ?? (p ? precision(t, p) : t('worker_no_pos'));
  const posAge = p ? ago(t, p.ts) : null;
  const sameAge = posAge && statusText.includes(posAge);
  const how = p ? [old ? t('loc_stale_pos') : null, precision(t, p), sameAge ? null : posAge].filter(Boolean).join(' · ') : null;
  const stack = fontScale > 1.25 || width < 360;

  const openProfile = () => {
    onBeforeOpen?.();
    selectWatch(id);
    router.push({ pathname: '/worker', params: { id } });
  };

  return (
    <View testID="map-worker-panel" onLayout={e => onLayout?.(e.nativeEvent.layout.height)} style={styles.peek}>
      <View style={styles.head}>
        <Avatar uri={wearer.photo} name={wearer.name} color={wearer.color} ring={incident ? c.sosFill : ring} size={48} />
        <View style={styles.flex}>
          <View style={styles.nameRow}>
            <Txt variant="h3" numberOfLines={1} style={[styles.name, { color: c.title }]} accessibilityRole="header">{wearer.name}</Txt>
            {unaccepted ? (
              <View style={[styles.chip, { backgroundColor: c.sosWeak, borderColor: c.sosBorder }]}>
                <Txt variant="caption" weight="bold" style={{ color: c.sosText, fontSize: 11 }}>{t('safety_unowned')}</Txt>
              </View>
            ) : null}
          </View>
          <View style={styles.statusLine}>
            <PhIcon name={statusGlyph} size={14} color={statusColor} fill={!!incident && incident.lifecycle === 'new'} />
            <Txt variant="caption" weight={incident ? 'semibold' : 'medium'} numberOfLines={1} style={[styles.flex, { color: statusColor }]}>{statusText}</Txt>
          </View>
          <View style={styles.metaLine}>
            <Fact icon={lowBat ? 'batteryLow' : 'batteryFull'} text={device.battery !== null ? `${device.battery}%` : '–'} warn={lowBat} />
            {signal && device.online ? <Fact icon={signal.icon} text={signal.label} /> : null}
          </View>
        </View>
        {onClose ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('loc_close')} onPress={onClose} style={styles.close} className="active:opacity-70">
            <PhIcon name="close" size={20} color={c.text2} />
          </Pressable>
        ) : null}
      </View>

      <View style={[styles.posCard, { backgroundColor: c.surface2 }]}>
        <PhIcon name={site ? 'building' : 'pin'} size={17} color={c.text2} />
        <View style={styles.flex}>
          <Txt weight="semibold" numberOfLines={2} style={{ color: c.title, fontSize: 14, lineHeight: 19 }}>{where}</Txt>
          {how ? <Txt variant="caption" numberOfLines={2} style={[styles.numerals, { color: old ? c.warn : c.text2, marginTop: 2 }]}>{how}</Txt> : null}
          {actions.message ? <Txt variant="caption" accessibilityLiveRegion="polite" style={{ color: c.text2, marginTop: 2 }}>{actions.message}</Txt> : null}
        </View>
        {canWrite ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('home_update_location')}
            accessibilityState={{ disabled: actions.locating, busy: actions.locating }}
            disabled={actions.locating}
            onPress={() => void actions.refresh()}
            style={styles.refresh}
            className="active:opacity-70"
          >
            {actions.locating ? <ActivityIndicator size="small" color={c.title} /> : <PhIcon name="refresh" size={18} color={c.title} />}
          </Pressable>
        ) : null}
      </View>

      {unaccepted ? (
        <SafetyActionBtn variant="sos" icon="hand" label={t('safety_accept_short')} busy={incidentActions.busy} onPress={() => void incidentActions.accept()} />
      ) : null}
      <View style={[styles.actions, stack && styles.actionsStack]}>
        <SafetyActionBtn variant={unaccepted ? 'outline' : 'primary'} icon="phone" label={t('safety_call_short')} onPress={() => callIncidentWorker(wearer.phone, id, wearer.name, onBeforeOpen)} style={styles.flex} />
        <SafetyActionBtn variant="outline" icon="navigate" label={t('directions')} disabled={!coord} onPress={() => actions.directions()} style={styles.flex} />
        <SafetyActionBtn variant="outline" icon="user" label={t('peek_open_profile')} onPress={openProfile} style={styles.flex} />
      </View>
    </View>
  );
}

function Fact({ icon, text, warn }: { icon: 'batteryLow' | 'batteryFull' | NonNullable<ReturnType<typeof signalReadout>>['icon']; text: string; warn?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={styles.fact}>
      <PhIcon name={icon} size={16} color={warn ? c.sosText : c.text2} />
      <Txt variant="caption" weight="medium" numberOfLines={1} style={{ color: warn ? c.sosText : c.title }}>{text}</Txt>
    </View>
  );
}

/** What pulling the sheet up adds: the device, and the last few things it reported. */
export function WorkerMore({ id }: { id: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { canConfigure } = useAccount();
  const device = useDevice(id).data;
  const recent = [...(useAlarms(id).data ?? [])].filter(a => !a.historical).sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts)).slice(0, 4);
  return (
    <View style={styles.more}>
      {canConfigure ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => { selectWatch(id); router.push({ pathname: '/device', params: { id } }); }}
          style={[styles.moreRow, styles.moreTap, { borderTopColor: c.surface2 }]}
          className="active:opacity-75"
        >
          <PhIcon name="sliders" size={18} color={c.text2} />
          <Txt weight="medium" style={[styles.flex, { color: c.title }]}>{t('worker_device_settings')}</Txt>
          <PhIcon name="next" size={16} color={c.text2} />
        </Pressable>
      ) : null}
      {device?.model || device?.imei ? (
        <View style={[styles.moreRow, { borderTopColor: c.surface2 }]}>
          <PhIcon name="watch" size={18} color={c.text2} />
          <View style={styles.flex}>
            <Txt variant="caption" style={{ color: c.text2 }}>{t('peek_device')}</Txt>
            <Txt weight="medium" numberOfLines={1} style={{ color: c.title }}>{device.model ?? `IMEI ${device.imei}`}</Txt>
            {device.model && device.imei ? <Txt variant="caption" style={{ color: c.text2 }}>{`IMEI ${device.imei}`}</Txt> : null}
          </View>
        </View>
      ) : null}
      <View style={styles.recent}>
        <View style={styles.recentHead}>
          <PhIcon name="history" size={14} color={c.text2} />
          <Txt variant="caption" weight="semibold" accessibilityRole="header" style={{ color: c.text2 }}>{t('peek_recent')}</Txt>
        </View>
        {recent.length ? recent.map(a => (
          <View key={a.id} style={[styles.recentRow, { borderTopColor: c.surface2 }]}>
            <PhIcon name={kindGlyph(splitKinds(a.kind))} size={17} color={c.text2} />
            <Txt weight="medium" numberOfLines={1} style={[styles.flex, { color: c.title }]}>{splitKinds(a.kind).map(k => kindText(t, k)).join(', ')}</Txt>
            <Txt variant="caption" style={[styles.numerals, { color: c.text2 }]}>{ago(t, a.ts)}</Txt>
          </View>
        )) : <Txt variant="caption" style={{ color: c.text2 }}>{t('peek_no_recent')}</Txt>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  peek: { paddingHorizontal: 16, paddingTop: 2, paddingBottom: 10, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 3 },
  name: { flexShrink: 1 },
  chip: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, borderCurve: 'continuous', },
  close: { width: 48, height: 48, marginRight: -8, alignItems: 'center', justifyContent: 'center' },
  posCard: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderCurve: 'continuous' },
  numerals: { fontVariant: ['tabular-nums'] },
  refresh: { width: 40, height: 40, marginRight: -6, alignItems: 'center', justifyContent: 'center' },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actions: { flexDirection: 'row', gap: 8 },
  actionsStack: { flexDirection: 'column' },
  more: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  moreRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingTop: 12, },
  moreTap: { alignItems: 'center', minHeight: 48, paddingTop: 0 },
  recent: { gap: 4 },
  recentHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  recentRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, },
});
