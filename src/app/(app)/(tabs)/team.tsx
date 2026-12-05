// Navi Safety Team: full-bleed map with unified floating search, scope and filters at the top,
// and a slim pull-up sheet (people or worksite roll-call sites) at the bottom.
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { DeviceLoadState } from '@/components/QueryRecovery';
import { ScreenViewport } from '@/components/ScreenViewport';
import { LocationsMap } from '@/components/safety/LocationsMap';
import { SafetyTopBar } from '@/components/safety/SafetyPrimitives';
import { ElsewhereRow, TeamChip } from '@/components/safety/TeamPicker';
import { useDevices, useZones } from '@/hooks/queries';
import { useDeadlineNow } from '@/hooks/useIncidents';
import { useSafetyFleet } from '@/hooks/useSafetyFleet';
import { useTeamScope } from '@/hooks/useTeamScope';
import { isRadar } from '@/lib/family';
import { POSITION_FRESH_MS } from '@/lib/freshness';
import { overdueDeviceIds } from '@/lib/safetyWelfare';
import { useAccount } from '@/session/session';
import { useTheme } from '@/theme';

export default function Team() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const focused = useIsFocused();
  const { canWrite } = useAccount();
  const devices = useDevices(focused);
  const zones = useZones(focused);
  // AeroSense room radars are excluded from Navi Safety.
  const allWorkers = useMemo(() => (devices.data ?? []).filter(d => !isRadar(d)), [devices.data]);
  const fleet = useSafetyFleet(allWorkers, focused);
  const scope = useTeamScope(allWorkers, fleet.reports);
  const workers = scope.scoped;
  const now = useDeadlineNow(workers.map(d => Date.parse(d.position?.ts ?? '') + POSITION_FRESH_MS + 1));
  const activeIncidentIds = useMemo(
    () => new Set(fleet.reports.filter(r => r.state === 'open' || r.state === 'acknowledged').map(r => r.device)),
    [fleet.reports],
  );
  const overdueIds = useMemo(
    () => overdueDeviceIds(workers, fleet.data, activeIncidentIds, now),
    [workers, fleet.data, activeIncidentIds, now],
  );
  // The Overview's tiles open this tab with a filter (and an `entry` stamp so the same tile can be tapped again).
  const params = useLocalSearchParams<{ filter?: string; entry?: string }>();
  const teamTrigger = <TeamChip scope={scope} />;

  if (!devices.data) {
    return (
      <ScreenViewport backgroundColor={c.bg} noBottomInset>
        <SafetyTopBar title={t('safety_team_title')} teamTrigger={teamTrigger} readOnly={!canWrite} />
        <View style={styles.loadWrap}>
          <DeviceLoadState error={devices.error} loading={devices.isLoading} retry={() => void devices.refetch()} busy={devices.isFetching} />
        </View>
      </ScreenViewport>
    );
  }

  return (
    <ScreenViewport backgroundColor={c.bg} noTopInset noBottomInset noBottomInsetIOS>
      <View style={styles.flex}>
        <LocationsMap
          devices={workers}
          zones={zones.data ?? []}
          reports={fleet.reports}
          overdueIds={overdueIds}
          now={now}
          focused={focused}
          entryFilter={params.filter}
          entryKey={params.entry}
          teamTrigger={<TeamChip scope={scope} fill />}
          readOnly={!canWrite}
          refreshError={devices.error}
          onRetry={() => void devices.refetch()}
          retrying={devices.isFetching}
          onOpenSite={(id, rollcall) => router.push({ pathname: '/site', params: rollcall ? { id, rollcall: '1' } : { id } })}
          header={scope.elsewhere.length > 0 ? <ElsewhereRow scope={scope} /> : null}
        />
      </View>
    </ScreenViewport>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loadWrap: { padding: 16 },
});
