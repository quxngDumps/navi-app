// Navi Safety Worker Dossier:
// Unboxed worker identity hero + smart status pills on canvas, standalone incident takeover when active,
// map stage with top-left freshness badge, featured Device Settings card, and 2x2 operational tool grid.
import { router, useIsFocused, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useDeviceIncident } from '@/components/IncidentOwnership';
import { Avatar } from '@/components/parts';
import { PhIcon } from '@/components/safety/PhIcon';
import { SafetyCard, SafetyScreen, SafetySectionLabel, SafetyStackHeader, SafetySymbolBox } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { StateView } from '@/components/safety/StateView';
import { Txt } from '@/components/ui';
import { WatchMap } from '@/components/WatchMap';
import { useDevice, useDeviceSettings, usePlaceName, useZones } from '@/hooks/queries';
import { useAutoLocate } from '@/hooks/useAutoLocate';
import { useDeadlineNow } from '@/hooks/useIncidents';
import { useIncidentActions } from '@/hooks/useIncidentWorkflow';
import { useWatchActions } from '@/hooks/useWatchActions';
import { useWearer } from '@/hooks/useWearer';
import { useWearerRing } from '@/hooks/useWearerRing';
import { kindText, splitKinds } from '@/lib/alarms';
import { incidentTier } from '@/lib/safetyPriority';
import { useWaitingText } from '@/hooks/useWaitingText';
import { isEview } from '@/lib/family';
import { ago, precision } from '@/lib/format';
import { POSITION_FRESH_MS } from '@/lib/freshness';
import { positionCoordinate } from '@/lib/locationMap';
import { hasOldPosition, siteOf } from '@/lib/safetySites';
import { deviceProtectionSummary } from '@/lib/safetyWelfare';
import { signalOf } from '@/lib/status';
import { useAccount } from '@/session/session';
import { selectWatch } from '@/state/selection';
import { floating, useTheme } from '@/theme';
import type { PhName } from '@/theme/phosphor';


function alarmSymbol(kind: string): PhName {
  const k = kind.toLowerCase();
  if (k.includes('fall')) return 'fall';
  if (k.includes('motion') || k.includes('tilt')) return 'walk';
  return 'siren';
}

const openTool = (id: string, pathname: '/history' | '/zones' | '/health' | '/device', params?: Record<string, string>) => {
  selectWatch(id);
  router.push({ pathname, params });
};

export default function Worker() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id?: string }>();
  // Polling stops while another screen is in front of this one.
  const focused = useIsFocused();
  const query = useDevice(id, focused);
  useEffect(() => {
    if (id) selectWatch(id);
  }, [id]);

  if (!id || (!query.data && query.isError)) {
    // Without an id there is nothing to retry: send the person back to the roster instead.
    const action = id
      ? { label: t('retry'), onPress: () => void query.refetch() }
      : { label: t('back'), onPress: () => (router.canGoBack() ? router.back() : router.replace('/team')) };
    return (
      <SafetyScreen header={<SafetyStackHeader title={t('safety_roster')} />}>
        <StateView icon="warning" title={t('state_error_title')} action={action} />
      </SafetyScreen>
    );
  }
  if (!query.data) {
    return (
      <SafetyScreen header={<SafetyStackHeader title={t('loading')} />}>
        <Txt muted>{t('loading')}</Txt>
      </SafetyScreen>
    );
  }
  return <WorkerPage device={query.data} focused={focused} refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />;
}

