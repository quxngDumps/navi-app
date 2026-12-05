// Navi Safety Dispatch Case Card for the open incident queue + compact row for already-accepted cases.
// Uses soft crimson surface + full 1.5px border (zero left/top accent bars) when unowned,
// crisp white 16px-radius card or compact card row when assigned, alarm-specific Phosphor glyphs, and tactile action bar.
import { memo } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Avatar } from '@/components/parts';
import { Txt } from '@/components/ui';
import { useIncidentActions } from '@/hooks/useIncidentWorkflow';
import { useWaitingText } from '@/hooks/useWaitingText';
import { kindText, splitKinds } from '@/lib/alarms';
import type { Incident } from '@/lib/incidents';
import { isUrgent } from '@/lib/safetyPriority';
import type { WearerColor } from '@/lib/wearerIdentity';
import { useAccount } from '@/session/session';
import { TOUCH, useTheme } from '@/theme';
import type { PhName } from '@/theme/phosphor';

import { PhIcon } from './PhIcon';
import { SafetyActionBtn } from './SafetyPrimitives';


function alarmGlyph(kind: string): PhName {
  const k = kind.toLowerCase();
  if (k.includes('fall')) return 'fall';
  if (k.includes('motion') || k.includes('tilt')) return 'walk';
  return 'siren';
}

function ownershipText(
  t: ReturnType<typeof useTranslation>['t'],
  incident: Incident,
  accountUser: string | undefined,
): string {
  if (incident.state === 'open') return t('safety_unowned');
  const owner = incident.server?.owner;
  const who = owner ?? incident.server?.ack_by;
  if (who && who === accountUser) return t('safety_queue_mine');
  if (who) return t('safety_queue_owner', { who });
  return t('incident_acknowledged');
}

