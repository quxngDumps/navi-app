// Shared Vertical Timeline event row for Navi Safety History, All Events tab, and Worker Events stack page.
// Renders clock timestamp, continuous timeline spine + tonal Phosphor node, event summary, site/address,
// and interactive expandable routine bundles inside 16px-inset card shells.
import { router } from 'expo-router';
import { memo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import type { Device } from '@/api/schemas';
import { IncidentChip } from '@/components/IncidentChip';
import { IncidentOwnership } from '@/components/IncidentOwnership';
import { Txt } from '@/components/ui';
import { useAlertTitle } from '@/hooks/useAlertTitle';
import { usePlaceName } from '@/hooks/queries';
import { useWearer } from '@/hooks/useWearer';
import { isCritical, needsReview, type AlertItem } from '@/lib/alertList';
import { kindText } from '@/lib/alarms';
import { formatTime } from '@/lib/format';
import { selectWatch } from '@/state/selection';
import { useTheme } from '@/theme';
import { enterFade, layoutSpring, useReducedMotion } from '@/theme/motion';
import type { PhName } from '@/theme/phosphor';

import { PhIcon } from './PhIcon';


/** Single-line 24h clock label for the timeline rail (date sits in the section header). */
function railClock(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return formatTime(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function timelineSymbol(i: AlertItem): { icon: PhName; tone: 'danger' | 'warn' | 'ok' | 'navy' | 'neutral'; fill?: boolean } {
  if ((i.category === 'sos' || i.category === 'fall') && i.severity === 'info') return { icon: 'shield', tone: 'navy' };
  if (i.incident && i.incident.state !== 'open') return { icon: 'shield', tone: 'navy' };
  if (i.category === 'sos') return { icon: 'siren', tone: 'danger', fill: i.incident?.state === 'open' };
  if (i.category === 'fall') return { icon: 'fall', tone: 'danger' };
  if (i.category === 'zone') return { icon: 'geofence', tone: i.zone?.kind === 'enter' || i.kinds.includes('ENTER_FENCE') ? 'neutral' : 'warn' };
  if (i.category === 'battery') return { icon: 'batteryLow', tone: 'warn' };
  if (i.kinds.includes('REMOVED')) return { icon: 'watch', tone: 'danger' };
  if (i.severity === 'info') return { icon: 'check', tone: 'neutral' };
  return { icon: 'warning', tone: 'warn' };
}

export const SafetyTimelineRow = memo(function SafetyTimelineRow({
  item,
  name,
  device,
  dev,
  siteName,
  showWorkerName = true,
  first,
  last,
}: {
  item: AlertItem;
  name: string;
  device: string;
  dev?: Device;
  siteName?: string;
  showWorkerName?: boolean;
  first: boolean;
  last: boolean;
}) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [expanded, setExpanded] = useState(false);

  const shellStyle = [
    styles.cardShell,
    { backgroundColor: c.surface, borderColor: c.border },
    first && styles.cardTop,
    last && styles.cardBot,
    last && styles.cardGapAfter,
  ];

  const children = item.children;
  if (children && children.length > 0) {
    const label = t(item.kinds.includes('POWER_ON') ? 'alerts_power_group' : 'alerts_info_group', { n: children.length });
    return (
      <Animated.View layout={reduced ? undefined : layoutSpring} style={shellStyle}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded(v => !v)}
          style={styles.timelineRow}
          className="active:opacity-75"
        >
          <View style={styles.timeCol}>
            <Txt
              variant="caption"
              weight="semibold"
              numberOfLines={1}
              style={[styles.numerals, styles.timeText, { color: c.text2 }]}
            >
              {railClock(item.ts)}
            </Txt>
          </View>
          <TimelineSpine icon="info" tone="neutral" lineAbove={!first} lineBelow={!last || expanded} />
          <View style={styles.contentCol}>
            {showWorkerName ? (
              <Txt variant="caption" weight="bold" numberOfLines={1} style={[styles.workerLabel, { color: c.title }]}>
                {name}
              </Txt>
            ) : null}
            <Txt weight="medium" style={[styles.eventTitle, { color: c.title }]}>
              {label}
            </Txt>
          </View>
          <PhIcon name={expanded ? 'collapse' : 'expand'} size={17} color={c.text2} />
        </Pressable>
        {expanded ? (
          <Animated.View entering={reduced ? undefined : enterFade}>
            {children.map((child, idx) => (
              <SingleTimelineEvent
                key={child.key}
                item={child}
                name={name}
                device={device}
                dev={dev}
                siteName={siteName}
                showWorkerName={false}
                lineAbove
                lineBelow={!last || idx < children.length - 1}
                hasTopDivider
              />
            ))}
          </Animated.View>
        ) : null}
      </Animated.View>
    );
  }

  return (
    <View style={shellStyle}>
      <SingleTimelineEvent
        item={item}
        name={name}
        device={device}
        dev={dev}
        siteName={siteName}
        showWorkerName={showWorkerName}
        lineAbove={!first}
        lineBelow={!last}
      />
    </View>
  );
});

function SingleTimelineEvent({
  item,
  name,
  device,
  dev,
  siteName,
  showWorkerName,
  lineAbove,
  lineBelow,
  hasTopDivider,
}: {
  item: AlertItem;
  name: string;
  device: string;
  dev?: Device;
  siteName?: string;
  showWorkerName: boolean;
  lineAbove: boolean;
  lineBelow: boolean;
  hasTopDivider?: boolean;
}) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const wearer = useWearer(dev ?? null);
  const rawTitle = useAlertTitle()(item, name, false);
  const incident = item.incident;
  const event =
    incident && !needsReview(item)
      ? item.kinds.map(k => kindText(t, k)).join(', ')
      : rawTitle.startsWith(`${name}: `)
        ? rawTitle.slice(name.length + 2)
        : rawTitle;
  const place = usePlaceName(item.lat !== null && item.lon !== null ? { lat: item.lat, lon: item.lon, address: null } : null);
  const sym = timelineSymbol(item);
  const critical = incident?.state === 'open';
  const endNote = item.endReports?.length ? item.endReports.map(r => `${r.kinds.map(k => kindText(t, k)).join(', ')}, ${formatTime(r.ts)}`).join(', ') : null;
  const metaLine = [siteName, place, endNote].filter(Boolean).join(', ');

  const incidentId = item.incident?.server?.id ?? (item.alarm && !item.alarm.historical ? item.alarm.id : undefined);
  const open = isCritical(item) && incidentId
    ? () => router.push({ pathname: '/sos', params: { id: incidentId, device } })
    : showWorkerName
      ? () => {
          selectWatch(device);
          router.push({ pathname: '/worker', params: { id: device } });
        }
      : undefined;

  const label = `${showWorkerName ? name + ', ' : ''}${event}, ${formatTime(item.ts)}${incident ? `, ${t(`incident_${incident.state}`)}` : ''}${metaLine ? `, ${metaLine}` : ''}`;
  const tint = critical ? c.sosText : c.title;

  // The row is a plain View: the Accept control inside it is a button of its own, and a button inside a pressable row
  // is read by TalkBack as one control and cannot be reached separately.
  return (
    <View
      style={[
        styles.timelineRow,
        critical && { backgroundColor: c.sosWeak },
      ]}
    >
      <View style={styles.timeCol}>
        <Txt
          variant="caption"
          weight={critical ? 'bold' : 'semibold'}
          numberOfLines={1}
          style={[styles.numerals, styles.timeText, { color: critical ? c.sosText : c.text2 }]}
        >
          {railClock(item.ts)}
        </Txt>
      </View>

      <TimelineSpine icon={sym.icon} tone={sym.tone} fill={sym.fill} lineAbove={lineAbove} lineBelow={lineBelow} />

      <View style={styles.contentCol}>
        <Pressable
          disabled={!open}
          onPress={open}
          accessibilityRole={open ? 'button' : undefined}
          accessibilityLabel={label}
          className={open ? 'active:opacity-75' : undefined}
          style={styles.tapArea}
        >
          <View style={styles.tapText}>
            {showWorkerName ? (
              <View style={styles.nameHeader}>
                <Txt variant="caption" weight="bold" numberOfLines={1} style={[styles.workerLabel, { color: tint }]}>
                  {name}
                </Txt>
                {dev?.team || wearer.subtitle ? (
                  <Txt variant="caption" numberOfLines={1} style={{ color: c.text2, fontSize: 11.5 }}>
                    {dev?.team ?? wearer.subtitle}
                  </Txt>
                ) : null}
              </View>
            ) : null}

            <Txt weight="semibold" style={[styles.eventTitle, { color: tint }]}>
              {event}
            </Txt>

            {metaLine ? (
              <View style={styles.locRow}>
                <PhIcon name="pin" size={12} color={c.text2} />
                <Txt variant="caption" numberOfLines={2} style={[styles.flex, { color: c.text2, fontSize: 12.5, lineHeight: 17 }]}>
                  {metaLine}
                </Txt>
              </View>
            ) : null}
          </View>
          {open ? <PhIcon name="next" size={15} color={critical ? c.sosText : c.text2} /> : null}
        </Pressable>

        {incident ? (
          <View style={styles.statusWrap}>
            {incident.state !== 'closed' && incident.state !== 'false_alarm' ? (
              <IncidentOwnership id={incident.id} state={incident.state} owner={incident.server?.owner} />
            ) : (
              <IncidentChip incident={incident} />
            )}
          </View>
        ) : null}

        {incident?.closedReason === 'expired' ? (
          <Txt variant="caption" muted style={{ fontSize: 12 }}>
            {t(item.alarm?.historical ? 'incident_historical' : 'incident_expired')}
          </Txt>
        ) : null}
      </View>
    </View>
  );
}

