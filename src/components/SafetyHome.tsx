// Navi Safety Overview:
// Emergency-first lead card above a calm white Shift Readiness Card,
// avatar-led separated triage cards (/sos active cases, /worker warnings) with quiet footer belonging to the card grid.
import { router, useIsFocused } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { demoPhotoFor } from '@/api/fake/demoPhotos';
import { useDevices, useZones } from '@/hooks/queries';
import { useAlertHealth } from '@/hooks/useAlertHealth';
import { useDeadlineNow } from '@/hooks/useIncidents';
import { useSafetyFleet } from '@/hooks/useSafetyFleet';
import { useTeamScope } from '@/hooks/useTeamScope';
import { kindText, splitKinds } from '@/lib/alarms';
import { isRadar } from '@/lib/family';
import { ago, formatTime } from '@/lib/format';
import { POSITION_FRESH_MS } from '@/lib/freshness';
import { duration } from '@/lib/incidentReport';
import { missingPhoneIds } from '@/lib/profile';
import { compareIncidentPriority, isUrgent } from '@/lib/safetyPriority';
import { siteOf as zoneSiteOf } from '@/lib/safetySites';
import { SHOW_SAFETY_SUMMARY, summarize } from '@/lib/safetySummary';
import { latestWelfareReport } from '@/lib/safetyWelfare';
import { wearerColor, wearerName, type WearerColor } from '@/lib/wearerIdentity';
import { useAccount } from '@/session/session';
import { useProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { useServerIncidents } from '@/state/serverIncidents';
import { TOUCH, useTheme } from '@/theme';
import type { PhName } from '@/theme/phosphor';

import { askPhoneAndCall, dial } from './PhoneSheet';
import { DeviceLoadState, QueryRecovery } from './QueryRecovery';
import { ScreenViewport } from './ScreenViewport';
import { CompactIncidentRow, IncidentQueueRow } from './safety/IncidentQueueRow';
import { PhIcon } from './safety/PhIcon';
import { SafetyCard } from './safety/SafetyChrome';
import {
  ManagerHseStrip,
  SafetyTopBar,
  SafetyWorkerRow,
  SectionHeader,
  ShiftReadinessDeck,
  type WorkerDotTone,
} from './safety/SafetyPrimitives';
import { ElsewhereRow, TeamChip } from './safety/TeamPicker';
import { Txt } from './ui';

/** A check older than this gets its time shown on the summary card. */
const STALE_CHECK_MS = 5 * 60_000;

const openReport = (id: string, device: string) => {
  selectWatch(device);
  router.push({ pathname: '/sos', params: { id, device } });
};
const focusWorker = (id: string) => {
  selectWatch(id);
  router.push({ pathname: '/worker', params: { id } });
};
const goTeam = (filter?: string) =>
  router.navigate({ pathname: '/team', params: { ...(filter ? { filter } : {}), entry: String(Date.now()) } });
const goIncidents = (owner?: 'open' | 'progress') =>
  router.navigate({ pathname: '/alerts', params: { entry: String(Date.now()), scope: 'fleet', ...(owner ? { owner } : {}) } });

type AttentionItem = {
  key: string;
  deviceId: string;
  name: string;
  team: string | null;
  statusTag: string;
  statusIcon: PhName;
  dotTone: WorkerDotTone;
  battery: number | null;
  age: string;
  avatar: { uri?: string; color: WearerColor; ring: string };
  onPress: () => void;
};

export function SafetyHome() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const focused = useIsFocused();
  const { canWrite, canConfigure } = useAccount();

  const query = useDevices(focused);
  const zones = useZones(focused);
  const health = useAlertHealth();
  // AeroSense room radars are excluded from Navi Safety.
  const allWorkers = useMemo(() => (query.data ?? []).filter(d => !isRadar(d)), [query.data]);
  const fleet = useSafetyFleet(allWorkers, focused);
  const scope = useTeamScope(allWorkers, fleet.reports);
  const workers = scope.scoped;
  const profiles = useProfiles();
  const now = useDeadlineNow([...workers.map(d => Date.parse(d.position?.ts ?? '') + POSITION_FRESH_MS + 1), fleet.checkedAt + STALE_CHECK_MS]);

  const inView = useMemo(() => fleet.reports.filter(r => scope.has(r.device)), [fleet.reports, scope]);
  // Numbers stay on screen from the last successful load; a failed refresh only changes the headline and adds the time.
  const known = query.data !== undefined && fleet.complete;
  const failed = !!(query.error || fleet.error);
  const open = useMemo(() => inView.filter(r => r.state === 'open').sort(compareIncidentPriority), [inView]);
  const inProgress = useMemo(() => inView.filter(r => r.state === 'acknowledged').sort(compareIncidentPriority), [inView]);
  const activeDeviceIds = useMemo(() => new Set([...open, ...inProgress].map(r => r.device)), [open, inProgress]);

  // Every incident somebody still has to deal with, in one list: unaccepted first, then the ones being handled.
  const activeIncidents = useMemo(() => [...open, ...inProgress], [open, inProgress]);

  // The rows below list each worker once, so these skip anyone already under an active incident.
  const offlineWorkers = useMemo(() => workers.filter(d => !d.online && !activeDeviceIds.has(d.id)), [workers, activeDeviceIds]);
  const lowBatWorkers = useMemo(
    () => workers.filter(d => d.online && d.battery !== null && d.battery < 20 && !activeDeviceIds.has(d.id)),
    [workers, activeDeviceIds],
  );
  // The tiles count everyone, the same way the Team filter they open does.
  const offlineAll = useMemo(() => workers.filter(d => !d.online).length, [workers]);
  const lowBatAll = useMemo(() => workers.filter(d => d.online && d.battery !== null && d.battery < 20).length, [workers]);
  const fleetAlarms = fleet.data;
  const latestWelfareById = useMemo(() => {
    const alarmsByDevice = new Map<string, typeof fleetAlarms>();
    for (const a of fleetAlarms) {
      if (!a.device) continue;
      const list = alarmsByDevice.get(a.device);
      if (list) list.push(a);
      else alarmsByDevice.set(a.device, [a]);
    }
    const map = new Map<string, ReturnType<typeof latestWelfareReport>>();
    for (const d of workers) {
      map.set(d.id, latestWelfareReport(alarmsByDevice.get(d.id) ?? [], d.id, now));
    }
    return map;
  }, [workers, fleetAlarms, now]);

  const welfareOverdue = useMemo(
    () => workers.filter(d => latestWelfareById.get(d.id)?.state === 'overdue' && !activeDeviceIds.has(d.id)),
    [workers, latestWelfareById, activeDeviceIds],
  );

  const attentionIds = useMemo(
    () => new Set([...activeDeviceIds, ...welfareOverdue.map(d => d.id), ...lowBatWorkers.map(d => d.id), ...offlineWorkers.map(d => d.id)]),
    [activeDeviceIds, welfareOverdue, lowBatWorkers, offlineWorkers],
  );
  const healthyCount = workers.filter(d => !attentionIds.has(d.id)).length;

  const serverIncidents = useServerIncidents();
  const hseSummary = useMemo(() => {
    if (!SHOW_SAFETY_SUMMARY || !canConfigure || !serverIncidents.ready) return null;
    const rows = [...serverIncidents.rows.values()].filter(r => scope.has(r.device));
    return summarize(rows, serverIncidents.updatedAt);
  }, [canConfigure, serverIncidents, scope]);

  const workerById = useMemo(() => new Map(workers.map(d => [d.id, d])), [workers]);

  const nameOf = (id: string) => {
    const d = workerById.get(id);
    return d ? wearerName(t, d, profiles.wearers) : id;
  };
  const teamOf = (id: string) => {
    const d = workerById.get(id);
    return d?.team ?? profiles.wearers[id]?.role ?? null;
  };
  const callWorker = (id: string) => {
    const d = workerById.get(id);
    const phone = profiles.wearers[id]?.phone || d?.phone;
    if (phone) dial(phone);
    else askPhoneAndCall(id, nameOf(id));
  };
  const kindsOf = (kind: string) => splitKinds(kind).map(k => kindText(t, k)).join(', ');

  const avatarOf = (id: string, ring: string) => {
    const prof = profiles.wearers[id];
    return { uri: prof?.photo ?? demoPhotoFor(id), color: wearerColor(id, prof?.color), ring };
  };

  // Worker rows below the open incidents are about people (check-ins, battery, offline), not incidents.
  const warningRows = useMemo<(AttentionItem & { kind: 'welfare' | 'lowbat' | 'offline' })[]>(() => {
    const rows: (AttentionItem & { kind: 'welfare' | 'lowbat' | 'offline' })[] = [];
    const seen = new Set<string>();

    for (const d of welfareOverdue) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      const rep = latestWelfareById.get(d.id);
      rows.push({
        key: 'wel:' + d.id,
        kind: 'welfare',
        deviceId: d.id,
        name: nameOf(d.id),
        team: teamOf(d.id),
        statusTag: t('safety_welfare_overdue'),
        statusIcon: 'clock',
        dotTone: 'warn',
        battery: d.battery,
        age: rep ? ago(t, rep.alarm.ts) : t('safety_age_contact', { ago: ago(t, d.last_seen) }),
        avatar: avatarOf(d.id, c.warn),
        onPress: () => focusWorker(d.id),
      });
    }

    for (const d of lowBatWorkers) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      rows.push({
        key: 'bat:' + d.id,
        kind: 'lowbat',
        deviceId: d.id,
        name: nameOf(d.id),
        team: teamOf(d.id),
        statusTag: d.battery !== null ? `${t('safety_kpi_lowbat')} ${d.battery}%` : t('safety_kpi_lowbat'),
        statusIcon: 'batteryLow',
        dotTone: 'warn',
        battery: d.battery,
        age: t('safety_age_contact', { ago: ago(t, d.last_seen) }),
        avatar: avatarOf(d.id, c.warn),
        onPress: () => focusWorker(d.id),
      });
    }

    for (const d of offlineWorkers) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      rows.push({
        key: 'off:' + d.id,
        kind: 'offline',
        deviceId: d.id,
        name: nameOf(d.id),
        team: teamOf(d.id),
        statusTag: t('safety_kpi_offline'),
        statusIcon: 'offline',
        dotTone: 'offline',
        battery: d.battery,
        age: t('safety_age_contact', { ago: ago(t, d.last_seen) }),
        avatar: avatarOf(d.id, c.borderStrong),
        onPress: () => focusWorker(d.id),
      });
    }

    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [welfareOverdue, lowBatWorkers, offlineWorkers, workerById, profiles.wearers, fleet.data, now, t, c]);

  const maxOpenCards = 2;
  const visibleOpen = open.slice(0, maxOpenCards);
  const hiddenOpenCount = Math.max(0, open.length - maxOpenCards);
  const maxHandledRows = 3;
  const visibleHandled = inProgress.slice(0, maxHandledRows);
  const hiddenHandledCount = Math.max(0, inProgress.length - maxHandledRows);
  const missingPhones = useMemo(
    () => missingPhoneIds(workers.map(d => d.id), profiles.wearers, workers).length,
    [workers, profiles.wearers],
  );

  const maxWarningRows = activeIncidents.length > 0 ? 3 : 4;
  const visibleWarnings = warningRows.slice(0, maxWarningRows);
  const hiddenWarnings = warningRows.slice(maxWarningRows);
  const hiddenWarningFilter =
    hiddenWarnings.length > 0 && hiddenWarnings.every(w => w.kind === 'lowbat')
      ? 'lowbat'
      : hiddenWarnings.length > 0 && hiddenWarnings.every(w => w.kind === 'offline')
        ? 'offline'
        : hiddenWarnings.length > 0 && hiddenWarnings.every(w => w.kind === 'welfare')
          ? 'overdue'
          : 'all';
  const totalAttention = activeIncidents.length + warningRows.length;
  const checkedAt = fleet.checkedAt ? formatTime(new Date(fleet.checkedAt).toISOString()) : '–';
  const refresh = () => {
    void query.refetch();
    void fleet.refresh();
  };

  const siteNameOf = (deviceId: string) => {
    const d = workerById.get(deviceId);
    if (!d) return null;
    return zoneSiteOf(d, zones.data ?? [], now)?.name ?? profiles.wearers[d.id]?.site ?? d.site ?? null;
  };

  // The bar and headline reflect every worker who needs an action, including open emergencies, overdue check-ins, low battery, and offline.
  const attentionCount = workers.length - healthyCount;
  const deckHeadline = failed
    ? t('safety_refresh_failed')
    : !known
    ? t('loading')
    : totalAttention === 0
      ? t('safety_all_clear_shift', { n: workers.length })
      : t('safety_deck_summary', { n: attentionCount, total: workers.length });

  // The bar splits the whole team by each person's worst state, so it always adds up to the headline's total.
  const barCounts = useMemo(() => {
    const warnIds = new Set([...welfareOverdue, ...lowBatWorkers].map(d => d.id));
    const incident = workers.filter(d => activeDeviceIds.has(d.id)).length;
    const warn = workers.filter(d => !activeDeviceIds.has(d.id) && warnIds.has(d.id)).length;
    const off = workers.filter(d => !activeDeviceIds.has(d.id) && !warnIds.has(d.id) && !d.online).length;
    // Nothing loaded yet: a neutral bar, not one coloured from partial data.
    if (!known) return { incident: 0, warn: 0, off: 0, ok: 0 };
    return { incident, warn, off, ok: healthyCount };
  }, [workers, activeDeviceIds, welfareOverdue, lowBatWorkers, healthyCount, known]);
  // The bar counts workers by their worst state, so its labels say workers, not incidents.
  const barLabel = [
    [t('safety_bar_incident'), barCounts.incident],
    [t('safety_bar_warn'), barCounts.warn],
    [t('safety_bar_off'), barCounts.off],
    [t('safety_bar_ok'), barCounts.ok],
  ].filter(([, n]) => (n as number) > 0).map(([label, n]) => `${label}: ${n}`).join(', ');

  const hasUrgentOpen = open.length > 0;
  // Solid red only for an emergency; a waiting warning leads the page but stays neutral.
  const hot = open.some(isUrgent);
  const readinessDeck = (
    <ShiftReadinessDeck
      headline={deckHeadline}
      // Only worth a line when the data is old: "checked just now" answers nothing and pushed the headline onto two lines.
      checkedAt={
        failed && fleet.checkedAt
          ? t('safety_last_sync', { time: checkedAt })
          : known && fleet.checkedAt && now - fleet.checkedAt > STALE_CHECK_MS
            ? t('safety_checked_at', { time: checkedAt })
            : undefined
      }
      hasUrgent={hot}
      calmHot={hot}
      allClear={known && !failed && totalAttention === 0}
      barLabel={known ? barLabel : undefined}
      segments={[
        { key: 'incident', count: barCounts.incident, color: hot ? c.sosFill : c.accent, label: known ? t('safety_bar_incident') : undefined },
        { key: 'warn', count: barCounts.warn, color: c.warn, label: known ? t('safety_bar_warn') : undefined },
        { key: 'off', count: barCounts.off, color: c.borderStrong, label: known ? t('safety_bar_off') : undefined },
        { key: 'ok', count: barCounts.ok, color: c.ok, label: known ? t('safety_bar_ok') : undefined },
      ]}
      cells={[
        {
          key: 'open',
          icon: hot ? 'siren' : 'hand',
          value: known ? activeIncidents.length : null,
          label: t('safety_active_cases'),
          tone: hot ? 'danger' : activeIncidents.length > 0 ? 'navy' : 'muted',
          onPress: () => goIncidents(hasUrgentOpen ? 'open' : 'progress'),
        },
        { key: 'overdue', icon: 'clock', value: known ? welfareOverdue.length : null, label: t('safety_kpi_overdue'), tone: 'warn', onPress: () => goTeam('overdue') },
        { key: 'lowbat', icon: 'batteryLow', value: known ? lowBatAll : null, label: t('safety_kpi_lowbat'), tone: 'warn', onPress: () => goTeam('lowbat') },
        { key: 'off', icon: 'offline', value: known ? offlineAll : null, label: t('safety_kpi_offline'), tone: 'muted', onPress: () => goTeam('offline') },
      ]}
    />
  );

  const deliveryNotice = health.perm === 'denied' || health.backgroundStale ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t(health.perm === 'denied' ? 'home_notifications_off' : 'home_background_limited')}. ${t('fix')}`}
      onPress={() => router.push('/alert-settings')}
      className="active:opacity-80"
      style={[styles.deliveryCard, { backgroundColor: c.surface }]}
    >
      <PhIcon name="warning" size={16} color={c.warn} />
      <Txt variant="caption" weight="medium" numberOfLines={2} style={[styles.flex, { color: c.text }]}>
        {t(health.perm === 'denied' ? 'home_notifications_off' : 'home_background_limited')}
      </Txt>
      <Txt variant="caption" weight="semibold" style={{ color: c.link }}>
        {t('fix')}
      </Txt>
    </Pressable>
  ) : null;

  // Keep the home top bar uncluttered (wordmark + full team picker + settings); setup/assign already live in Settings & inline prompts.
  const headerRight = null;

  const handledCard =
    workers.length > 0 && visibleHandled.length > 0 ? (
      <View>
        <SectionHeader
          label={`${hasUrgentOpen ? t('safety_kpi_progress') : t('safety_active_cases')} (${inProgress.length})`}
        />
        <SafetyCard style={styles.inset}>
          {visibleHandled.map((inc, idx) => {
            const prof = profiles.wearers[inc.device];
            return (
              <CompactIncidentRow
                key={inc.id}
                first={idx === 0}
                incident={inc}
                name={nameOf(inc.device)}
                photo={prof?.photo ?? demoPhotoFor(inc.device)}
                avatarColor={prof?.color}
                what={kindsOf(inc.alarm.kind)}
                age={ago(t, inc.alarm.ts)}
                onOpen={() => openReport(inc.id, inc.device)}
                onCall={() => callWorker(inc.device)}
              />
            );
          })}
          {hiddenHandledCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => goIncidents('progress')}
              className="active:opacity-75"
              style={[styles.moreRow, { borderTopColor: c.surface2 }]}
            >
              <Txt variant="caption" weight="semibold" style={{ color: c.title }}>
                {t('inc_popup_more', { n: hiddenHandledCount })}
              </Txt>
              <PhIcon name="next" size={14} color={c.title} />
            </Pressable>
          ) : null}
        </SafetyCard>
      </View>
    ) : null;

  return (
    <ScreenViewport backgroundColor={c.bg} noBottomInset>
      <SafetyTopBar teamTrigger={<TeamChip scope={scope} />} readOnly={!canWrite} right={headerRight} />
      <ScrollView
        testID="safety-home-scroll"
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={query.isRefetching || fleet.fetching} onRefresh={refresh} colors={[c.accent]} tintColor={c.accent} />}
      >
        {/* A failed refresh leads, so the retry sits above the cached incidents and numbers it affects. */}
        {workers.length > 0 && failed ? (
          <View style={styles.inset}>
            <QueryRecovery error={query.error || fleet.error} retry={refresh} busy={query.isFetching || fleet.fetching} />
          </View>
        ) : null}

        {!(workers.length > 0 && hasUrgentOpen) ? deliveryNotice : null}

        {scope.elsewhere.length > 0 ? (
          <View style={styles.inset}>
            <ElsewhereRow scope={scope} />
          </View>
        ) : null}

        {/* Unowned emergencies lead first with big crimson cards; accepted cases become compact rows alongside the readiness deck. */}
        {workers.length > 0 && hasUrgentOpen ? (
          <View>
            {visibleOpen.map(inc => {
              const prof = profiles.wearers[inc.device];
              return (
                <IncidentQueueRow
                  key={inc.id}
                  incident={inc}
                  name={nameOf(inc.device)}
                  photo={prof?.photo ?? demoPhotoFor(inc.device)}
                  avatarColor={prof?.color}
                  what={kindsOf(inc.alarm.kind)}
                  where={siteNameOf(inc.device)}
                  age={ago(t, inc.alarm.ts)}
                  onOpen={() => openReport(inc.id, inc.device)}
                  onCall={() => callWorker(inc.device)}
                />
              );
            })}
            {hiddenOpenCount > 0 ? (
              <Pressable accessibilityRole="button" onPress={() => goIncidents('open')} className="active:opacity-75" style={[styles.moreIncidents, { borderColor: c.borderStrong, backgroundColor: c.surface }]}>
                <Txt variant="caption" weight="semibold" style={[styles.flex, { color: c.title }]}>{t('inc_popup_more', { n: hiddenOpenCount })}</Txt>
                <PhIcon name="next" size={14} color={c.title} />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {workers.length > 0 && hasUrgentOpen ? deliveryNotice : null}

        {workers.length > 0 ? readinessDeck : null}

        {handledCard}

        {!workers.length ? (
          <View style={styles.inset}>
            <DeviceLoadState error={query.error} loading={query.isLoading} retry={refresh} busy={query.isFetching} />
          </View>
        ) : (
          <>
            {visibleWarnings.length > 0 ? (
              <View>
                <SectionHeader label={`${t('safety_queue')} (${warningRows.length})`} />
                <SafetyCard style={styles.inset}>
                  {visibleWarnings.map((row, idx) => (
                    <SafetyWorkerRow
                      key={row.key}
                      first={idx === 0}
                      inlineMeta
                      avatar={row.avatar}
                      name={row.name}
                      team={row.team}
                      statusTag={row.statusTag}
                      statusIcon={row.statusIcon}
                      dotTone={row.dotTone}
                      battery={row.battery}
                      ago={row.age}
                      onPress={row.onPress}
                      onCall={() => callWorker(row.deviceId)}
                      callLabel={`${t('safety_call_short')} ${row.name}`}
                    />
                  ))}
                  {hiddenWarnings.length > 0 ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => goTeam(hiddenWarningFilter)}
                      className="active:opacity-75"
                      style={[styles.moreRow, { borderTopColor: c.surface2 }]}
                    >
                      <Txt variant="caption" weight="semibold" style={{ color: c.title }}>
                        {t('safety_more_attention', { n: hiddenWarnings.length })}
                      </Txt>
                      <PhIcon name="next" size={14} color={c.title} />
                    </Pressable>
                  ) : healthyCount > 0 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('safety_healthy_footer', { n: healthyCount })}
                      onPress={() => goTeam('all')}
                      className="active:opacity-75"
                      style={[styles.moreRow, { borderTopColor: c.surface2 }]}
                    >
                      <Txt variant="caption" weight="medium" style={{ color: c.text2 }}>
                        {t('safety_healthy_footer', { n: healthyCount })}
                      </Txt>
                      <PhIcon name="next" size={14} color={c.text2} />
                    </Pressable>
                  ) : null}
                </SafetyCard>
              </View>
            ) : null}

            {healthyCount > 0 && (totalAttention > 0 || activeIncidents.length > 0) && (visibleWarnings.length === 0 || hiddenWarnings.length > 0) ? (
              <SafetyCard style={styles.inset}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('safety_healthy_footer', { n: healthyCount })}
                  onPress={() => goTeam('all')}
                  className="active:opacity-75"
                  style={styles.cardFooterRow}
                >
                  <Txt variant="caption" weight="medium" style={[styles.flex, { color: c.text2 }]}>
                    {t('safety_healthy_footer', { n: healthyCount })}
                  </Txt>
                  <PhIcon name="next" size={14} color={c.text2} />
                </Pressable>
              </SafetyCard>
            ) : null}

            {missingPhones > 0 ? (
              <SafetyCard style={styles.inset}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('safety_missing_phones', { n: missingPhones })}
                  onPress={() => goTeam('profile')}
                  className="active:opacity-75"
                  style={styles.cardFooterRow}
                >
                  <PhIcon name="phone" size={15} color={c.warn} />
                  <Txt variant="caption" weight="medium" style={[styles.flex, { color: c.text2 }]}>
                    {t('safety_missing_phones', { n: missingPhones })}
                  </Txt>
                  <PhIcon name="next" size={14} color={c.text2} />
                </Pressable>
              </SafetyCard>
            ) : null}

            {hseSummary ? (
              <ManagerHseStrip
                acceptText={duration(t as never, hseSummary.medianAcceptMs)}
                falsePct={hseSummary.falseAlarmRate !== null ? Math.round(hseSummary.falseAlarmRate * 100) : null}
                onPress={() => router.push('/summary')}
              />
            ) : null}
          </>
        )}
      </ScrollView>
    </ScreenViewport>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  scroll: { flex: 1 },
  scrollContent: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    paddingTop: 8,
    paddingBottom: 24,
    gap: 16,
  },
  inset: { marginHorizontal: 16 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  setupBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  setupBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setupBadgeText: { fontSize: 10.5, lineHeight: 13, fontVariant: ['tabular-nums'] },
  moreIncidents: { borderWidth: 1, marginHorizontal: 16, minHeight: TOUCH, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, borderCurve: 'continuous', },
  deliveryCard: {
    marginHorizontal: 16,
    minHeight: TOUCH,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  moreRow: {
    minHeight: TOUCH,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardFooterRow: {
    minHeight: TOUCH,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
});
