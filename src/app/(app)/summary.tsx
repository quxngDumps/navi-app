// Navi Safety 7-day HSE summary (manager & admin roles):
// Light scope header -> adaptive SLA grid -> Slow responses (/sos) -> Repeat-alert workers (/worker) -> Teams -> Breakdown.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';

import { PhIcon } from '@/components/safety/PhIcon';
import { SafetyCard, SafetyScreen, SafetySectionLabel, SafetyStackHeader } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { StateView } from '@/components/safety/StateView';
import { TeamChip } from '@/components/safety/TeamPicker';
import { toast } from '@/components/Toast';
import { Txt } from '@/components/ui';
import { useDevices } from '@/hooks/queries';
import { useTeamScope } from '@/hooks/useTeamScope';
import { isRadar } from '@/lib/family';
import { errorMessage } from '@/lib/format';
import { duration, summaryText } from '@/lib/incidentReport';
import { SLOW_ACCEPT_MS, SUMMARY_DAYS, summarize } from '@/lib/safetySummary';
import { useAccount } from '@/session/session';
import { selectWatch } from '@/state/selection';
import { useServerIncidents } from '@/state/serverIncidents';
import { useSelectedTeam } from '@/state/teamScope';
import { TOUCH, useTheme } from '@/theme';
import type { PhName } from '@/theme/phosphor';

const SLOW_CAP = 5;