function WorkerPage({ device, focused, refreshing, onRefresh }: { device: NonNullable<ReturnType<typeof useDevice>['data']>; focused: boolean; refreshing: boolean; onRefresh: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { account, canWrite, canConfigure } = useAccount();
  const singleCol = useWindowDimensions().fontScale >= 1.3;
  const wearer = useWearer(device);
  const ring = useWearerRing(device);
  const actions = useWatchActions(device);
  // Opening a profile never shows a stale position the device could simply be asked to refresh.
  useAutoLocate({ device, enabled: focused && canWrite, busy: actions.locating, ask: () => void actions.refresh({ silent: true }) });
  const incident = useDeviceIncident(device.id);
  const incidentActions = useIncidentActions(incident?.id);
  const zones = useZones(focused);
  const deviceSettings = useDeviceSettings(isEview(device) ? device.id : undefined, focused);
  const protection = deviceProtectionSummary(deviceSettings.data);
  const p = device.position;
  const coord = positionCoordinate(p);
  const place = usePlaceName(coord && p ? p : null);
  const now = useDeadlineNow(p ? [Date.parse(p.ts) + POSITION_FRESH_MS + 1] : []);
  const site = useMemo(() => siteOf(device, zones.data ?? [], now), [device, zones.data, now]);
  const live = incident && incident.lifecycle !== 'resolved';
  const fresh = live && incident.lifecycle === 'new';
  const urgent = fresh && incidentTier(incident.severity, incident.kind) === 1;
  const waiting = useWaitingText(fresh ? incident.ts : null);
  const what = incident ? splitKinds(incident.kind).map(k => kindText(t, k)).join(', ') : '';
  const posAge = p ? ago(t, p.ts) : null;
  const old = hasOldPosition(device, now);
  const lowBat = device.battery !== null && device.battery < 20;
  const batIcon: PhName = lowBat ? 'batteryLow' : device.battery !== null && device.battery < 50 ? 'batteryMedium' : 'batteryFull';
  const signal = signalOf(device);
  const lastSeenText = device.last_seen ? ago(t, device.last_seen) : null;
  const connText = !device.online
    ? [t('offline_short'), lastSeenText].filter(Boolean).join(', ')
    : [signal !== 'unknown' ? `4G ${t(`signal_${signal}`)}` : t('online_short'), lastSeenText].filter(Boolean).join(', ');
  const connIconColor = !device.online ? c.text2 : signal === 'weak' ? c.warn : c.title;
  const roleAndTeam = [wearer.profile.role || device.role, device.team].filter(Boolean).join(', ') || wearer.subtitle || null;
  const imeiTail = (device.imei ?? device.id).slice(-4);
  const deviceSubtitle = [device.model, imeiTail ? t('device_tail', { tail: imeiTail }) : null].filter(Boolean).join(', ');
  const precisionLine = p ? precision(t, p, { showSource: true }) : null;
  const footerMetaLine = [precisionLine, !coord ? posAge : null].filter(Boolean).join(', ');

  const holder = incident?.owner ?? incident?.ack_by;
  const ownerLabel =
    live && !fresh
      ? holder === account?.user
        ? t('safety_queue_mine')
        : holder
          ? t('safety_queue_owner', { who: holder })
          : t('incident_acknowledged')
      : null;

  // Editing and asking the device for a fix both change something; a read-only account only looks.
  const editBtn = canWrite ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('edit_profile')}
      hitSlop={4}
      onPress={() => router.push({ pathname: '/profile', params: { id: device.id } })}
      className="active:opacity-75"
      style={[styles.editChip, { backgroundColor: c.surface, borderColor: c.borderStrong }]}
    >
      <PhIcon name="user" size={15} color={c.title} />
      <Txt variant="caption" weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 13 }}>
        {t('dev_edit_short')}
      </Txt>
    </Pressable>
  ) : undefined;

  const openEvents = () => {
    selectWatch(device.id);
    router.push(`/worker-events?id=${encodeURIComponent(device.id)}` as Href);
  };

  const tools: { key: string; icon: PhName; title: string; onPress: () => void }[] = [
    { key: 'events', icon: 'bell', title: t('worker_events'), onPress: openEvents },
    { key: 'history', icon: 'history', title: t('dev_tile_history'), onPress: () => openTool(device.id, '/history') },
    { key: 'zones', icon: 'geofence', title: t('tab_zones'), onPress: () => openTool(device.id, '/zones') },
    { key: 'activity', icon: 'walk', title: t('worker_activity'), onPress: () => openTool(device.id, '/health') },
  ];

  return (
    <SafetyScreen refreshing={refreshing} onRefresh={onRefresh} header={<SafetyStackHeader title={t('wearer_profile')} right={editBtn} />}>
      {/* 1. Active Incident Card (explicit ownership wording + one-tap Accept) */}
      {live ? (
        <View
          style={[
            styles.incidentCard,
            {
              backgroundColor: urgent ? c.sosWeak : c.surface,
              ...(urgent ? { borderColor: c.sosBorder, borderWidth: 1.5 } : null),
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${what}, ${ago(t, incident.ts)}`}
            onPress={() => router.push({ pathname: '/sos', params: { id: incident.id, device: device.id } })}
            style={styles.incidentHead}
            className="active:opacity-80"
          >
            <View style={styles.incidentTopRow}>
              <View style={[styles.inlineRow, styles.flex]}>
                <PhIcon
                  name={alarmSymbol(incident.kind)}
                  fill={urgent && alarmSymbol(incident.kind) === 'siren'}
                  size={17}
                  color={urgent ? c.sosText : c.title}
                />
                <Txt weight="bold" numberOfLines={1} style={[styles.flex, { color: urgent ? c.sosText : c.title, fontSize: 15.5 }]}>
                  {what}
                </Txt>
              </View>
              <View style={styles.inlineRow}>
                <Txt variant="caption" weight="semibold" style={[styles.numerals, { color: urgent ? c.sosText : c.text2 }]}>
                  {waiting ?? ago(t, incident.ts)}
                </Txt>
                <PhIcon name="next" size={15} color={urgent ? c.sosText : c.text2} />
              </View>
            </View>
            <View style={styles.inlineRow}>
              <PhIcon name={fresh ? 'warning' : 'hand'} size={13} color={urgent ? c.sosText : c.title} />
              <Txt variant="caption" weight="semibold" style={{ color: urgent ? c.sosText : c.title }}>
                {fresh ? t('safety_unowned') : ownerLabel}
              </Txt>
            </View>
          </Pressable>
          {fresh && canWrite ? (
            <SafetyActionBtn
              variant={urgent ? 'sos' : 'primary'}
              icon="hand"
              label={t('safety_accept_short')}
              busy={incidentActions.busy}
              onPress={() => void incidentActions.accept()}
            />
          ) : null}
          {incidentActions.failed ? (
            <Txt variant="caption" style={{ color: c.sosText }} accessibilityLiveRegion="polite">
              {t('inc_failed')}
            </Txt>
          ) : null}
        </View>
      ) : null}

      {/* 2. Unboxed Worker Identity Hero + Inline Smart Status Pills + Primary Actions */}
      <View style={styles.heroSection}>
        <View style={styles.identityRow}>
          <Avatar uri={wearer.photo} name={wearer.name} color={wearer.color} ring={urgent ? c.sosFill : live ? c.title : ring} size={64} />
          <View style={styles.heroMeta}>
            <Txt variant="h2" numberOfLines={2} style={[styles.workerName, { color: c.title }]}>
              {wearer.name}
            </Txt>
            {roleAndTeam ? (
              <Txt variant="caption" muted numberOfLines={1}>
                {roleAndTeam}
              </Txt>
            ) : null}
          </View>
        </View>

        <View style={styles.pillRow}>
          <View style={[styles.statusPill, { backgroundColor: c.surface, borderColor: c.border }]}>
            <PhIcon name={device.online ? 'wifi' : 'offline'} size={14} color={connIconColor} />
            <Txt
              variant="caption"
              weight="semibold"
              style={[styles.numerals, styles.pillText, { color: !device.online ? c.text2 : c.title }]}
            >
              {connText}
            </Txt>
          </View>

          {device.battery !== null ? (
            <View
              style={[
                styles.statusPill,
                lowBat
                  ? { backgroundColor: c.warmWeak, borderColor: c.warmBorder, borderWidth: 1 }
                  : { backgroundColor: c.surface, borderColor: c.border },
              ]}
            >
              <PhIcon name={batIcon} size={14} color={lowBat ? c.warn : c.text2} />
              <Txt
                variant="caption"
                weight="semibold"
                style={[styles.numerals, styles.pillText, { color: lowBat ? c.warn : c.title }]}
              >
                {`${t('battery')} ${device.battery}%`}
              </Txt>
            </View>
          ) : null}

          {protection !== 'unknown' ? (
            (() => {
              const warnProt = protection === 'missing_sos' || protection === 'alerts_off';
              const protLabel = t(
                protection === 'missing_sos'
                  ? 'worker_prot_no_sos'
                  : protection === 'alerts_off'
                    ? 'worker_prot_off'
                    : 'worker_prot_on',
              );
              const content = (
                <>
                  <PhIcon name={protection === 'missing_sos' ? 'warning' : 'shield'} size={14} color={warnProt ? c.warn : c.ok} />
                  <Txt variant="caption" weight="semibold" style={[styles.pillText, { color: warnProt ? c.warn : c.title }]}>
                    {protLabel}
                  </Txt>
                </>
              );
              const pillStyle = [
                styles.statusPill,
                warnProt
                  ? { backgroundColor: c.warmWeak, borderColor: c.warmBorder, borderWidth: 1 }
                  : { backgroundColor: c.surface, borderColor: c.border },
              ];
              return canConfigure ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={protLabel}
                  onPress={() => openTool(device.id, '/device')}
                  className="active:opacity-75"
                  style={pillStyle}
                >
                  {content}
                </Pressable>
              ) : (
                <View style={pillStyle}>{content}</View>
              );
            })()
          ) : null}

          {!wearer.phone && canWrite ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('worker_no_phone')}
              onPress={() => router.push({ pathname: '/profile', params: { id: device.id } })}
              className="active:opacity-75"
              style={[styles.statusPill, { backgroundColor: c.warmWeak, borderColor: c.warmBorder, borderWidth: 1 }]}
            >
              <PhIcon name="phone" size={14} color={c.warn} />
              <Txt variant="caption" weight="semibold" style={[styles.pillText, { color: c.warn }]}>
                {t('worker_no_phone')}
              </Txt>
            </Pressable>
          ) : null}
        </View>

        <View style={[styles.btnRow, singleCol && styles.btnCol]}>
          <SafetyActionBtn
            variant="primary"
            icon="phone"
            label={t('safety_call_short')}
            onPress={actions.call}
            style={singleCol ? undefined : styles.flex}
          />
          <SafetyActionBtn
            variant="outline"
            icon="navigate"
            label={t('directions')}
            disabled={!coord}
            onPress={() => actions.directions()}
            style={singleCol ? undefined : styles.flex}
          />
        </View>
      </View>

      {/* 3. Elevated Location Map Card with top-left Freshness Badge */}
      <SafetyCard>
        {coord && p ? (
          <View style={styles.mapFrame}>
            <WatchMap
              className="absolute inset-0"
              accessibilityLabel={t('map_label', { name: wearer.name })}
              camera={{ center: coord, zoom: 16 }}
              dot={coord}
              accuracy={p.source === 'lbs' ? p.accuracy : null}
              photo={wearer.photo}
              name={wearer.name}
              pinColor={urgent ? c.sosFill : live ? c.title : ring}
              identityColor={wearer.color}
              interactive={false}
            />
            {posAge ? (
              <View
                style={[
                  styles.mapAgeBadge,
                  old
                    ? { backgroundColor: c.warmWeak, borderColor: c.warmBorder, borderWidth: 1 }
                    : [{ backgroundColor: c.surface, }, floating],
                ]}
              >
                <Txt
                  variant="caption"
                  weight="semibold"
                  numberOfLines={1}
                  style={[styles.numerals, styles.mapAgeText, { color: old ? c.warn : c.title }]}
                >
                  {old ? `${t('loc_stale_pos')}, ${posAge}` : posAge}
                </Txt>
              </View>
            ) : null}
            {canWrite ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('home_update_location')}
                accessibilityState={{ disabled: actions.locating, busy: actions.locating }}
                disabled={actions.locating}
                hitSlop={6}
                onPress={() => void actions.refresh()}
                className="active:opacity-75"
                style={[styles.mapRefreshBtn, floating, { backgroundColor: c.surface }]}
              >
                {actions.locating ? <ActivityIndicator size="small" color={c.title} /> : <PhIcon name="refresh" size={18} color={c.title} />}
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <View style={styles.posBody}>
          <View style={styles.posHeadRow}>
            <View style={[styles.inlineRow, styles.flex]}>
              <PhIcon name={site ? 'building' : 'pin'} size={16} color={c.title} />
              <Txt weight="bold" numberOfLines={2} style={[styles.flex, styles.posTitle, { color: c.title }]}>
                {site ? site.name : place ?? t('worker_no_pos')}
              </Txt>
            </View>
            {canWrite && (!coord || !p) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('home_update_location')}
                accessibilityState={{ disabled: actions.locating, busy: actions.locating }}
                disabled={actions.locating}
                hitSlop={4}
                onPress={() => void actions.refresh()}
                className="active:opacity-75"
                style={[styles.refreshBtn, { borderColor: c.border }]}
              >
                {actions.locating ? <ActivityIndicator size="small" color={c.title} /> : <PhIcon name="refresh" size={17} color={c.title} />}
              </Pressable>
            ) : null}
          </View>
          {site && place ? (
            <Txt variant="caption" style={{ color: c.text, lineHeight: 19 }} numberOfLines={2}>
              {place}
            </Txt>
          ) : null}
          {actions.message ? (
            <Txt variant="caption" muted accessibilityLiveRegion="polite">{actions.message}</Txt>
          ) : null}
          {footerMetaLine ? (
            <Txt variant="caption" muted style={[styles.numerals, { fontSize: 12.5 }]}>
              {footerMetaLine}
            </Txt>
          ) : null}
        </View>
      </SafetyCard>

      {/* 4. Featured Device Settings + 2x2 Operational Tool Grid */}
      <View style={styles.toolsSection}>
        <SafetySectionLabel label={t('worker_section_device_records')} />
        {canConfigure ? (
          <SafetyCard style={{ borderColor: c.accent }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={[t('home_device_settings'), deviceSubtitle].filter(Boolean).join(', ')}
              onPress={() => openTool(device.id, '/device')}
              className="active:opacity-75"
              style={styles.featuredRow}
            >
              <SafetySymbolBox icon="watch" tone="navy" size={36} />
              <View style={styles.flex}>
                <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 15 }}>
                  {t('home_device_settings')}
                </Txt>
                {deviceSubtitle ? (
                  <Txt variant="caption" muted numberOfLines={1} style={styles.numerals}>
                    {deviceSubtitle}
                  </Txt>
                ) : null}
              </View>
              <PhIcon name="next" size={16} color={c.text2} />
            </Pressable>
          </SafetyCard>
        ) : null}

        <View style={[styles.toolGrid, singleCol && styles.toolGridSingle]}>
          {tools.map(tool => (
            <Pressable
              key={tool.key}
              accessibilityRole="button"
              accessibilityLabel={tool.title}
              onPress={tool.onPress}
              className="active:opacity-75"
              style={[
                styles.toolCard,
                singleCol ? styles.toolCardFull : styles.toolCardHalf,
                { backgroundColor: c.surface, borderColor: c.border },
              ]}
            >
              <View style={styles.toolTop}>
                <PhIcon name={tool.icon} size={20} color={c.title} />
                <PhIcon name="next" size={14} color={c.text2} />
              </View>
              <Txt weight="semibold" numberOfLines={2} style={{ color: c.title, fontSize: 14, lineHeight: 19 }}>
                {tool.title}
              </Txt>
            </Pressable>
          ))}
        </View>
      </View>
    </SafetyScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  numerals: { fontVariant: ['tabular-nums'] },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  editChip: {
    borderWidth: 1,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },

  heroSection: { gap: 12, paddingTop: 2, paddingBottom: 2 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroMeta: { flex: 1, minWidth: 0, gap: 3 },
  workerName: { fontSize: 23, lineHeight: 28 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statusPill: {
    minHeight: 32,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pillText: { fontSize: 12.5, lineHeight: 17 },

  incidentCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 14,
    gap: 10,
  },
  incidentHead: { gap: 6 },
  incidentTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  btnRow: { flexDirection: 'row', gap: 10 },
  btnCol: { flexDirection: 'column' },

  mapFrame: { height: 152, position: 'relative' },
  mapAgeBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    maxWidth: '72%',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderCurve: 'continuous',
  },
  mapAgeText: { fontSize: 12, lineHeight: 16 },
  mapRefreshBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 44,
    height: 44,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  posBody: { padding: 14, gap: 4 },
  posHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  posTitle: { fontSize: 15.5, lineHeight: 21 },
  refreshBtn: {
    width: 44,
    height: 44,
    borderRadius: 11,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },

  toolsSection: { gap: 10 },
  featuredRow: {
    minHeight: 60,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  toolGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  toolGridSingle: { flexDirection: 'column' },
  toolCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 13,
    minHeight: 82,
    justifyContent: 'space-between',
    gap: 10,
  },
  toolCardHalf: { flexGrow: 1, flexBasis: '47%', minWidth: 148 },
  toolCardFull: { width: '100%', minHeight: 56 },
  toolTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
