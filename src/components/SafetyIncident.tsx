// Navi Safety Emergency Response Console (Command Precision):
// Shared case workspace synced with the server. Crimson takeover while unowned;
// clinical white console once accepted, with connected 3-stage stepper,
// unified Map + Telemetry card, and connected vertical event spine timeline.
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, Pressable, RefreshControl, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { IncidentDetail, IncidentEvent } from '@/api/schemas';
import type { IncidentOutcome } from '@/api/client';
import { AnimatedSheetModal } from '@/components/AnimatedSheet';
import { SampleDataPill } from '@/components/DemoBanner';
import { HoldToConfirm } from '@/components/HoldToConfirm';
import { Avatar } from '@/components/parts';
import { QueryRecovery } from '@/components/QueryRecovery';
import { PhIcon } from '@/components/safety/PhIcon';
import { SafetyCard, SafetySymbolBox } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { batteryIconOf, callIncidentWorker, clockTime, incidentLocationLine, resolveIncidentSite, signalReadout, siteCirclesForMap } from '@/components/safety/incidentDisplay';
import { Button, Field, Txt } from '@/components/ui';
import { WatchMap } from '@/components/WatchMap';
import { classifyIncidentError, incidentErrorMessage } from '@/hooks/incidentRetry';
import { useKeepAwakeWhile } from '@/hooks/useKeepAwakeWhile';
import { useDevice, usePlaceName, usePositionAround, useZones } from '@/hooks/queries';
import { useWaitingText } from '@/hooks/useWaitingText';
import { useIncidentActions, useIncidentDetail } from '@/hooks/useIncidentWorkflow';
import { useWearer } from '@/hooks/useWearer';
import { useWearerRing } from '@/hooks/useWearerRing';
import { kindText, kindType, splitKinds } from '@/lib/alarms';
import { ago, formatTime } from '@/lib/format';
import { eventLabel, incidentRecord } from '@/lib/incidentReport';
import { incidentTier } from '@/lib/safetyPriority';
import { directionsUrl } from '@/platform/system';
import { useAccount, useApi } from '@/session/session';
import { selectWatch } from '@/state/selection';
import { floating, TOUCH, useTheme } from '@/theme';
import { layoutSpring, useReducedMotion, useUrgentPulse } from '@/theme/motion';
import type { PhName } from '@/theme/phosphor';
import { openUrl } from '@/platform/openUrl';

const WHITE = '#FFFFFF';
// The four a person may choose. Older records may carry handed_over or duplicate: they are shown, not offered.
const OUTCOMES: IncidentOutcome[] = ['no_help_needed', 'false_alarm', 'assisted', 'other'];
const CONTACT = ['attempted', 'no_answer', 'connected', 'verified'] as const;
const QUICK_CALL_OUTCOMES = ['connected', 'no_answer', 'verified'] as const;
export type Sheet = 'contact' | 'note' | 'transfer' | 'dispatch' | 'resolve' | null;

function tunableSettingKey(kind: string): 'fall' | 'no_motion' | 'tilt' | null {
  const kinds = splitKinds(kind);
  if (kinds.some(k => kindType(k) === 'fall')) return 'fall';
  if (kinds.includes('NO_MOTION')) return 'no_motion';
  if (kinds.includes('TILT')) return 'tilt';
  return null;
}

function alarmIconOf(kind: string): PhName {
  const k = kind.toLowerCase();
  if (k.includes('fall')) return 'fall';
  if (k.includes('motion') || k.includes('tilt')) return 'walk';
  if (k.includes('sos')) return 'siren';
  return 'warning';
}