export const IncidentQueueRow = memo(function IncidentQueueRow({
  incident,
  name,
  photo,
  avatarColor,
  what,
  where,
  age,
  count = 1,
  onOpen,
  onCall,
}: {
  incident: Incident;
  name: string;
  photo?: string;
  avatarColor?: WearerColor;
  what: string;
  where?: string | null;
  age: string;
  first?: boolean;
  count?: number;
  onOpen: () => void;
  onCall?: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { account, canWrite } = useAccount();
  const actions = useIncidentActions(incident.id);
  const unassigned = incident.state === 'open';
  const ownership = ownershipText(t, incident, account?.user);
  const kinds = splitKinds(incident.alarm.kind);
  const primaryWhat = kinds.length > 1 ? kindText(t, kinds[0]!) : what;
  const extraKinds = Math.max(0, kinds.length - 1);
  const icon = alarmGlyph(incident.alarm.kind);
  // Solid red is for an emergency nobody has accepted, from the first second; it does not get redder with time.
  const hot = isUrgent(incident);
  const waiting = useWaitingText(unassigned ? incident.alarm.ts : null);
  const shownAge = waiting ?? age;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: hot ? c.sosWeak : c.surface,
          ...(hot ? { borderColor: c.sosBorder, borderWidth: 1.5 } : null),
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${what}, ${ownership}, ${shownAge}${where ? ', ' + where : ''}`}
        onPress={onOpen}
        style={styles.topTap}
        className="active:opacity-80"
      >
        <View style={styles.topStrip}>
          <View style={styles.alarmBadges}>
            <View style={[styles.alarmPill, { backgroundColor: hot ? c.sosFill : c.accentWeak }]}>
              <PhIcon name={icon} fill={hot && icon === 'siren'} size={13} color={hot ? c.deckText : c.title} />
              <Txt
                variant="caption"
                weight="bold"
                numberOfLines={1}
                style={[styles.alarmPillText, { color: hot ? c.deckText : c.title }]}
              >
                {primaryWhat}
              </Txt>
            </View>
            {extraKinds > 0 ? (
              <View style={[styles.countChip, { backgroundColor: hot ? 'rgba(200,16,46,0.12)' : c.surface2 }]}>
                <Txt variant="caption" weight="bold" style={[styles.numerals, { color: hot ? c.sosText : c.title, fontSize: 11.5 }]}>
                  {`+${extraKinds}`}
                </Txt>
              </View>
            ) : null}
            {count > 1 ? (
              <View style={[styles.countChip, { backgroundColor: hot ? 'rgba(200,16,46,0.12)' : c.surface2 }]}>
                <Txt variant="caption" weight="bold" style={[styles.numerals, { color: hot ? c.sosText : c.title, fontSize: 11.5 }]}>
                  {count}
                </Txt>
              </View>
            ) : null}
          </View>
          <View style={styles.ageWrap}>
            <Txt variant="caption" weight="semibold" style={[styles.numerals, styles.ageText, { color: hot ? c.sosText : c.text2 }]}>
              {shownAge}
            </Txt>
            <PhIcon name="next" size={14} color={hot ? c.sosText : c.text2} />
          </View>
        </View>

        <View style={styles.whoRow}>
          <Avatar name={name} uri={photo} color={avatarColor} ring={hot ? c.sosFill : c.title} size={42} />
          <View style={styles.flex}>
            <Txt weight="bold" numberOfLines={1} style={[styles.workerName, { color: c.title }]}>
              {name}
            </Txt>
            <View style={styles.metaLine}>
              <PhIcon name={unassigned ? 'siren' : 'hand'} fill={hot} size={13} color={hot ? c.sosText : c.title} />
              <Txt
                variant="caption"
                weight={unassigned ? 'bold' : 'semibold'}
                numberOfLines={1}
                style={{ color: hot ? c.sosText : c.title }}
              >
                {ownership}
              </Txt>
            </View>
            {where ? (
              <View style={styles.metaLine}>
                <PhIcon name="building" size={12} color={c.text2} />
                <Txt variant="caption" numberOfLines={1} style={[styles.flex, { color: c.text2, fontSize: 12.5 }]}>
                  {where}
                </Txt>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>

      <View style={styles.actionBar}>
        {unassigned && canWrite ? (
          <SafetyActionBtn
            variant={hot ? 'sos' : 'primary'}
            icon="hand"
            label={t('safety_accept_short')}
            busy={actions.busy}
            onPress={() => void actions.accept()}
            style={styles.acceptBtn}
          />
        ) : null}
        {onCall ? (
          <SafetyActionBtn
            variant={unassigned ? 'outline' : 'primary'}
            icon="phone"
            label={t('safety_call_short')}
            onPress={onCall}
            style={styles.callBtn}
          />
        ) : null}
        {!unassigned ? (
          <SafetyActionBtn
            variant="outline"
            label={t('band_open')}
            onPress={onOpen}
            style={styles.callBtn}
          />
        ) : null}
      </View>

      {actions.failed ? (
        <Txt variant="caption" accessibilityLiveRegion="polite" style={[styles.errText, { color: c.sosText }]}>
          {t('inc_failed')}
        </Txt>
      ) : null}
    </View>
  );
});

/** Compact ~62dp row for already-accepted incidents inside a grouped card. */
export const CompactIncidentRow = memo(function CompactIncidentRow({
  incident,
  name,
  photo,
  avatarColor,
  what,
  age,
  first,
  onOpen,
  onCall,
}: {
  incident: Incident;
  name: string;
  photo?: string;
  avatarColor?: WearerColor;
  what: string;
  age: string;
  first?: boolean;
  onOpen: () => void;
  onCall?: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { account } = useAccount();
  const ownership = ownershipText(t, incident, account?.user);
  const kinds = splitKinds(incident.alarm.kind);
  const primaryWhat = kinds.length > 1 ? kindText(t, kinds[0]!) : what;
  const extraKinds = Math.max(0, kinds.length - 1);
  const icon = alarmGlyph(incident.alarm.kind);
  // Large text: names wrap instead of being cut, since the name is how a dispatcher finds the case.
  const nameLines = useWindowDimensions().fontScale > 1.15 ? 2 : 1;

  return (
    <View
      style={[
        styles.compactWrap,
        { backgroundColor: c.surface },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${what}, ${ownership}, ${age}`}
        onPress={onOpen}
        className="active:opacity-75"
        style={styles.compactMain}
      >
        <View style={styles.avatarWrap}>
          <Avatar name={name} uri={photo} color={avatarColor} ring={c.title} size={40} />
          <View style={[styles.avatarBadge, { backgroundColor: c.accent, borderColor: c.surface }]}>
            <PhIcon name="hand" size={10} color={c.onAccent} />
          </View>
        </View>
        <View style={styles.compactMid}>
          <View style={styles.compactTop}>
            <Txt weight="bold" numberOfLines={nameLines} style={[styles.compactName, { color: c.title }]}>
              {name}
            </Txt>
            <Txt variant="caption" weight="medium" style={[styles.numerals, styles.compactAge, { color: c.text2 }]}>
              {age}
            </Txt>
          </View>
          <View style={styles.compactSub}>
            <View style={[styles.compactKindPill, { backgroundColor: c.accentWeak }]}>
              <PhIcon name={icon} size={11} color={c.title} />
              <Txt variant="caption" weight="bold" numberOfLines={1} style={{ color: c.title, fontSize: 11, lineHeight: 14 }}>
                {primaryWhat}
              </Txt>
            </View>
            {extraKinds > 0 ? (
              <View style={[styles.compactPlus, { backgroundColor: c.surface2 }]}>
                <Txt variant="caption" weight="bold" style={[styles.numerals, { color: c.text2, fontSize: 10.5, lineHeight: 14 }]}>
                  {`+${extraKinds}`}
                </Txt>
              </View>
            ) : null}
          </View>
          {/* Who has it gets its own line: sharing the kind pill's line cut "You are handling it" even at default size. */}
          <Txt variant="caption" weight="semibold" numberOfLines={2} style={[styles.compactOwner, { color: c.title }]}>
            {ownership}
          </Txt>
        </View>
      </Pressable>
      {onCall ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('safety_call_short')} ${name}`}
          onPress={onCall}
          hitSlop={4}
          className="active:opacity-70"
          style={[styles.compactCallBtn, { backgroundColor: c.accentWeak }]}
        >
          <PhIcon name="phone" size={16} color={c.title} />
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  numerals: { fontVariant: ['tabular-nums'] },
  card: {
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 14,
    gap: 10,
  },
  topTap: { gap: 10 },
  topStrip: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  alarmBadges: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  alarmPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderCurve: 'continuous',
    flexShrink: 1,
  },
  alarmPillText: { fontSize: 12, lineHeight: 16 },
  countChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    borderCurve: 'continuous',
    flexShrink: 0,
  },
  ageWrap: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4 },
  ageText: { fontSize: 12, lineHeight: 16 },
  whoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  workerName: { fontSize: 16, lineHeight: 21 },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  actionBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  acceptBtn: { flex: 1.35, minWidth: 140 },
  callBtn: { flex: 1, minWidth: 110 },
  errText: { marginTop: -4 },

  compactWrap: { flexDirection: 'row', alignItems: 'center', paddingRight: 12 },
  compactMain: {
    flex: 1,
    minWidth: 0,
    minHeight: 62,
    paddingLeft: 14,
    paddingRight: 10,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  avatarWrap: { position: 'relative' },
  avatarBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactMid: { flex: 1, minWidth: 0, gap: 4 },
  compactTop: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  compactName: { flex: 1, fontSize: 15, lineHeight: 20 },
  compactAge: { fontSize: 12, lineHeight: 16, flexShrink: 0 },
  compactSub: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 },
  compactKindPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderCurve: 'continuous',
    flexShrink: 0,
  },
  compactPlus: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 5,
    borderCurve: 'continuous',
    flexShrink: 0,
  },
  compactOwner: { flexShrink: 1, fontSize: 12, lineHeight: 16 },
  compactCallBtn: {
    width: TOUCH - 4,
    height: TOUCH - 4,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
