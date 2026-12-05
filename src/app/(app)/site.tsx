// Navi Safety site page: one zone that applies to every worker, map card, and who last reported inside.
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { askPhoneAndCall, dial } from '@/components/PhoneSheet';
import { statusLine } from '@/components/SafetyTeamList';
import { PhIcon } from '@/components/safety/PhIcon';
import { SafetyCard, SafetyScreen, SafetySectionLabel, SafetyStackHeader } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn, SafetyWorkerRow, type WorkerDotTone } from '@/components/safety/SafetyPrimitives';
import { StateView } from '@/components/safety/StateView';
import { Txt } from '@/components/ui';
import { WatchMap } from '@/components/WatchMap';
import { useDevices, useZones } from '@/hooks/queries';
import { useDeadlineNow } from '@/hooks/useIncidents';
import { useSafetyFleet } from '@/hooks/useSafetyFleet';
import { useWearer } from '@/hooks/useWearer';
import { isRadar } from '@/lib/family';
import { POSITION_FRESH_MS } from '@/lib/freshness';
import { zoomForRadius } from '@/lib/geo';
import type { Incident } from '@/lib/incidents';
import { locationPoints } from '@/lib/locationMap';
import { safetyStatus, STATUS_RANK } from '@/lib/safetyMap';
import { placeWorkers } from '@/lib/safetySites';
import { errorMessage, formatTime, radiusText } from '@/lib/format';
import { wearerName } from '@/lib/wearerIdentity';
import { directionsUrl } from '@/platform/system';
import { useProfiles } from '@/state/profiles';
import { floating, TOUCH, useTheme } from '@/theme';
import type { PhName } from '@/theme/phosphor';
import { openUrl } from '@/platform/openUrl';

const openWorker = (id: string) => router.push({ pathname: '/worker', params: { id } });

