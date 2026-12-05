// The Incidents ledger: one case (or one thing that needs a look) per two-line row, newest first within a day. No rail and
// no icon column, because a list of unrelated workers is not a story and the rail only implied that it was.
import { memo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Device } from '@/api/schemas';
import { Avatar } from '@/components/parts';
import { Txt } from '@/components/ui';
import { useAlertTitle } from '@/hooks/useAlertTitle';
import { useWearer } from '@/hooks/useWearer';
import { kindText } from '@/lib/alarms';
import type { AlertItem } from '@/lib/alertList';
import { needsReview } from '@/lib/alertList';
import { useTheme } from '@/theme';

import { PhIcon } from './PhIcon';


const clock = (ts: string) => {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Rounded card shape for a run of rows: only the first and last row carry the corners. */
function useShell(first: boolean, last: boolean) {
  const { c } = useTheme();
  return [
    styles.shell,
    { backgroundColor: c.surface, borderColor: c.border },
    first && styles.top,
    last && styles.bottom,
    last && styles.gapAfter,
  ];
}

export const LedgerRow = memo(function LedgerRow({
  item,
  name,
  dev,
  first,
  last,
  onPress,
}: {
  item: AlertItem;
  name: string;
  /** The worker's device, for their photo and colour. */
  dev?: Device;
  first: boolean;
  last: boolean;
  onPress?: () => void;
}) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const wearer = useWearer(dev ?? null);
  const rawTitle = useAlertTitle()(item, name, false);
  const incident = item.incident;
  const event =
    incident && !needsReview(item)
      ? item.kinds.map(k => kindText(t, k)).join(', ')
      : rawTitle.startsWith(`${name}: `) ? rawTitle.slice(name.length + 2) : rawTitle;
  // A case says how it ended; anything else that needs a look has no outcome to show.
  const outcome = !incident ? null
    : incident.state === 'false_alarm' ? t('incident_false_alarm')
    : incident.server?.outcome ? t(`inc_out_${incident.server.outcome}` as 'inc_out_other', { defaultValue: t('incident_closed') })
    : t(`incident_${incident.state}`);
  const warn = !incident && item.severity !== 'info';
  const time = clock(item.ts);

  return (
    <View style={useShell(first, last)}>
      <Pressable
        disabled={!onPress}
        onPress={onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={[name, event, outcome, time].filter(Boolean).join(', ')}
        className={onPress ? 'active:opacity-75' : undefined}
        style={styles.row}
      >
        <Avatar uri={wearer.photo} name={name} color={wearer.color} size={40} />
        <View style={styles.left}>
          <Txt weight="semibold" numberOfLines={1} style={[styles.name, { color: c.title }]}>{name}</Txt>
          <View style={styles.sub}>
            {warn ? <PhIcon name="warning" size={12} color={c.warn} /> : null}
            <Txt variant="caption" numberOfLines={1} style={[styles.subText, { color: warn ? c.warn : c.text2 }]}>
              {event}
            </Txt>
          </View>
        </View>
        <View style={styles.right}>
          {outcome ? <Txt variant="caption" weight="semibold" numberOfLines={1} style={[styles.outcome, { color: c.title }]}>{outcome}</Txt> : null}
          <Txt variant="caption" style={[styles.time, { color: c.text2 }]}>{time}</Txt>
        </View>
      </Pressable>
    </View>
  );
});

/** Quiet device activity of one day (low battery, on/off, reports): one line that opens to a plain list. */
export function LedgerSignals({
  rows,
  last,
  first,
}: {
  rows: { key: string; ts: string; name: string; text: string }[];
  first: boolean;
  last: boolean;
}) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const shell = useShell(first, last);
  return (
    <View style={shell}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={t('alerts_signals_n', { n: rows.length })}
        onPress={() => setOpen(v => !v)}
        className="active:opacity-75"
        style={[styles.row, styles.signalHead]}
      >
        <Txt variant="caption" weight="semibold" style={[styles.flex, { color: c.text2 }]}>{t('alerts_signals_n', { n: rows.length })}</Txt>
        <PhIcon name={open ? 'collapse' : 'expand'} size={16} color={c.text2} />
      </Pressable>
      {open ? rows.map(r => (
        <View key={r.key} style={[styles.signalRow, { borderTopColor: c.surface2 }]}>
          <Txt variant="caption" style={[styles.time, styles.signalTime, { color: c.text2 }]}>{clock(r.ts)}</Txt>
          <Txt variant="caption" numberOfLines={1} style={[styles.flex, { color: c.text }]}>{`${r.name}, ${r.text}`}</Txt>
        </View>
      )) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shell: { marginHorizontal: 16, overflow: 'hidden' },
  top: { borderTopLeftRadius: 16, borderTopRightRadius: 16, borderCurve: 'continuous' },
  bottom: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16, borderCurve: 'continuous' },
  gapAfter: { marginBottom: 12 },
  row: { minHeight: 64, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  left: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 15, lineHeight: 20 },
  sub: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  subText: { flexShrink: 1, fontSize: 13, lineHeight: 18 },
  right: { alignItems: 'flex-end', gap: 2, maxWidth: '38%' },
  outcome: { fontSize: 12.5, lineHeight: 17 },
  time: { fontSize: 12.5, lineHeight: 17, fontVariant: ['tabular-nums'] },
  signalHead: { minHeight: 44, paddingVertical: 6 },
  signalRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 8, },
  signalTime: { width: 40 },
});