export function SafetyIncident() {
  const { t } = useTranslation();
  const { c, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { id, device } = useLocalSearchParams<{ id?: string; device?: string }>();
  const detail = useIncidentDetail(id);
  const data = detail.data;
  const deviceId = data?.device ?? device;
  const d = useDevice(deviceId).data;
  const errorKind = detail.isError ? classifyIncidentError(detail.error) : null;
  const zonesQuery = useZones();
  const zones = useMemo(() => zonesQuery.data ?? [], [zonesQuery.data]);
  const wearer = useWearer(d ?? (deviceId ? { id: deviceId, name: data?.name ?? null } : null));
  const ring = useWearerRing(d);
  const actions = useIncidentActions(id);
  const { account, canWrite, canConfigure } = useAccount();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [mapFailed, setMapFailed] = useState(false);
  const [callPromptId, setCallPromptId] = useState<string | null>(null);
  const [falseKindState, setFalseKindState] = useState<{ id?: string; kind: 'fall' | 'no_motion' | 'tilt' | null }>({ kind: null });
  const dialedRef = useRef(false);
  const pendingCall = !!id && callPromptId === id;
  const resolvedFalseKind = falseKindState.id === id ? falseKindState.kind : null;

  useEffect(() => {
    dialedRef.current = false;
  }, [id]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', next => {
      if (next === 'active' && dialedRef.current && id) {
        dialedRef.current = false;
        setCallPromptId(id);
      }
    });
    return () => sub.remove();
  }, [id]);

  const fresh = data?.lifecycle === 'new';
  // Red is for an emergency nobody has accepted; a waiting warning looks neutral but offers the same actions.
  const urgent = fresh && incidentTier(data?.severity, data?.kind ?? '') === 1;
  const waiting = useWaitingText(fresh ? data?.ts : null);
  const working = data?.lifecycle === 'acknowledged' || data?.lifecycle === 'responding';
  // The server allows only the person in charge or an administrator to hand an incident over.
  const mayHandOver = !!data && ((data.owner ?? data.ack_by) === account?.user || account?.role === 'admin');
  // The screen stays on while the incident is open (not yet closed); a closed one is a record and may sleep.
  useKeepAwakeWhile(!!data && data.lifecycle !== 'resolved');
  const fg = urgent ? WHITE : c.title;
  const mutedFg = urgent ? 'rgba(255,255,255,0.95)' : c.text2;
  const bg = urgent ? c.sosFill : c.bg;

  // The alarm's own fix first, then the newest known position. A closed incident is a record: where the worker is NOW
  // says nothing about what happened, so it only ever uses the alarm's own fix and shows no live telemetry.
  const resolved = data?.lifecycle === 'resolved';
  const own = data?.lat !== null && data?.lat !== undefined && data?.lon !== null && data?.lon !== undefined;
  // No fix on the alarm itself: for a closed one, the recorded position nearest in time is the best answer there is.
  const near = usePositionAround(deviceId, data?.ts, !!data && resolved && !own).data ?? null;
  const lat = own ? data!.lat : resolved ? near?.lat ?? null : data?.position?.lat ?? d?.position?.lat ?? null;
  const lon = own ? data!.lon : resolved ? near?.lon ?? null : data?.position?.lon ?? d?.position?.lon ?? null;
  const place = usePlaceName(lat !== null && lon !== null ? { lat, lon, address: null } : null);
  // A closed record never borrows the worker's current assigned site; only a zone that actually contains the position counts.
  const site = resolveIncidentSite(lat, lon, zones, resolved ? null : d?.site ?? null);
  const circles = useMemo(() => siteCirclesForMap(zones), [zones]);
  const signal = signalReadout(t, d);
  const battery = data?.battery ?? d?.battery ?? null;
  const fixAt = data?.position?.ts ?? d?.position?.ts ?? null;
  const alarmKinds = data ? splitKinds(data.kind) : [];
  const what = alarmKinds.map(k => kindText(t, k)).join(', ');
  const primaryWhat = alarmKinds.length > 1 ? kindText(t, alarmKinds[0]!) : what;
  const extraAlarmCount = Math.max(0, alarmKinds.length - 1);
  const phone = wearer.phone || data?.phone;
  const roleTeam = [d?.role, d?.team].filter(Boolean).join(', ');
  const showDock = !!data && data.lifecycle !== 'resolved' && (canWrite || urgent || data.lifecycle === 'acknowledged' || data.lifecycle === 'responding');

  const callWorker = () => {
    if (phone && canWrite && data && data.lifecycle !== 'resolved') {
      dialedRef.current = true;
    }
    callIncidentWorker(phone, deviceId, wearer.name);
  };
  const openWorkerProfile = () => {
    if (!deviceId) return;
    selectWatch(deviceId);
    router.push({ pathname: '/worker', params: { id: deviceId } });
  };
  const openDirections = () => {
    if (lat !== null && lon !== null) openUrl(directionsUrl(lat, lon));
  };

  const threeButtonNav = Platform.OS === 'android' && insets.bottom >= 36;

  return (
    <View style={[styles.screen, { backgroundColor: bg }]}>
      <StatusBar style={urgent || isDark ? 'light' : 'dark'} />

      <View style={[styles.bar, { paddingTop: insets.top + 6, backgroundColor: bg }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          accessibilityRole="button"
          accessibilityLabel={t('back')}
          hitSlop={6}
          style={[
            styles.barBackBtn,
            urgent
              ? { backgroundColor: 'rgba(0,0,0,0.22)', borderColor: 'rgba(255,255,255,0.25)' }
              : { backgroundColor: c.surface, borderColor: c.border },
          ]}
          className="active:opacity-70"
        >
          <PhIcon name="back" color={fg} size={18} />
        </Pressable>
        <Txt weight="bold" numberOfLines={1} style={[styles.title, { color: fg }]} accessibilityRole="header">
          {t('sos_title')}
        </Txt>
        <View style={styles.barRight}>
          <SampleDataPill />
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: showDock ? 20 : insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={detail.isRefetching}
            colors={[c.accent]}
            tintColor={fg}
            onRefresh={() => void detail.refetch()}
          />
        }
      >
        {detail.isError && !data && errorKind === 'auth' ? (
          <Txt style={{ color: fg }} accessibilityLiveRegion="polite">{t('inc_err_auth')}</Txt>
        ) : null}
        {detail.isError && !data && errorKind !== 'auth' ? (
          <SafetyCard padding={16} style={styles.errCard}>
            <Txt weight="bold" style={{ color: c.title }}>{incidentErrorMessage(t, detail.error)}</Txt>
            <SafetyActionBtn variant="primary" label={t('retry')} busy={detail.isFetching} onPress={() => void detail.refetch()} />
            {deviceId ? (
              <SafetyActionBtn variant="outline" icon="phoneCall" label={t('call_name', { name: wearer.name })} onPress={callWorker} />
            ) : null}
            <SafetyActionBtn variant="dangerSoft" icon="phoneCall" label={t('call_115')} onPress={() => openUrl('tel:115')} />
          </SafetyCard>
        ) : null}
        {!data && !detail.isError ? <Txt style={{ color: fg }}>{t('loading')}</Txt> : null}

        {data ? (
          <Animated.View layout={reduced ? undefined : layoutSpring} style={styles.body}>
            {detail.isError && errorKind !== 'auth' ? <Txt variant="caption" style={{ color: fg }}>{t('inc_stale')}</Txt> : null}

            {/* 1. Worker Identity & Live Alarm Stage */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${wearer.name}. ${t('inc_worker_profile')}`}
              onPress={openWorkerProfile}
              style={[
                styles.heroCard,
                urgent
                  ? styles.heroUrgent
                  : { backgroundColor: c.surface, },
              ]}
              className="active:opacity-85"
            >
              <Avatar
                uri={wearer.photo}
                name={wearer.name}
                color={wearer.color}
                ring={data.lifecycle === 'resolved' ? ring : urgent ? WHITE : c.title}
                size={56}
              />
              <View style={styles.flex}>
                <View style={styles.nameRow}>
                  <Txt variant="h2" numberOfLines={2} style={[styles.heroName, { color: fg }]} accessibilityRole="header">
                    {wearer.name}
                  </Txt>
                  <PhIcon name="next" size={16} color={mutedFg} />
                </View>
                <IncidentKindLine
                  icon={alarmIconOf(data.kind)}
                  what={primaryWhat}
                  extraCount={extraAlarmCount}
                  urgent={urgent}
                  fg={urgent ? WHITE : c.title}
                />
                <View style={styles.metaRow}>
                  <Txt variant="caption" style={[styles.numerals, { color: mutedFg, fontSize: 12.5 }]}>
                    {waiting ?? ago(t, data.ts)}{clockTime(data.ts) ? ` (${clockTime(data.ts)})` : ''}
                  </Txt>
                  {roleTeam ? (
                    <View style={styles.metaItem}>
                      <PhIcon name="users" size={13} color={mutedFg} />
                      <Txt variant="caption" numberOfLines={1} style={{ color: mutedFg, fontSize: 12.5, flexShrink: 1 }}>
                        {roleTeam}
                      </Txt>
                    </View>
                  ) : null}
                </View>
              </View>
            </Pressable>

            {/* 2. Connected 3-Stage Response Stepper */}
            <StateStepperCard data={data} urgent={urgent} wearerName={wearer.name} />

            {pendingCall && canWrite && !resolved ? (
              <SafetyCard padding={12} style={styles.quickCard}>
                <View style={styles.quickHead}>
                  <PhIcon name="phoneCall" size={16} color={c.title} />
                  <Txt variant="caption" weight="semibold" style={[styles.flex, { color: c.title }]}>
                    {t('inc_after_call_title', { name: wearer.name })}
                  </Txt>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('cancel')}
                    hitSlop={6}
                    onPress={() => setCallPromptId(null)}
                    className="active:opacity-70"
                    style={styles.quickClose}
                  >
                    <PhIcon name="close" size={15} color={c.text2} />
                  </Pressable>
                </View>
                <View style={styles.quickChips}>
                  {QUICK_CALL_OUTCOMES.map(o => (
                    <Pressable
                      key={o}
                      accessibilityRole="button"
                      disabled={actions.busy}
                      onPress={() => {
                        void actions.event({ type: 'contact', outcome: o, who: wearer.name }).then(ok => {
                          if (ok) setCallPromptId(null);
                        });
                      }}
                      className="active:opacity-75"
                      style={[styles.quickChip, { backgroundColor: c.surface2, borderColor: c.borderStrong }]}
                    >
                      <Txt variant="caption" weight="semibold" style={{ color: c.title, fontSize: 12.5 }}>
                        {t(`inc_contact_${o}` as 'inc_contact_connected')}
                      </Txt>
                    </Pressable>
                  ))}
                </View>
              </SafetyCard>
            ) : null}

            {resolved && resolvedFalseKind && canConfigure && deviceId ? (
              <SafetyCard padding={14} style={styles.quickCard}>
                <View style={styles.quickHead}>
                  <SafetySymbolBox icon="sliders" tone="warn" size={32} />
                  <View style={styles.flex}>
                    <Txt weight="semibold" style={{ color: c.title, fontSize: 14 }}>
                      {t('inc_false_tune_title', { name: wearer.name })}
                    </Txt>
                    <Txt variant="caption" muted>
                      {t('inc_false_tune_body')}
                    </Txt>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('cancel')}
                    hitSlop={6}
                    onPress={() => setFalseKindState({ kind: null })}
                    className="active:opacity-70"
                    style={styles.quickClose}
                  >
                    <PhIcon name="close" size={15} color={c.text2} />
                  </Pressable>
                </View>
                <SafetyActionBtn
                  variant="outline"
                  icon="sliders"
                  label={t('inc_false_tune_btn')}
                  onPress={() => {
                    selectWatch(deviceId);
                    router.push(`/device-setting?key=${resolvedFalseKind}` as Href);
                  }}
                />
              </SafetyCard>
            ) : null}

            {data.cancelled && data.lifecycle !== 'resolved' ? (
              <View style={[styles.callout, { backgroundColor: urgent ? 'rgba(0,0,0,0.22)' : c.warmWeak, borderColor: urgent ? 'rgba(255,255,255,0.25)' : c.warm }]}>
                <PhIcon name="info" size={17} color={urgent ? WHITE : c.warn} />
                <Txt variant="caption" weight="medium" style={[styles.flex, { color: urgent ? WHITE : c.warn }]}>
                  {t('inc_device_ended')}
                </Txt>
              </View>
            ) : null}

            {/* 3. Unified Map + Location + Device Telemetry Card */}
            {resolved && !own && !near ? null : (
            <SafetyCard style={urgent ? styles.mapCardUrgent : undefined}>
              {lat !== null && lon !== null ? (
                <Pressable accessibilityRole="button" accessibilityLabel={t('directions')} onPress={openDirections} style={styles.mapFrame}>
                  {mapFailed ? (
                    <View style={[styles.mapFallback, { backgroundColor: c.surface2 }]}>
                      <Txt variant="caption" style={{ color: c.text2, textAlign: 'center' }}>{t('location_map_failed')}</Txt>
                    </View>
                  ) : (
                  <WatchMap
                    className="absolute inset-0"
                    accessibilityLabel={t('map_label', { name: wearer.name })}
                    camera={{ center: [lon, lat], zoom: 16 }}
                    dot={[lon, lat]}
                    circles={circles}
                    photo={wearer.photo}
                    name={wearer.name}
                    pinColor={ring}
                    identityColor={wearer.color}
                    pulsing={urgent}
                    interactive={false}
                    onMapFailure={() => setMapFailed(true)}
                  />
                  )}
                  <View style={[styles.mapDirBadge, floating, { backgroundColor: c.surface }]}>
                    <PhIcon name="navigate" size={13} color={c.title} />
                    <Txt variant="caption" weight="semibold" style={{ color: c.title, fontSize: 12 }}>
                      {t('directions')}
                    </Txt>
                  </View>
                </Pressable>
              ) : null}

              <View style={styles.factRow}>
                <SafetySymbolBox icon={site ? 'building' : 'pin'} tone={urgent ? 'danger' : 'navy'} size={34} />
                <View style={styles.flex}>
                  <Txt weight="semibold" selectable style={{ color: c.title }}>
                    {incidentLocationLine(site, place, lat, lon, t('no_pos_err'))}
                  </Txt>
                  {lat !== null && lon !== null && (own || near || fixAt) ? (
                    <Txt variant="caption" muted style={styles.numerals}>
                      {own ? t('inc_pos_alarm') : near ? (near.offsetMin === 0 ? t('inc_pos_alarm') : t('inc_pos_nearest', { m: Math.abs(near.offsetMin) })) : t('inc_pos_known', { ago: ago(t, fixAt) })}
                    </Txt>
                  ) : null}
                </View>
              </View>

              {resolved ? null : (
              <View style={[styles.telRow, { borderTopColor: c.surface2 }]}>
                <Txt variant="caption" weight="medium" numberOfLines={1} style={[styles.numerals, { color: c.text2 }]}>
                  {t('inc_last_contact', { ago: ago(t, data.last_seen) })}
                </Txt>
                <View style={styles.telemetryChips}>
                  {battery !== null ? (
                    <View style={[styles.telemetryChip, { backgroundColor: battery < 20 ? c.warmWeak : c.surface2 }]}>
                      <PhIcon name={batteryIconOf(battery)} size={14} color={battery < 20 ? c.warn : c.title} />
                      <Txt variant="caption" weight="semibold" style={[styles.numerals, { color: battery < 20 ? c.warn : c.title, fontSize: 12 }]}>
                        {`${t('battery')} ${battery}%`}
                      </Txt>
                    </View>
                  ) : null}
                  {signal ? (
                    <View style={[styles.telemetryChip, { backgroundColor: c.surface2 }]}>
                      <PhIcon name={signal.icon} size={14} color={signal.online ? c.ok : c.text2} />
                      <Txt variant="caption" weight="semibold" style={{ color: signal.online ? c.title : c.text2, fontSize: 12 }}>
                        {signal.label}
                      </Txt>
                    </View>
                  ) : null}
                </View>
              </View>
              )}
            </SafetyCard>
            )}

            {/* 4. Secondary Action Toolbar (single compact strip; Directions already sits on the map card above) */}
            <View style={styles.actions}>
              {!canWrite && data.lifecycle !== 'resolved' ? (
                <Txt variant="caption" style={{ color: fg }} accessibilityLiveRegion="polite">{t('account_read_only')}</Txt>
              ) : null}
              {fresh && urgent ? (
                <View style={styles.row}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => openUrl('tel:115')}
                    className="active:opacity-80"
                    style={styles.urgentToolbarBtn}
                  >
                    <PhIcon name="phoneCall" color={WHITE} size={16} />
                    <Txt weight="semibold" style={{ color: WHITE, fontSize: 13.5 }}>{t('call_115')}</Txt>
                  </Pressable>
                </View>
              ) : fresh ? (
                <View style={styles.compactActionsRow}>
                  <SafetyActionBtn
                    variant="dangerSoft"
                    icon="phoneCall"
                    label={t('call_115')}
                    onPress={() => openUrl('tel:115')}
                    style={[styles.compactActionBtn, styles.fullRowBtn]}
                  />
                </View>
              ) : (
                <View style={styles.compactActionsRow}>
                  {canWrite ? (
                    <SafetyActionBtn
                      variant="outline"
                      icon="chat"
                      label={t('inc_add_note')}
                      onPress={() => setSheet('note')}
                      style={styles.compactActionBtn}
                    />
                  ) : null}
                  {canWrite && working && mayHandOver ? (
                    <SafetyActionBtn
                      variant="outline"
                      icon="users"
                      label={t('inc_transfer')}
                      onPress={() => setSheet('transfer')}
                      style={styles.compactActionBtn}
                    />
                  ) : null}
                  {canWrite && working ? (
                    <SafetyActionBtn
                      variant="outline"
                      icon="walk"
                      label={t('inc_dispatch')}
                      onPress={() => setSheet('dispatch')}
                      style={[styles.compactActionBtn, styles.fullRowBtn]}
                    />
                  ) : null}
                  {working ? (
                    <SafetyActionBtn
                      variant="dangerSoft"
                      icon="phoneCall"
                      label={t('call_115')}
                      onPress={() => openUrl('tel:115')}
                      style={[styles.compactActionBtn, styles.fullRowBtn]}
                    />
                  ) : null}
                </View>
              )}
              {actions.failed ? (
                <Txt variant="caption" style={{ color: urgent ? WHITE : c.sosText }} accessibilityLiveRegion="polite">{t('inc_failed')}</Txt>
              ) : null}
            </View>

            {/* 5. Connected Vertical Event Spine Timeline */}
            <Timeline
              events={data.events}
              fg={urgent ? WHITE : c.title}
              urgent={urgent}
              onShare={() => void Share.share({ message: incidentRecord(t as never, data, { name: wearer.name, place, team: d?.team ?? null }) })}
            />

            {/* 6. Safe Hold-to-Resolve below Timeline */}
            {canWrite && working ? (
              <SafetyActionBtn variant="outline" icon="check" label={t('inc_resolve')} onPress={() => setSheet('resolve')} />
            ) : null}
          </Animated.View>
        ) : null}
      </ScrollView>

      {showDock && data ? (
        <View>
          <View
            style={[
              styles.dock,
              {
                paddingBottom: threeButtonNav ? 12 : insets.bottom + 12,
                backgroundColor: urgent ? 'rgba(0,0,0,0.2)' : c.surface,
                borderTopColor: urgent ? 'rgba(255,255,255,0.2)' : c.border,
              },
            ]}
          >
            {fresh ? (
              <View style={styles.dockRow}>
                {canWrite ? (
                  <SafetyActionBtn
                    variant={urgent ? 'white' : 'primary'}
                    icon="hand"
                    label={t('inc_accept')}
                    busy={actions.busy}
                    onPress={() => void actions.accept()}
                    style={{ flex: 1.5 }}
                  />
                ) : null}
                <SafetyActionBtn
                  variant={urgent ? (canWrite ? 'whiteOutline' : 'white') : canWrite ? 'outline' : 'primary'}
                  icon="phoneCall"
                  label={t('safety_call_short')}
                  onPress={callWorker}
                  style={{ flex: 1 }}
                />
              </View>
            ) : (
              <View style={styles.dockRow}>
                <SafetyActionBtn
                  variant="primary"
                  icon="phoneCall"
                  label={t('safety_call_short')}
                  onPress={callWorker}
                  style={{ flex: 1 }}
                />
                {canWrite ? (
                  <SafetyActionBtn
                    variant="outline"
                    icon="chat"
                    label={t('inc_log_contact')}
                    onPress={() => setSheet('contact')}
                    style={{ flex: 1.6 }}
                  />
                ) : null}
              </View>
            )}
          </View>
          {threeButtonNav ? (
            <View
              style={{
                height: insets.bottom,
                backgroundColor: urgent ? c.sosFill : c.bg,
              }}
            />
          ) : null}
        </View>
      ) : null}

      <Sheets
        sheet={sheet}
        close={() => setSheet(null)}
        actions={actions}
        name={wearer.name}
        onResolvedFalseAlarm={() => {
          if (data && id) setFalseKindState({ id, kind: tunableSettingKey(data.kind) });
        }}
      />
    </View>
  );
}

function IncidentKindLine({ icon, what, extraCount = 0, urgent, fg }: { icon: PhName; what: string; extraCount?: number; urgent: boolean; fg: string }) {
  const pulseStyle = useUrgentPulse(urgent);
  return (
    <View style={styles.kindLine}>
      <Animated.View style={urgent ? pulseStyle : undefined}>
        <PhIcon name={icon} fill={urgent && icon === 'siren'} size={16} color={fg} />
      </Animated.View>
      <Txt weight="semibold" style={{ color: fg, flexShrink: 1 }}>{what}</Txt>
      {extraCount > 0 ? (
        <View
          style={[
            styles.extraAlarmChip,
            { backgroundColor: urgent ? 'rgba(255,255,255,0.22)' : 'rgba(16,40,76,0.08)' },
          ]}
        >
          <Txt variant="caption" weight="bold" style={[styles.numerals, { color: fg, fontSize: 11 }]}>
            {`+${extraCount}`}
          </Txt>
        </View>
      ) : null}
    </View>
  );
}

function nextStep(t: ReturnType<typeof useTranslation>['t'], d: IncidentDetail, name: string) {
  return d.lifecycle === 'new' ? t('inc_next_new') : d.lifecycle === 'resolved' ? t('inc_next_resolved') : t('inc_next_ack', { name });
}

function StateStepperCard({ data, urgent, wearerName }: { data: IncidentDetail; urgent: boolean; wearerName: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const who = data.owner ?? data.ack_by ?? '-';
  const text = data.lifecycle === 'new' ? t('inc_state_new')
    : data.lifecycle === 'resolved' ? t('inc_state_resolved', { outcome: data.outcome ? t(`inc_out_${data.outcome}` as 'inc_out_other') : '-' })
      : t('inc_state_ack', { who, ago: ago(t, data.ack_at) });
  const icon: PhName = data.lifecycle === 'new' ? 'siren' : data.lifecycle === 'resolved' ? 'check' : 'users';
  const fg = urgent ? WHITE : data.lifecycle === 'resolved' ? c.ok : c.title;
  const active = data.lifecycle === 'new' ? 0 : data.lifecycle === 'resolved' ? 3 : 1;
  const steps = [t('safety_accept_short'), t('safety_call_short'), t('inc_close')];

  return (
    <View
      accessible
      accessibilityLabel={`${text}. ${nextStep(t, data, wearerName)}`}
      style={[
        styles.stateCard,
        {
          backgroundColor: urgent ? 'rgba(0,0,0,0.2)' : c.surface,
          borderColor: urgent ? 'rgba(255,255,255,0.24)' : c.border,
        },
      ]}
    >
      <View style={styles.stateHead}>
        <PhIcon name={icon} fill={data.lifecycle === 'new'} color={fg} size={18} />
        <Txt weight="semibold" style={{ color: fg, flex: 1, fontSize: 13.5, lineHeight: 19 }}>{text}</Txt>
      </View>
      <View style={[styles.stepperRow, { borderTopColor: urgent ? 'rgba(255,255,255,0.2)' : c.surface2 }]}>
        {steps.map((label, i) => {
          const done = i < active;
          const current = i === active;
          const color = urgent ? WHITE : done ? c.ok : current ? c.title : c.text2;
          return (
            <View key={label} style={i === 0 ? styles.stepSegmentFirst : styles.stepSegment}>
              {i > 0 ? (
                <View
                  style={[
                    styles.stepConnector,
                    { backgroundColor: urgent ? 'rgba(255,255,255,0.35)' : i <= active ? c.ok : c.border },
                  ]}
                />
              ) : null}
              <View style={styles.stepItem}>
                <View
                  style={[
                    styles.stepBadge,
                    {
                      backgroundColor: urgent
                        ? current
                          ? WHITE
                          : 'rgba(255,255,255,0.2)'
                        : done
                          ? c.ok
                          : current
                            ? c.accent
                            : c.surface2,
                    },
                  ]}
                >
                  {done ? (
                    <PhIcon name="check" size={12} color={WHITE} />
                  ) : (
                    <Txt variant="caption" weight="bold" style={{ fontSize: 11, color: urgent ? (current ? c.sosFill : WHITE) : current ? c.onAccent : c.text2 }}>
                      {i + 1}
                    </Txt>
                  )}
                </View>
                <Txt variant="caption" weight={current ? 'bold' : 'medium'} numberOfLines={1} style={{ color, fontSize: 12 }}>
                  {label}
                </Txt>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function eventNodeMeta(type: string, c: ReturnType<typeof useTheme>['c']): { icon: PhName; bg: string; fg: string; fill?: boolean } {
  if (type === 'created') return { icon: 'siren', bg: c.sosWeak, fg: c.sosText, fill: true };
  if (type === 'ack') return { icon: 'hand', bg: c.accentWeak, fg: c.title };
  if (type === 'contact') return { icon: 'phoneCall', bg: c.accentWeak, fg: c.title };
  if (type === 'note') return { icon: 'chat', bg: c.surface2, fg: c.text };
  if (type === 'transfer') return { icon: 'users', bg: c.warmWeak, fg: c.warn };
  if (type === 'resolve') return { icon: 'check', bg: c.safeWeak, fg: c.ok };
  return { icon: 'info', bg: c.surface2, fg: c.text2 };
}

export function Timeline({ events, fg, urgent, onShare }: { events: IncidentEvent[]; fg: string; urgent?: boolean; onShare: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const list = [...events].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts) || Number(b.id) - Number(a.id));
  return (
    <View style={styles.timeline}>
      <View style={styles.timelineHead}>
        <Txt variant="caption" weight="semibold" accessibilityRole="header" style={[styles.flex, { color: urgent ? 'rgba(255,255,255,0.92)' : c.text2, fontSize: 12.5 }]}>
          {t('inc_timeline')}
        </Txt>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('incident_share')}
          hitSlop={8}
          onPress={onShare}
          className="active:opacity-70"
          style={[
            styles.shareChip,
            urgent
              ? { backgroundColor: 'rgba(0,0,0,0.2)', borderColor: 'rgba(255,255,255,0.55)' }
              : { backgroundColor: c.surface, borderColor: c.borderStrong },
          ]}
        >
          <Txt variant="caption" weight="semibold" style={{ color: fg, fontSize: 12 }}>
            {t('incident_share')}
          </Txt>
        </Pressable>
      </View>
      <SafetyCard>
        {list.map((e, i) => {
          const note = e.data && typeof e.data.note === 'string' ? e.data.note : null;
          const meta = eventNodeMeta(e.type, c);
          const first = i === 0;
          const last = i === list.length - 1;
          return (
            <View key={`${e.id}:${i}`} style={[styles.eventRow]}>
              <View style={styles.spineWrap} accessible={false}>
                {!first ? <View style={[styles.spineUp, { backgroundColor: c.border }]} /> : null}
                <View style={[styles.spineNode, { backgroundColor: meta.bg }]}>
                  <PhIcon name={meta.icon} size={13} color={meta.fg} fill={meta.fill} />
                </View>
                {!last ? <View style={[styles.spineDown, { backgroundColor: c.border }]} /> : null}
              </View>
              <View style={styles.eventContent}>
                <Txt weight="semibold" style={{ color: c.title, fontSize: 14, lineHeight: 19 }}>{eventLabel(t, e)}</Txt>
                {note ? (
                  <Txt variant="caption" style={[styles.noteText, { color: c.text }]}>{note}</Txt>
                ) : null}
                <Txt variant="caption" muted style={[styles.numerals, { fontSize: 12 }]}>
                  {e.actor && e.actor !== 'system' ? `${e.actor}, ` : ''}{formatTime(e.ts)}
                </Txt>
              </View>
            </View>
          );
        })}
      </SafetyCard>
    </View>
  );
}

export function Sheets({
  sheet,
  close,
  actions,
  name,
  onResolvedFalseAlarm,
}: {
  sheet: Sheet;
  close: () => void;
  actions: ReturnType<typeof useIncidentActions>;
  name: string;
  onResolvedFalseAlarm?: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [note, setNote] = useState('');
  const [outcome, setOutcome] = useState<IncidentOutcome | null>(null);
  const [to, setTo] = useState('');
  const api = useApi();
  const assignees = useQuery({ queryKey: ['assignees'], queryFn: () => api.assignees(), enabled: sheet === 'transfer' });
  // "Other" says nothing by itself.
  const noteMissing = outcome === 'other' && !note.trim();
  const done = () => { setNote(''); setOutcome(null); setTo(''); close(); };
  const finish = async (ok: Promise<boolean>) => { if (await ok) done(); };

  const sheetTitle =
    sheet === 'contact' ? t('inc_log_contact')
    : sheet === 'note' ? t('inc_add_note')
    : sheet === 'transfer' ? t('inc_transfer')
    : sheet === 'dispatch' ? t('inc_dispatch')
    : sheet === 'resolve' ? t('inc_resolve')
    : '';

  return (
    <AnimatedSheetModal
      visible={sheet !== null}
      onClose={done}
      dismissLabel={t('cancel')}
      sheetStyle={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + 16 }]}
    >
      {sheet ? (
        <View style={styles.sheetHeader}>
          <View style={styles.flex}>
            <Txt variant="h3" style={{ color: c.title }} accessibilityRole="header">{sheetTitle}</Txt>
            {sheet === 'contact' || sheet === 'transfer' ? (
              <Txt variant="caption" style={{ color: c.text2 }}>{name}</Txt>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('cancel')}
            hitSlop={6}
            onPress={done}
            className="active:opacity-70"
            style={[styles.sheetCloseBtn, { backgroundColor: c.surface2 }]}
          >
            <PhIcon name="close" size={16} color={c.text2} />
          </Pressable>
        </View>
      ) : null}
      {sheet === 'contact' ? (
        <View style={styles.sheetGroup}>
          {CONTACT.map(o => (
            <Button
              key={o}
              variant="secondary"
              label={t(`inc_contact_${o}` as 'inc_contact_attempted')}
              busy={actions.busy}
              onPress={() => void finish(actions.event({ type: 'contact', outcome: o, who: name }))}
            />
          ))}
        </View>
      ) : null}
      {sheet === 'note' ? (
        <>
          <Field label={t('inc_note_label')} value={note} onChangeText={setNote} multiline maxLength={500} style={styles.noteField} />
          <Txt variant="caption" style={{ color: c.text2 }}>{t('inc_note_hint')}</Txt>
          <Button label={t('inc_save')} disabled={!note.trim()} busy={actions.busy} onPress={() => void finish(actions.event({ type: 'note', note: note.trim() }))} />
        </>
      ) : null}
      {sheet === 'dispatch' ? (
        <>
          <Field label={t('inc_note_label')} value={note} onChangeText={setNote} multiline maxLength={500} style={styles.noteField} />
          <Txt variant="caption" muted>{t('inc_dispatch_hint')}</Txt>
          <Button
            label={t('inc_save')}
            disabled={!note.trim()}
            busy={actions.busy}
            onPress={() => void finish(actions.event({ type: 'response_start', category: 'dispatch', note: note.trim() }))}
          />
        </>
      ) : null}
      {sheet === 'transfer' ? (
        <>
          <View style={styles.colleagueWrap}>
            <Txt variant="caption" weight="semibold" style={{ color: c.text2 }}>{t('inc_transfer_to')}</Txt>
            {assignees.isError ? <QueryRecovery error={assignees.error} retry={() => void assignees.refetch()} busy={assignees.isFetching} /> : null}
            {assignees.isLoading ? <Txt variant="caption" muted>{t('loading')}</Txt> : null}
            {assignees.data && !assignees.data.length ? <Txt variant="caption" muted>{t('inc_assignee_none')}</Txt> : null}
            <View style={styles.quickChips} accessibilityRole="radiogroup">
              {(assignees.data ?? []).map(person => {
                const picked = to === person.username;
                const label = person.name && person.name !== person.username ? `${person.name} (${person.username})` : person.username;
                return (
                  <Pressable
                    key={person.username}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: picked }}
                    accessibilityLabel={label}
                    onPress={() => setTo(person.username)}
                    className="active:opacity-75"
                    style={[styles.quickChip, { backgroundColor: picked ? c.accent : c.surface2, borderColor: picked ? c.accent : c.border }]}
                  >
                    <Txt variant="caption" weight="semibold" style={{ color: picked ? c.onAccent : c.title, fontSize: 12.5 }}>{label}</Txt>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <Field label={t('inc_transfer_reason')} value={note} onChangeText={setNote} multiline maxLength={500} style={styles.noteField} />
          <Txt variant="caption" muted>{t('inc_transfer_hint')}</Txt>
          <Button
            label={t('inc_transfer_send')}
            disabled={!to || !note.trim()}
            busy={actions.busy}
            onPress={() => void finish(actions.event({ type: 'transfer', to, note: note.trim() }))}
          />
        </>
      ) : null}
      {sheet === 'resolve' ? (
        <>
          <View style={styles.resolveSection}>
            <Txt variant="caption" weight="semibold" style={{ color: c.text2 }}>{t('inc_outcome')}</Txt>
            <View style={styles.outcomes} accessibilityRole="radiogroup">
              {OUTCOMES.map(o => {
                const selected = outcome === o;
                return (
                  <Pressable
                    key={o}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => setOutcome(o)}
                    className="active:opacity-80"
                    style={[
                      styles.outcome,
                      {
                        borderColor: selected ? c.accent : c.border,
                        backgroundColor: selected ? c.accentWeak : c.surface,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.outcomeRadio,
                        {
                          borderColor: selected ? c.accent : c.borderStrong,
                          backgroundColor: selected ? c.accent : 'transparent',
                        },
                      ]}
                    >
                      {selected ? <PhIcon name="check" size={11} color={c.onAccent} /> : null}
                    </View>
                    <Txt
                      variant="caption"
                      weight={selected ? 'semibold' : 'medium'}
                      numberOfLines={2}
                      style={[styles.outcomeLabel, { color: selected ? c.title : c.text }]}
                    >
                      {t(`inc_out_${o}` as 'inc_out_other')}
                    </Txt>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={styles.resolveSection}>
            <Txt variant="caption" weight="semibold" style={{ color: c.text2 }}>{t('inc_note_label')}</Txt>
            <TextInput
              value={note}
              onChangeText={setNote}
              multiline
              maxLength={500}
              placeholder={t('inc_note_hint')}
              placeholderTextColor={c.text2}
              accessibilityLabel={t('inc_note_label')}
              textAlignVertical="top"
              style={[
                styles.resolveNoteInput,
                { backgroundColor: c.bg, borderColor: c.border, color: c.title },
              ]}
            />
          </View>
          <Txt variant="caption" style={{ color: noteMissing ? c.sosText : c.text2 }} accessibilityLiveRegion="polite">
            {noteMissing ? t('inc_note_required') : t('inc_close_warning')}
          </Txt>
          <HoldToConfirm
            label={t('inc_resolve')}
            disabled={!outcome || noteMissing || actions.busy}
            onConfirm={() => {
              if (!outcome || noteMissing) return;
              const picked = outcome;
              void finish(
                actions.resolve(picked, note).then(ok => {
                  if (ok && picked === 'false_alarm') onResolvedFalseAlarm?.();
                  return ok;
                }),
              );
            }}
          />
        </>
      ) : null}
      {actions.failed ? <Txt variant="caption" accessibilityLiveRegion="polite" style={{ color: c.sosText }}>{t('inc_failed')}</Txt> : null}
    </AnimatedSheetModal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  numerals: { fontVariant: ['tabular-nums'] },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 6,
    minHeight: 54,
    gap: 12,
    zIndex: 10,
  },
  barBackBtn: {
    width: TOUCH,
    height: TOUCH,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: 17, lineHeight: 22 },
  barRight: { flexShrink: 0, alignItems: 'flex-end' },
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 6 },
  errCard: { gap: 10 },
  body: { gap: 12 },

  heroCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroUrgent: {
    paddingHorizontal: 2,
    paddingVertical: 6,
  },
  heroName: { flex: 1, fontSize: 19, lineHeight: 24 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kindLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  extraAlarmChip: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, borderCurve: 'continuous' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },

  stateCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  stateHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11 },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  stepSegmentFirst: { flexDirection: 'row', alignItems: 'center' },
  stepSegment: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  stepConnector: { height: 2, flex: 1, marginHorizontal: 8, borderRadius: 1 },
  stepItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  stepBadge: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },

  callout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: 1,
  },

  mapCardUrgent: { borderWidth: 0 },
  mapFrame: { height: 172, position: 'relative' },
  mapFallback: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  mapDirBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  telRow: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  telLeft: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  telemetryChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  telemetryChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, borderCurve: 'continuous' },

  actions: { gap: 8 },
  row: { flexDirection: 'row', gap: 10 },
  compactActionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  compactActionBtn: { flex: 1, minWidth: 96 },
  // The emergency call gets its own full-width row, so its label is never shrunk to fit a third of the screen.
  fullRowBtn: { flexBasis: '100%' },
  urgentToolbarBtn: {
    flex: 1,
    minHeight: TOUCH,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.55)',
    backgroundColor: 'rgba(0,0,0,0.18)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },

  timeline: { gap: 8 },
  timelineHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 2 },
  shareChip: {
    borderWidth: 1,
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderCurve: 'continuous',
    justifyContent: 'center',
  },
  eventRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  spineWrap: { width: 24, alignItems: 'center', alignSelf: 'stretch', marginVertical: -12, paddingVertical: 12 },
  spineUp: { position: 'absolute', top: 0, width: 1.5, height: 14 },
  spineNode: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  spineDown: { position: 'absolute', top: 36, bottom: 0, width: 1.5 },
  eventContent: { flex: 1, minWidth: 0, gap: 4 },
  noteText: { fontSize: 13.5, lineHeight: 19 },

  dock: { paddingHorizontal: 16, paddingTop: 10 },
  dockRow: { width: '100%', maxWidth: 760, alignSelf: 'center', flexDirection: 'row', gap: 10 },
  sheet: { gap: 14, paddingHorizontal: 16, paddingTop: 12, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderCurve: 'continuous' },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sheetCloseBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  sheetGroup: { gap: 8 },
  resolveSection: { gap: 8 },
  outcomes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  outcome: {
    width: '48.5%',
    flexGrow: 1,
    minHeight: TOUCH,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  outcomeRadio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  outcomeLabel: { flex: 1, fontSize: 13.5, lineHeight: 18 },
  resolveNoteInput: {
    minHeight: 80,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14.5,
    lineHeight: 20,
  },
  noteField: { minHeight: 96 },
  quickCard: { gap: 10 },
  quickHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  quickClose: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  quickChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quickChip: {
    borderWidth: 1,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderCurve: 'continuous',
    justifyContent: 'center',
  },
  colleagueWrap: { gap: 6 },
});