export default function Site() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { id, rollcall } = useLocalSearchParams<{ id?: string; rollcall?: string }>();
  // Polling stops while another screen is in front of this one.
  const focused = useIsFocused();
  const zones = useZones(focused);
  const devices = useDevices(focused);
  const profiles = useProfiles();
  const workers = useMemo(() => (devices.data ?? []).filter(d => !isRadar(d)), [devices.data]);
  const fleet = useSafetyFleet(workers, focused);
  const now = useDeadlineNow(workers.map(d => Date.parse(d.position?.ts ?? '') + POSITION_FRESH_MS + 1));
  const group = useMemo(() => placeWorkers(workers, zones.data ?? [], now).sites.find(s => s.zone.id === id), [workers, zones.data, now, id]);
  const reports = fleet.reports;
  const people = useMemo(() => [...(group?.people ?? [])].sort((a, b) => STATUS_RANK[safetyStatus(a, reports)] - STATUS_RANK[safetyStatus(b, reports)]), [group, reports]);
  const points = useMemo(() => locationPoints(people, d => wearerName(t, d, profiles.wearers), now, d => { const st = safetyStatus(d, reports); return { status: st, statusText: st === 'ok' ? undefined : statusLine(t, d, st, reports).text }; }), [people, t, profiles.wearers, now, reports]);
  const [rollCall, setRollCall] = useState(rollcall === '1');
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const toggleChecked = (workerId: string) =>
    setCheckedIds(prev => {
      const next = new Set(prev);
      if (next.has(workerId)) next.delete(workerId);
      else next.add(workerId);
      return next;
    });
  const checkedCount = people.filter(d => checkedIds.has(d.id)).length;

  if (!zones.data) {
    return (
      <SafetyScreen header={<SafetyStackHeader title="" />}>
        {zones.isError
          ? <StateView icon="warning" title={t('state_error_title')} text={errorMessage(t, zones.error)} action={{ label: t('retry'), onPress: () => void zones.refetch(), busy: zones.isFetching }} />
          : <Txt muted>{t('loading')}</Txt>}
      </SafetyScreen>
    );
  }
  if (!group) return <SafetyScreen header={<SafetyStackHeader title="" />}><StateView icon="search" title={t('site_not_found')} /></SafetyScreen>;
  const z = group.zone;
  const centre: [number, number] = [z.lon!, z.lat!];

  const shareRollCall = () => {
    const safeNames: string[] = [];
    const pendingNames: string[] = [];
    for (const d of people) {
      const name = wearerName(t, d, profiles.wearers);
      if (checkedIds.has(d.id)) safeNames.push(`- ${name}`);
      else pendingNames.push(`- ${name}`);
    }
    const lines = [
      t('site_rollcall_share_head', { site: z.name, time: formatTime(new Date().toISOString()) }),
      t('site_rollcall_progress', { done: checkedCount, total: people.length }),
      '',
      t('site_rollcall_share_pending', { n: pendingNames.length }),
      ...(pendingNames.length ? pendingNames : ['- (0)']),
      '',
      t('site_rollcall_share_ok', { n: safeNames.length }),
      ...(safeNames.length ? safeNames : ['- (0)']),
      '',
      t('site_note'),
    ];
    void Share.share({ message: lines.join('\n') });
  };

  const rollBtn = people.length ? (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: rollCall }}
      onPress={() => setRollCall(v => !v)}
      className="active:opacity-75"
      style={[
        styles.rollBtn,
        {
          backgroundColor: rollCall ? c.accent : c.surface,
          borderColor: rollCall ? c.accent : c.border,
        },
      ]}
    >
      <PhIcon name={rollCall ? 'check' : 'list'} size={15} color={rollCall ? c.onAccent : c.title} />
      <Txt variant="caption" weight="semibold" style={{ color: rollCall ? c.onAccent : c.title, fontSize: 13 }}>
        {t(rollCall ? 'site_rollcall_done' : 'site_rollcall')}
      </Txt>
    </Pressable>
  ) : undefined;

  return (
    <SafetyScreen
      refreshing={zones.isRefetching || devices.isRefetching}
      onRefresh={() => { void zones.refetch(); void devices.refetch(); }}
      header={<SafetyStackHeader title={z.name} subtitle={radiusText(t, z.radius!)} right={rollBtn} />}
      footer={
        rollCall && people.length > 0 ? (
          <SafetyActionBtn variant="primary" icon="list" label={t('site_rollcall_share')} onPress={shareRollCall} />
        ) : (
          <SafetyActionBtn variant="primary" icon="navigate" label={t('site_open_maps')} onPress={() => openUrl(directionsUrl(z.lat!, z.lon!))} />
        )
      }
    >
      <SafetyCard>
        <View style={styles.mapFrame}>
          <WatchMap
            className="absolute inset-0"
            accessibilityLabel={z.name}
            camera={{ center: centre, zoom: Math.min(17, zoomForRadius(z.radius!)) }}
            circles={[{ id: z.id, center: centre, radius: z.radius!, strong: true, name: z.name }]}
            devices={points}
            interactive={false}
          />
          <View style={[styles.mapCaption, floating, { backgroundColor: c.surface }]}>
            <Txt variant="caption" weight="semibold" style={{ color: c.title, fontSize: 12 }}>
              {t('site_zone_radius', { m: Math.round(z.radius!) })}
            </Txt>
          </View>
        </View>
      </SafetyCard>

      <Txt variant="caption" muted>{t('site_note')}</Txt>

      <View style={styles.sectionGap}>
        <SafetySectionLabel icon="users" label={`${t('site_reported_inside')} (${people.length})`} />
        {rollCall && people.length > 0 ? (
          <SafetyCard padding={12} style={styles.rollBanner}>
            <Txt weight="semibold" style={[styles.flex, styles.numerals, { color: c.title, fontSize: 13.5 }]}>
              {t('site_rollcall_progress', { done: checkedCount, total: people.length })}
            </Txt>
            {checkedCount > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setCheckedIds(new Set())}
                className="active:opacity-75"
                style={[styles.resetPill, { backgroundColor: c.surface2 }]}
              >
                <Txt variant="caption" weight="semibold" style={{ color: c.title, fontSize: 12.5 }}>
                  {t('site_rollcall_reset')}
                </Txt>
              </Pressable>
            ) : null}
          </SafetyCard>
        ) : null}
        {people.length ? (
          <SafetyCard>
            {people.map((d, i) => (
              <InsideRow
                key={d.id}
                device={d}
                reports={reports}
                first={i === 0}
                rollCall={rollCall ? { checked: checkedIds.has(d.id), onToggle: () => toggleChecked(d.id) } : undefined}
              />
            ))}
          </SafetyCard>
        ) : (
          <SafetyCard padding={16}>
            <Txt muted>{t('site_none_inside')}</Txt>
          </SafetyCard>
        )}
      </View>
    </SafetyScreen>
  );
}