function TimelineSpine({
  icon,
  tone,
  fill,
  lineAbove,
  lineBelow,
}: {
  icon: PhName;
  tone: 'danger' | 'warn' | 'ok' | 'navy' | 'neutral';
  fill?: boolean;
  lineAbove: boolean;
  lineBelow: boolean;
}) {
  const { c } = useTheme();
  const bg =
    tone === 'danger' ? c.sosWeak
    : tone === 'warn' ? c.warmWeak
    : tone === 'ok' ? c.safeWeak
    : tone === 'navy' ? c.accentWeak
    : c.surface2;
  const fg =
    tone === 'danger' ? c.sosText
    : tone === 'warn' ? c.warn
    : tone === 'ok' ? c.ok
    : tone === 'navy' ? c.title
    : c.text2;

  return (
    <View style={styles.spineCol} accessible={false}>
      <View style={[styles.spineLine, lineAbove && { backgroundColor: c.border }]} />
      <View style={[styles.spineNode, { backgroundColor: bg }]}>
        <PhIcon name={icon} size={13} color={fg} fill={fill} />
      </View>
      <View style={[styles.spineLineBottom, lineBelow && { backgroundColor: c.border }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  numerals: { fontVariant: ['tabular-nums'] },
  cardShell: {
    marginHorizontal: 16,
    overflow: 'hidden',
  },
  cardTop: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderCurve: 'continuous',
  },
  cardBot: {
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    borderCurve: 'continuous',
  },
  cardGapAfter: { marginBottom: 12 },

  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingLeft: 12,
    paddingRight: 12,
    paddingVertical: 12,
    gap: 10,
    minHeight: 58,
  },
  // At large text sizes the clock grows; a minimum, not a fixed width, keeps it on one line.
  timeCol: { minWidth: 48, flexShrink: 0, alignSelf: 'flex-start', paddingTop: 4 },
  timeText: { fontSize: 12.5, lineHeight: 16 },
  spineCol: {
    width: 26,
    alignSelf: 'stretch',
    alignItems: 'center',
    marginVertical: -12,
    paddingVertical: 12,
  },
  spineLine: { position: 'absolute', top: 0, width: 1.5, height: 14 },
  spineLineBottom: { position: 'absolute', top: 38, bottom: 0, width: 1.5 },
  spineNode: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentCol: { flex: 1, minWidth: 0, gap: 3 },
  tapArea: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tapText: { flex: 1, minWidth: 0, gap: 3 },
  nameHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  workerLabel: { fontSize: 13, lineHeight: 17, flexShrink: 1 },
  eventTitle: { fontSize: 14, lineHeight: 19 },
  locRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4, marginTop: 1 },
  statusWrap: { marginTop: 2, alignSelf: 'flex-start' },
});
