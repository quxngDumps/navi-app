// Navi Safety map sheet, default state: the whole team ranked by who needs a supervisor (unowned incident, handled,
// offline, low battery, fine). Tapping a row picks that worker; the map and the list agree on the same order.
import { memo, useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Device } from '@/api/schemas';
import { useWearer } from '@/hooks/useWearer';
import { kindIcon, kindText, splitKinds } from '@/lib/alarms';
import { ago } from '@/lib/format';
import type { Incident } from '@/lib/incidents';
import { buildSafetyStatusMap, safetyStatus, STATUS_RANK, type SafetyStatus } from '@/lib/safetyMap';
import { useTheme } from '@/theme';

import { DemoBanner } from './DemoBanner';
import { askPhoneAndCall, dial } from './PhoneSheet';
import { PersonRow } from './safety/Rows';
import type { IconName } from './parts';
import { Txt } from './ui';

export function statusLine(t: ReturnType<typeof useTranslation>['t'], d: Device, status: SafetyStatus, reports: Incident[]) {
  const incident = reports.find(i => i.device === d.id && (i.state === 'open' || i.state === 'acknowledged'));
  const what = incident ? splitKinds(incident.alarm.kind).map(k => kindText(t, k)).join(', ') : '';
  switch (status) {
    case 'incident': return { icon: kindIcon(splitKinds(incident?.alarm.kind)) as IconName, text: what, age: incident ? ago(t, incident.alarm.ts) : '', owner: null as string | null };
    case 'handled': return { icon: 'check-circle' as IconName, text: what, age: incident ? ago(t, incident.alarm.ts) : '', owner: incident?.server?.owner ?? t('incident_acknowledged') };
    case 'offline': return { icon: 'portable-wifi-off' as IconName, text: t('safety_offline'), age: ago(t, d.last_seen), owner: null as string | null };
    case 'problem': return { icon: 'battery-alert' as IconName, text: t('safety_status_lowbat', { n: d.battery }), age: ago(t, d.last_seen), owner: null as string | null };
    default: return { icon: 'check-circle' as IconName, text: t('picker_status_ok'), age: ago(t, d.last_seen), owner: null as string | null };
  }
}

const Row = memo(function Row({ device, status, reports, first, onSelect }: { device: Device; status: SafetyStatus; reports: Incident[]; first: boolean; onSelect: (id: string) => void }) {
  const { t } = useTranslation();
  const wearer = useWearer(device);
  const line = statusLine(t, device, status, reports);
  const callable = device.protocol !== 'radar';
  // The owner's name goes on the status line, so the row stays one name, one line and one time.
  const sub = line.owner && status === 'handled' ? `${line.text}, ${line.owner}` : line.text;
  return (
    <PersonRow
      name={wearer.name}
      photo={wearer.photo}
      sub={sub}
      age={line.age}
      first={first}
      tint={status === 'incident'}
      tone={status === 'problem' ? 'warn' : undefined}
      faded={status === 'offline'}
      accessibilityLabel={`${wearer.name}, ${line.text}, ${line.age}`}
      onPress={() => onSelect(device.id)}
      onCall={callable ? () => { if (wearer.phone) dial(wearer.phone); else askPhoneAndCall(device.id, wearer.name); } : undefined}
      callLabel={`${t('safety_call_short')} ${wearer.name}`}
    />
  );
});

export function SafetyTeamList({ devices, reports, onSelect, otherTeamsNeedYou = false }: { devices: Device[]; reports: Incident[]; onSelect: (id: string) => void; /** Someone in another team has an unaccepted incident, so "all OK" would be untrue. */ otherTeamsNeedYou?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { ranked, statusMap, attention } = useMemo(() => {
    const map = buildSafetyStatusMap(devices, reports);
    const list = [...devices].sort((a, b) => STATUS_RANK[map.get(a.id) ?? 'ok'] - STATUS_RANK[map.get(b.id) ?? 'ok']);
    let attn = 0;
    for (const d of list) if ((map.get(d.id) ?? 'ok') !== 'ok') attn++;
    return { ranked: list, statusMap: map, attention: attn };
  }, [devices, reports]);
  return (
    <ScrollView contentContainerStyle={styles.content} testID="location-team-list">
      <DemoBanner compact />
      <View style={styles.head}>
        <Txt variant="h3" accessibilityRole="header" style={styles.flex}>{attention ? t('map_team_attention', { n: attention }) : otherTeamsNeedYou ? t('team_in_view_ok') : t('map_team_all_ok')}</Txt>
        <Txt variant="caption" muted>{t('map_team_count', { n: ranked.length })}</Txt>
      </View>
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        {ranked.map((d, i) => <Row key={d.id} device={d} status={statusMap.get(d.id) ?? safetyStatus(d, reports)} reports={reports} first={i === 0} onSelect={onSelect} />)}
      </View>
    </ScrollView>
  );
}

/** Rough height of the header and the first two rows, so the sheet's peek shows the two people who need a supervisor most. */
export const TEAM_PEEK = 56 + 2 * 72 + 16;

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  content: { paddingHorizontal: 16, paddingBottom: 24, gap: 8 },
  card: { borderRadius: 20, overflow: 'hidden', borderCurve: 'continuous' },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingVertical: 8 },
  row: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingLeft: 12, paddingRight: 8, borderRadius: 18, borderCurve: 'continuous' },
  main: { flex: 1, minWidth: 0, minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 10 },
  callBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  nameLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  numerals: { fontVariant: ['tabular-nums'] },
  iconLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ownerPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, maxWidth: 110 },
});