function InsideRow({
  device,
  reports,
  first,
  rollCall,
}: {
  device: Parameters<typeof statusLine>[1];
  reports: Incident[];
  first: boolean;
  rollCall?: { checked: boolean; onToggle: () => void };
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const wearer = useWearer(device);
  const status = safetyStatus(device, reports);
  const line = statusLine(t, device, status, reports);
  const dotTone: WorkerDotTone = status === 'incident' ? 'danger' : status === 'problem' ? 'warn' : status === 'offline' ? 'offline' : 'ok';
  const statusIcon: PhName = status === 'incident' ? 'siren' : status === 'problem' ? 'batteryLow' : status === 'offline' ? 'offline' : 'check';
  const ring = status === 'incident' ? c.sosFill : status === 'problem' ? c.warn : status === 'offline' ? c.borderStrong : c.ok;
  const callWorker = () => { if (wearer.phone) dial(wearer.phone); else askPhoneAndCall(device.id, wearer.name); };
  const trailing = rollCall ? (
    <View style={styles.rollActions}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('safety_call_short')} ${wearer.name}`}
        onPress={callWorker}
        hitSlop={4}
        className="active:opacity-70"
        style={[styles.rollCallBtn, { backgroundColor: c.accentWeak }]}
      >
        <PhIcon name="phone" size={16} color={c.title} />
      </Pressable>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: rollCall.checked }}
        accessibilityLabel={`${wearer.name}, ${t(rollCall.checked ? 'site_rollcall_ok' : 'site_rollcall_pending')}`}
        onPress={rollCall.onToggle}
        className="active:opacity-75"
        style={[
          styles.rollCheckBtn,
          {
            backgroundColor: rollCall.checked ? c.safeWeak : c.surface2,
            borderColor: rollCall.checked ? c.ok : c.border,
          },
        ]}
      >
        <PhIcon name={rollCall.checked ? 'check' : 'clock'} size={14} color={rollCall.checked ? c.ok : c.text2} />
        <Txt variant="caption" weight="semibold" style={{ color: rollCall.checked ? c.ok : c.text2, fontSize: 12 }}>
          {t(rollCall.checked ? 'site_rollcall_ok' : 'site_rollcall_pending')}
        </Txt>
      </Pressable>
    </View>
  ) : undefined;
  return (
    <SafetyWorkerRow
      first={first}
      name={wearer.name}
      team={device.team}
      statusTag={line.text}
      statusIcon={statusIcon}
      dotTone={dotTone}
      battery={device.battery}
      ago={line.age}
      avatar={{ uri: wearer.photo, color: wearer.color, ring }}
      accessibilityLabel={wearer.name + ', ' + line.text}
      onPress={() => openWorker(device.id)}
      trailing={trailing}
      onCall={callWorker}
      callLabel={t('safety_call_short') + ' ' + wearer.name}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  numerals: { fontVariant: ['tabular-nums'] },
  mapFrame: { height: 210, position: 'relative' },
  mapCaption: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    paddingHorizontal: 10,
    minHeight: 30,
    borderRadius: 10,
    borderCurve: 'continuous',
    justifyContent: 'center',
  },
  sectionGap: { gap: 10 },
  rollBtn: {
    minHeight: TOUCH,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rollBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  resetPill: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 9,
    borderCurve: 'continuous',
    justifyContent: 'center',
  },
  rollActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rollCallBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rollCheckBtn: {
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
});