export default function Summary() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { canConfigure } = useAccount();
  const { fontScale, width } = useWindowDimensions();
  const stackSla = fontScale > 1.25 || width < 340;
  const [showAllSlow, setShowAllSlow] = useState(false);

  const server = useServerIncidents();
  const devices = useDevices();
  const workers = useMemo(() => (devices.data ?? []).filter(d => !isRadar(d)), [devices.data]);
  const scope = useTeamScope(workers, []);
  const picked = useSelectedTeam();
  const teamById = useMemo(() => new Map(workers.map(d => [d.id, d.team ?? null])), [workers]);
  const teamIdOf = useMemo(() => new Map(workers.map(d => [d.id, typeof d.team_id === 'number' ? d.team_id : null])), [workers]);
  const known = picked !== null && [...teamIdOf.values()].includes(picked);
  const teamName = known ? workers.find(d => d.team_id === picked)?.team ?? null : null;
  const scopeLabel = teamName ? t('summary_scope_team', { team: teamName }) : t('summary_scope_all');
  const rows = useMemo(
    () => [...server.rows.values()].filter(r => !known || teamIdOf.get(r.device) == null || teamIdOf.get(r.device) === picked),
    [server.rows, known, teamIdOf, picked],
  );
  const s = useMemo(() => summarize(rows, server.updatedAt, id => teamById.get(id) ?? null), [rows, server.updatedAt, teamById]);
  const text = t as never;

  const header = <SafetyStackHeader title={t('summary_title')} right={canConfigure ? <TeamChip scope={scope} /> : undefined} />;

  if (!canConfigure) {
    return (
      <SafetyScreen header={header}>
        <StateView icon="lock" title={t('settings_not_allowed')} />
      </SafetyScreen>
    );
  }
  if (devices.error && !devices.data) {
    return (
      <SafetyScreen header={header}>
        <StateView
          icon="warning"
          title={t('state_error_title')}
          text={errorMessage(t, devices.error)}
          action={{ label: t('retry'), onPress: () => void devices.refetch(), busy: devices.isFetching }}
        />
      </SafetyScreen>
    );
  }
  if (!server.ready || (picked !== null && !devices.data)) {
    return (
      <SafetyScreen header={header}>
        <Txt muted style={styles.loadingText}>{t('loading')}</Txt>
      </SafetyScreen>
    );
  }
  if (s.total === 0) {
    return (
      <SafetyScreen header={header} refreshing={devices.isRefetching} onRefresh={() => void devices.refetch()}>
        <StateView icon="check" title={t('summary_none')} />
      </SafetyScreen>
    );
  }

  // Say what the share is of: resolved incidents, not every incident in the grid.
  const falseValue =
    s.falseAlarmRate === null
      ? String(s.falseAlarms)
      : t('summary_false_of', { n: s.falseAlarms, total: s.resolved, pct: `${Math.round(s.falseAlarmRate * 100)}%` });
  const acceptSlow = s.medianAcceptMs !== null && s.medianAcceptMs > SLOW_ACCEPT_MS;
  const visibleSlow = showAllSlow ? s.slow : s.slow.slice(0, SLOW_CAP);
  const showByTeam = s.teams.length > 1 || (!known && !!s.teams[0]?.team);

  const shareSummary = async () => {
    try {
      await Share.share({ message: summaryText(text, s, server.updatedAt || Date.now(), scopeLabel) });
    } catch (e) {
      toast(errorMessage(t, e), true);
    }
  };

  return (
    <SafetyScreen
      header={header}
      refreshing={devices.isRefetching}
      onRefresh={() => void devices.refetch()}
      footer={
        <SafetyActionBtn
          variant="primary"
          label={t('summary_share')}
          onPress={() => void shareSummary()}
        />
      }
    >
      {/* Calm Light Scope Card */}
      <SafetyCard padding={14} style={styles.scopeCard}>
        <Txt weight="bold" style={[styles.scopeTitle, { color: c.title }]}>
          {`${t('summary_range', { n: SUMMARY_DAYS })}, ${scopeLabel}`}
        </Txt>
        <Txt variant="caption" style={[styles.scopeSub, { color: c.text2 }]}>
          {t('summary_range_note')}
        </Txt>
      </SafetyCard>

      {/* Adaptive SLA Grid (2x2 on standard phone, 1-column stack at large text or narrow width) */}
      <SafetyCard>
        <View style={[styles.slaRow, stackSla && styles.slaRowStacked]}>
          <SlaCell
            icon="siren"
            label={t('summary_incidents')}
            value={String(s.total)}
            sub={s.unaccepted > 0 ? t('summary_unaccepted_n', { n: s.unaccepted }) : undefined}
            subDanger={s.unaccepted > 0}
          />
          <SlaCell
            icon="clock"
            label={t('summary_accept')}
            value={duration(text, s.medianAcceptMs)}
            warn={acceptSlow}
            borderLeft={!stackSla}
            borderTop={stackSla}
          />
        </View>
        <View style={[styles.slaRow, stackSla && styles.slaRowStacked]}>
          <SlaCell icon="check" label={t('summary_resolve')} value={duration(text, s.medianResolveMs)} />
          <SlaCell
            icon="warning"
            label={t('summary_false')}
            value={falseValue}
            borderLeft={!stackSla}
            borderTop={stackSla}
          />
        </View>
      </SafetyCard>

      {/* 1. Slow Responses */}
      {s.slow.length > 0 ? (
        <View>
          <SafetySectionLabel label={`${t('summary_slow', { n: SLOW_ACCEPT_MS / 60_000 })} (${s.slow.length})`} />
          <SafetyCard>
            {visibleSlow.map((x, i) => {
              const who = x.name ?? x.device;
              const wait = x.acceptMs === null ? t('summary_nobody') : duration(text, x.acceptMs);
              return (
                <Pressable
                  key={x.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${who}, ${wait}`}
                  onPress={() => router.push({ pathname: '/sos', params: { id: x.id, device: x.device } })}
                  className="active:opacity-75"
                  style={[styles.row]}
                >
                  <Txt weight="semibold" numberOfLines={2} style={[styles.flex, { color: c.title }]}>
                    {who}
                  </Txt>
                  <View style={[styles.pill, { backgroundColor: x.acceptMs === null ? c.sosWeak : c.warmWeak }]}>
                    <Txt variant="caption" weight="bold" style={[styles.numerals, { color: x.acceptMs === null ? c.sosText : c.warn, fontSize: 12 }]}>
                      {wait}
                    </Txt>
                  </View>
                  <PhIcon name="next" size={14} color={c.text2} />
                </Pressable>
              );
            })}
            {!showAllSlow && s.slow.length > SLOW_CAP ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('summary_show_all', { n: s.slow.length })}
                onPress={() => setShowAllSlow(true)}
                className="active:opacity-75"
                style={styles.row}
              >
                <Txt variant="caption" weight="semibold" style={[styles.flex, { color: c.title }]}>
                  {t('summary_show_all', { n: s.slow.length })}
                </Txt>
                <PhIcon name="expand" size={14} color={c.title} />
              </Pressable>
            ) : null}
          </SafetyCard>
        </View>
      ) : null}

      {/* 2. Repeat-Alert Workers */}
      {s.repeat.length > 0 ? (
        <View>
          <SafetySectionLabel label={t('summary_repeat')} />
          <SafetyCard>
            {s.repeat.map((x, i) => {
              const who = x.name ?? x.device;
              const countLabel = t('summary_cases_n', { n: x.n });
              return (
                <Pressable
                  key={x.device}
                  accessibilityRole="button"
                  accessibilityLabel={`${who}, ${countLabel}`}
                  onPress={() => {
                    selectWatch(x.device);
                    router.push({ pathname: '/worker', params: { id: x.device } });
                  }}
                  className="active:opacity-75"
                  style={[styles.row]}
                >
                  <Txt weight="semibold" numberOfLines={2} style={[styles.flex, { color: c.title }]}>
                    {who}
                  </Txt>
                  <View style={[styles.pill, { backgroundColor: c.surface2 }]}>
                    <Txt variant="caption" weight="bold" style={[styles.numerals, { color: c.title, fontSize: 12 }]}>
                      {countLabel}
                    </Txt>
                  </View>
                  <PhIcon name="next" size={14} color={c.text2} />
                </Pressable>
              );
            })}
          </SafetyCard>
        </View>
      ) : null}

      {/* 3. Team Comparison (only when comparing multiple teams or viewing All teams) */}
      {showByTeam ? (
        <View>
          <SafetySectionLabel label={t('summary_by_team')} />
          <SafetyCard>
            {s.teams.map((x, i) => {
              const label = x.team ?? t('summary_no_team');
              const stats = `${t('summary_cases_n', { n: x.total })}, ${t('summary_accept_short')} ${duration(text, x.medianAcceptMs)}`;
              return (
                <View
                  key={x.team ?? 'none'}
                  accessible
                  accessibilityLabel={`${label}, ${stats}`}
                  style={[styles.teamRow]}
                >
                  <Txt weight="semibold" numberOfLines={2} style={[styles.teamName, { color: c.title }]}>
                    {label}
                  </Txt>
                  <Txt variant="caption" muted style={styles.numerals}>
                    {stats}
                  </Txt>
                </View>
              );
            })}
          </SafetyCard>
        </View>
      ) : null}

      {/* 4. Type Breakdown */}
      <View>
        <SafetySectionLabel label={t('summary_by_type')} />
        <SafetyCard padding={14} style={styles.barsBody}>
          {s.byClass.map(x => (
            <Bar key={x.cls} label={t(`summary_t_${x.cls}`)} n={x.n} max={s.total} />
          ))}
        </SafetyCard>
      </View>

      {/* 5. Outcomes Breakdown */}
      {s.outcomes.length > 0 ? (
        <View>
          <SafetySectionLabel label={t('summary_outcomes')} />
          <SafetyCard padding={14} style={styles.barsBody}>
            {s.outcomes.map(x => (
              <Bar key={x.outcome} label={t(`inc_out_${x.outcome}` as 'inc_out_other')} n={x.n} max={s.resolved} />
            ))}
          </SafetyCard>
        </View>
      ) : null}
    </SafetyScreen>
  );
}

function SlaCell({
  icon,
  label,
  value,
  sub,
  subDanger,
  warn,
  borderLeft,
  borderTop,
}: {
  icon: PhName;
  label: string;
  value: string;
  sub?: string;
  subDanger?: boolean;
  warn?: boolean;
  borderLeft?: boolean;
  borderTop?: boolean;
}) {
  const { c } = useTheme();
  const color = warn ? c.warn : c.title;
  return (
    <View
      accessible
      accessibilityLabel={[`${label}: ${value}`, sub].filter(Boolean).join(', ')}
      style={[
        styles.slaCell,
      ]}
    >
      <View style={styles.slaTop}>
        <PhIcon name={icon} size={16} color={subDanger ? c.sosText : color} fill={!!subDanger && icon === 'siren'} />
        <Txt weight="bold" style={[styles.slaVal, styles.numerals, { color }]} numberOfLines={2}>
          {value}
        </Txt>
      </View>
      <Txt variant="caption" style={[styles.slaLbl, { color: c.text2 }]} numberOfLines={2}>
        {label}
      </Txt>
      {sub ? (
        <Txt variant="caption" weight="semibold" style={[styles.slaSub, { color: subDanger ? c.sosText : c.text2 }]}>
          {sub}
        </Txt>
      ) : null}
    </View>
  );
}

function Bar({ label, n, max }: { label: string; n: number; max: number }) {
  const { c } = useTheme();
  const pct = max > 0 ? Math.max(4, Math.round((n / max) * 100)) : 0;
  return (
    <View accessible accessibilityLabel={`${label}: ${n}`} style={styles.barWrap}>
      <View style={styles.barTop}>
        <Txt variant="caption" weight="medium" style={[styles.flex, { color: c.title }]}>
          {label}
        </Txt>
        <Txt variant="caption" weight="semibold" style={[styles.numerals, { color: c.text2 }]}>
          {n}
        </Txt>
      </View>
      <View accessible={false} style={[styles.track, { backgroundColor: c.surface2 }]}>
        <View accessible={false} style={[styles.fill, { width: `${pct}%`, backgroundColor: c.accent }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  numerals: { fontVariant: ['tabular-nums'] },
  loadingText: { textAlign: 'center', paddingVertical: 32 },
  scopeCard: { gap: 4 },
  scopeTitle: { fontSize: 15.5, lineHeight: 21 },
  scopeSub: { fontSize: 12.5, lineHeight: 17 },
  slaRow: { flexDirection: 'row' },
  slaRowStacked: { flexDirection: 'column' },
  slaCell: { flex: 1, paddingHorizontal: 14, paddingVertical: 13, gap: 4 },
  slaTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  slaVal: { flex: 1, fontSize: 20, lineHeight: 24 },
  slaLbl: { fontSize: 12, lineHeight: 16 },
  slaSub: { fontSize: 12, lineHeight: 16 },
  row: {
    minHeight: TOUCH + 2,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  teamRow: {
    minHeight: TOUCH + 2,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  teamName: { flexShrink: 1 },
  pill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 8, borderCurve: 'continuous' },
  barsBody: { gap: 12 },
  barWrap: { gap: 5 },
  barTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
});
