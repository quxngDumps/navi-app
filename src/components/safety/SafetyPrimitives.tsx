// "Command Precision" UI primitives for Navi Safety:
// Authoritative Brand Navy (#10284C) readiness decks, proportional fleet telemetry bar,
// inset 16px cards, crisp Phosphor symbols, zero left/top red accent bars, tabular numerals.
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { SampleDataPill } from '@/components/DemoBanner';
import { Avatar } from '@/components/parts';
import { toast } from '@/components/Toast';
import { Txt } from '@/components/ui';
import type { WearerColor } from '@/lib/wearerIdentity';
import { BRAND_GREEN, TOUCH, useTheme } from '@/theme';
import { EASE_OUT, useReducedMotion } from '@/theme/motion';
import type { PhName } from '@/theme/phosphor';

import { PhIcon } from './PhIcon';
import { SafetyGlyph, SafetySymbolBox, type SymbolTone } from './SafetyChrome';


/** Compact 48dp canvas top bar: wordmark or title, team scope trigger, read-only badge, sample pill, actions. */
export function SafetyTopBar({
  title,
  teamTrigger,
  readOnly,
  right,
  hideSettings,
}: {
  title?: string;
  teamTrigger?: ReactNode;
  readOnly?: boolean;
  right?: ReactNode;
  hideSettings?: boolean;
}) {
  const { t } = useTranslation();
  const { c, isDark } = useTheme();
  return (
    <View style={[styles.topBarShell, { backgroundColor: c.bg }]}>
      <View style={styles.topBar}>
        <View style={styles.topLeft}>
          {title ? (
            <Txt weight="bold" numberOfLines={1} style={[styles.wordmark, { color: c.title }]} accessibilityRole="header">
              {title}
            </Txt>
          ) : (
            <Txt weight="bold" numberOfLines={1} style={[styles.wordmark, { color: c.title }]} accessibilityRole="header">
              Navi<Txt weight="bold" style={{ color: isDark ? BRAND_GREEN.dark : BRAND_GREEN.light }}>Safety</Txt>
            </Txt>
          )}
          {teamTrigger ? <View style={styles.teamSlot}>{teamTrigger}</View> : null}
        </View>
        <View style={styles.topRight}>
          <SampleDataPill />
          {readOnly ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('account_read_only')}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              onPress={() => toast(t('account_read_only'))}
              style={[styles.readOnlyPill, { backgroundColor: c.surface, borderColor: c.border }]}
              className="active:opacity-70"
            >
              <PhIcon name="lock" size={11} color={c.text2} />
              <Txt variant="caption" weight="semibold" style={[styles.readOnlyText, { color: c.text2 }]}>
                {t('safety_read_only_badge')}
              </Txt>
            </Pressable>
          ) : null}
          {right}
          {!hideSettings ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('app_settings')}
              hitSlop={4}
              onPress={() => router.push('/settings')}
              style={[styles.gearBtn, { backgroundColor: c.surface, borderColor: c.border }]}
              className="active:opacity-70"
            >
              <PhIcon name="gear" size={18} color={c.title} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export type KpiCellSpec = {
  key: string;
  icon: PhName;
  value: number | null;
  label: string;
  tone?: 'danger' | 'warn' | 'navy' | 'muted' | 'default';
  onPress: () => void;
};

export type TelemetrySegment = {
  key: string;
  count: number;
  color: string;
  label?: string;
};

/** Calm hairline Shift Readiness Card: shift headline, proportional telemetry bar, and 4 interactive KPI columns. */
export function ShiftReadinessDeck({
  headline,
  checkedAt,
  hasUrgent,
  allClear,
  calmHot,
  barLabel,
  footnote,
  segments,
  cells,
}: {
  headline: string;
  checkedAt?: string;
  hasUrgent?: boolean;
  allClear?: boolean;
  /** Keep the unowned KPI column calm (crimson text/icon only) when EmergencyBand already leads above the deck. */
  calmHot?: boolean;
  /** Accessible summary of the proportional telemetry bar segments. */
  barLabel?: string;
  /** Optional inline note explaining a warning segment not represented in the 4 KPI cells (e.g. overdue check-ins). */
  footnote?: string;
  segments: TelemetrySegment[];
  cells: KpiCellSpec[];
}) {
  const { c } = useTheme();
  const { fontScale, width } = useWindowDimensions();
  const twoByTwo = fontScale > 1.25 || width < 360;
  const nonZero = segments.filter(s => s.count > 0);
  return (
    <View style={[styles.deck, { backgroundColor: c.surface, borderColor: c.border }]}>
      <View style={styles.deckTop}>
        <View style={styles.deckHead}>
          <View style={styles.deckTitleRow}>
            <PhIcon
              name={hasUrgent ? 'siren' : 'shield'}
              fill={!!hasUrgent}
              size={16}
              color={hasUrgent ? c.sosText : allClear ? c.ok : c.title}
            />
            <Txt weight="semibold" numberOfLines={2} style={[styles.deckHeadline, { color: c.title }]}>
              {headline}
            </Txt>
          </View>
          {checkedAt ? (
            <Txt variant="caption" style={[styles.numerals, styles.deckTime, { color: c.text2 }]}>
              {checkedAt}
            </Txt>
          ) : null}
        </View>

        <View
          accessible={!!barLabel}
          accessibilityLabel={barLabel}
          style={[styles.barTrack, { backgroundColor: c.surface2 }]}
        >
          {nonZero.length > 0 ? (
            nonZero.map(seg => (
              <View key={seg.key} style={[styles.barSeg, { flex: seg.count, backgroundColor: seg.color }]} />
            ))
          ) : (
            <View style={[styles.barSeg, { flex: 1, backgroundColor: c.border }]} />
          )}
        </View>

        {nonZero.some(s => s.label) ? (
          <View style={styles.barLegend}>
            {nonZero.map(seg =>
              seg.label ? (
                <View key={seg.key} style={styles.barLegendItem}>
                  <View style={[styles.barLegendDot, { backgroundColor: seg.color }]} />
                  <Txt variant="caption" style={[styles.barLegendText, styles.numerals, { color: c.text2 }]}>
                    {`${seg.label} ${seg.count}`}
                  </Txt>
                </View>
              ) : null,
            )}
          </View>
        ) : null}

        {footnote ? (
          <Txt variant="caption" weight="semibold" style={[styles.deckFootnote, { color: c.warn }]}>
            {footnote}
          </Txt>
        ) : null}
      </View>

      <View style={[styles.deckGrid, { borderTopColor: c.surface2 }, twoByTwo && styles.deckGridWrap]}>
        {cells.map((cell, idx) => {
          const hot = cell.tone === 'danger' && (cell.value ?? 0) > 0;
          const warn = cell.tone === 'warn' && (cell.value ?? 0) > 0;
          const navy = cell.tone === 'navy' && (cell.value ?? 0) > 0;
          const mutedZero = cell.value === 0;
          const display = cell.value === null ? '–' : String(cell.value);
          const numColor = hot ? c.sosText : warn ? c.warn : navy ? c.title : mutedZero || cell.tone === 'muted' ? c.text2 : c.title;
          const lblColor = hot ? c.sosText : navy ? c.title : c.text2;
          const hasLeftBorder = twoByTwo ? idx % 2 === 1 : idx > 0;
          const hasTopBorder = twoByTwo && idx >= 2;
          return (
            <Pressable
              key={cell.key}
              accessibilityRole="button"
              accessibilityLabel={`${cell.label}: ${display}`}
              onPress={cell.onPress}
              className="active:opacity-75"
              style={[
                styles.deckCell,
                twoByTwo && styles.deckCellHalf,
                hasLeftBorder && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.surface2 },
                hasTopBorder && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.surface2 },
              ]}
            >
              <View style={[styles.deckCellTop, mutedZero && styles.deckCellZero]}>
                <PhIcon name={cell.icon} size={14} color={numColor} fill={hot && cell.icon === 'siren'} />
                <Txt weight="bold" style={[styles.deckCellNum, { color: numColor }]} numberOfLines={1}>
                  {display}
                </Txt>
              </View>
              <View style={styles.deckCellLblRow}>
                <Txt
                  variant="caption"
                  weight={hot ? 'semibold' : 'medium'}
                  numberOfLines={2}
                  style={[styles.deckCellLbl, { color: lblColor }]}
                >
                  {cell.label}
                </Txt>
                <PhIcon name="next" size={11} color={lblColor} />
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Unowned emergency command card: inset 16px, crimson surface & full border, zero left/top accent bars. */
export function EmergencyBand({
  alarmIcon = 'siren',
  alarmLabel,
  moreCount = 0,
  onOpenMore,
  age,
  workerName,
  photo,
  avatarColor,
  team,
  zone,
  canAccept,
  accepting,
  error,
  onOpen,
  onAccept,
  onCall,
}: {
  alarmIcon?: PhName;
  alarmLabel: string;
  /** Additional unowned emergencies waiting besides this lead case. */
  moreCount?: number;
  onOpenMore?: () => void;
  age: string;
  workerName: string;
  photo?: string;
  avatarColor?: WearerColor;
  team?: string | null;
  zone?: string | null;
  canAccept: boolean;
  accepting?: boolean;
  error?: string | null;
  onOpen: () => void;
  onAccept?: () => void;
  onCall?: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { fontScale, width } = useWindowDimensions();
  const stackActions = fontScale > 1.3 || width < 340;
  return (
    <View style={[styles.emergencyCard, { backgroundColor: c.sosWeak, borderColor: c.sosBorder }]}>
      {/* The head is a View, not one big pressable: the "+n more" chip is a button of its own and must not sit inside another. */}
      <View style={styles.emergencyHead}>
        <View style={styles.emergencyTopRow}>
          <View style={styles.emergencyBadges}>
            <Pressable accessible={false} onPress={onOpen} style={[styles.alarmBadge, { backgroundColor: c.sosFill }]}>
              <PhIcon name={alarmIcon} fill={alarmIcon === 'siren'} size={13} color={c.deckText} />
              <Txt variant="caption" weight="bold" numberOfLines={1} style={[styles.alarmBadgeText, { color: c.deckText }]}>
                {alarmLabel}
              </Txt>
            </Pressable>
            {moreCount > 0 ? (
              onOpenMore ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('inc_popup_more', { n: moreCount })}
                  hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
                  onPress={onOpenMore}
                  className="active:opacity-75"
                  style={styles.moreCountChip}
                >
                  <Txt variant="caption" weight="bold" style={[styles.numerals, { color: c.sosText, fontSize: 12 }]}>
                    {`+${moreCount}`}
                  </Txt>
                </Pressable>
              ) : (
                <View style={styles.moreCountChip}>
                  <Txt variant="caption" weight="bold" style={[styles.numerals, { color: c.sosText, fontSize: 12 }]}>
                    {`+${moreCount}`}
                  </Txt>
                </View>
              )
            ) : null}
          </View>
          <Pressable accessible={false} onPress={onOpen} style={styles.inlineRow}>
            <Txt variant="caption" weight="bold" style={[styles.numerals, { color: c.sosText }]}>
              {age}
            </Txt>
            <PhIcon name="next" size={15} color={c.sosText} />
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={[workerName, alarmLabel, age, team, zone].filter(Boolean).join(', ')}
          onPress={onOpen}
          className="active:opacity-80"
          style={styles.emergencyWhoRow}
        >
          <Avatar uri={photo} name={workerName} color={avatarColor} ring={c.sosFill} size={42} />
          <View style={styles.flex}>
            <Txt weight="bold" numberOfLines={2} style={[styles.emergencyName, { color: c.title }]}>
              {workerName}
            </Txt>
            {team || zone ? (
              <View style={styles.emergencyMetaRow}>
                {team ? (
                  <View style={styles.inlineRow}>
                    <PhIcon name="users" size={12} color={c.text2} />
                    <Txt variant="caption" numberOfLines={1} style={[styles.emergencyMeta, { color: c.text2 }]}>
                      {team}
                    </Txt>
                  </View>
                ) : null}
                {zone ? (
                  <View style={[styles.inlineRow, styles.flex]}>
                    <PhIcon name="building" size={12} color={c.text2} />
                    <Txt variant="caption" numberOfLines={2} style={[styles.flex, styles.emergencyMeta, { color: c.text2 }]}>
                      {zone}
                    </Txt>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        </Pressable>
      </View>
      {error ? (
        <Txt variant="caption" weight="medium" style={{ color: c.sosText }} accessibilityLiveRegion="polite">
          {error}
        </Txt>
      ) : null}
      <View style={[styles.emergencyActions, stackActions && styles.emergencyActionsStacked]}>
        {canAccept && onAccept ? (
          <SafetyActionBtn
            variant="sos"
            icon="hand"
            label={t('safety_accept_short')}
            busy={accepting}
            onPress={onAccept}
            style={stackActions ? undefined : styles.flex}
          />
        ) : null}
        {onCall ? (
          <SafetyActionBtn
            variant="outline"
            label={t('safety_call_short')}
            icon="phone"
            onPress={onCall}
            style={stackActions ? undefined : canAccept ? styles.callSideBtn : styles.flex}
          />
        ) : null}
      </View>
    </View>
  );
}

const PRESS_IN = { duration: 110, easing: EASE_OUT, reduceMotion: ReduceMotion.System };
const PRESS_OUT = { duration: 140, easing: EASE_OUT, reduceMotion: ReduceMotion.System };
const PRESS_RETENTION = { top: 12, bottom: 12, left: 12, right: 12 };

/** Tactile button: 12px continuous radius, 48dp min height, UI-thread press-in scale (0.97) with zero React re-renders. */
export function SafetyActionBtn({
  variant = 'primary',
  label,
  icon,
  busy,
  disabled,
  onPress,
  style,
  accessibilityLabel,
}: {
  variant?: 'primary' | 'sos' | 'outline' | 'white' | 'whiteOutline' | 'dangerSoft';
  label: string;
  /** When the visible label is not enough on its own ("Gọi" next to a name). */
  accessibilityLabel?: string;
  icon?: PhName;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const pressed = useSharedValue(0);
  const isMutedDisabled = !!disabled && !busy && (variant === 'primary' || variant === 'sos');
  const bg = isMutedDisabled
    ? c.surface2
    : variant === 'sos' ? c.sosFill
    : variant === 'dangerSoft' ? c.sosWeak
    : variant === 'primary' ? c.accent
    : variant === 'white' ? c.deckText
    : variant === 'whiteOutline' ? 'rgba(255,255,255,0.16)'
    : c.surface;
  const fg = isMutedDisabled
    ? c.text2
    : variant === 'sos' ? c.deckText
    : variant === 'dangerSoft' ? c.sosText
    : variant === 'primary' ? c.onAccent
    : variant === 'white' ? c.sosFill
    : variant === 'whiteOutline' ? c.deckText
    : c.title;
  // A tonal fill alone is 1.1:1 against the page, so a button that is not solid carries an edge that clears 3:1: the strong
  // border for the neutral one, the alarm red for the soft red one. The white button on a red card keeps its light ring.
  const borderColor = isMutedDisabled
    ? c.border
    : variant === 'whiteOutline' ? 'rgba(255,255,255,0.55)'
    : variant === 'outline' ? c.borderStrong
    : variant === 'dangerSoft' ? c.sosFill
    : 'transparent';
  const bordered = isMutedDisabled || variant === 'whiteOutline' || variant === 'outline' || variant === 'dangerSoft';

  const animStyle = useAnimatedStyle(() => {
    const p = pressed.get();
    return {
      opacity: 1 - p * 0.12,
      transform: reduced ? [] : [{ scale: 1 - p * 0.03 }],
    };
  });

  return (
    <Animated.View style={[animStyle, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: disabled || busy, busy }}
        disabled={disabled || busy}
        pressRetentionOffset={PRESS_RETENTION}
        onPress={onPress}
        onPressIn={() => { pressed.set(withTiming(1, PRESS_IN)); }}
        onPressOut={() => { pressed.set(withTiming(0, PRESS_OUT)); }}
        style={[
          styles.actionBtn,
          { backgroundColor: bg, borderColor, borderWidth: bordered ? 1 : 0 },
          busy ? { opacity: 0.7 } : disabled ? { opacity: isMutedDisabled ? 0.85 : 0.55 } : null,
        ]}
      >
        {busy ? (
          <ActivityIndicator size="small" color={fg} />
        ) : icon ? (
          <PhIcon name={icon} size={16} color={fg} />
        ) : null}
        {/* One line always: a label that wraps ("Chỉ đường") looks broken in a row of buttons, so it shrinks a little instead. */}
        <Txt weight="semibold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.actionBtnText, { color: fg }]}>
          {label}
        </Txt>
      </Pressable>
    </Animated.View>
  );
}

export type WorkerDotTone = 'danger' | 'progress' | 'warn' | 'offline' | 'ok';

function defaultStatusIcon(tone: WorkerDotTone): PhName {
  if (tone === 'danger') return 'siren';
  if (tone === 'progress') return 'hand';
  if (tone === 'warn') return 'batteryLow';
  if (tone === 'offline') return 'offline';
  return 'check';
}

function toneToSymbolTone(tone: WorkerDotTone): SymbolTone {
  if (tone === 'danger') return 'danger';
  if (tone === 'progress') return 'navy';
  if (tone === 'warn') return 'warn';
  // Calm rows stay neutral: a green tile beside a crimson one makes two competing statuses.
  return 'neutral';
}

/** Worker row supporting both Avatar-led 2-line triage mode (inlineMeta) and directory mode inside 16px-inset cards. */
export function SafetyWorkerRow({
  name,
  team,
  statusTag,
  statusIcon,
  dotTone,
  battery,
  ago,
  avatar,
  inlineMeta,
  first,
  trailing,
  onPress,
  onCall,
  callLabel,
  accessibilityLabel,
}: {
  name: string;
  team?: string | null;
  statusTag?: string | null;
  statusIcon?: PhName;
  dotTone: WorkerDotTone;
  battery: number | null;
  ago: string;
  avatar?: { uri?: string; color?: WearerColor; ring?: string };
  /** 2-line people-first triage layout: Name + Team on line 1, Issue + time on line 2 (no cramped right battery/time column). */
  inlineMeta?: boolean;
  first?: boolean;
  trailing?: ReactNode;
  onPress: () => void;
  onCall?: () => void;
  callLabel?: string;
  accessibilityLabel?: string;
}) {
  const { c } = useTheme();
  const sym = statusIcon ?? defaultStatusIcon(dotTone);
  const symTone = toneToSymbolTone(dotTone);
  const tagColor =
    dotTone === 'danger' ? c.sosText
    : dotTone === 'progress' ? c.title
    : dotTone === 'warn' ? c.warn
    : c.text2;
  const badgeBg =
    dotTone === 'danger' ? c.sosFill
    : dotTone === 'progress' ? c.accent
    : dotTone === 'warn' ? c.warm
    : dotTone === 'offline' ? c.text2
    : c.ok;
  const lowBat = battery !== null && battery < 20;
  const batColor = lowBat ? c.warn : dotTone === 'offline' ? c.text2 : c.text;
  const batIcon: PhName = lowBat ? 'batteryLow' : battery !== null && battery < 50 ? 'batteryMedium' : 'batteryFull';
  const showInlineBat = !inlineMeta || lowBat;

  return (
    <View
      style={[
        styles.workerRowWrap,
        { backgroundColor: c.surface },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? [name, team, statusTag, showInlineBat && battery !== null ? `${battery}%` : null, ago].filter(Boolean).join(', ')}
        onPress={onPress}
        style={styles.workerRowMain}
        className="active:opacity-75"
      >
        {avatar ? (
          <View style={styles.avatarWrap}>
            <Avatar uri={avatar.uri} name={name} color={avatar.color} ring={avatar.ring} size={40} />
            {dotTone !== 'ok' ? (
              <View style={[styles.avatarBadge, { backgroundColor: badgeBg, borderColor: c.surface }]}>
                <PhIcon name={sym} size={10} color={c.deckText} fill={dotTone === 'danger' && sym === 'siren'} />
              </View>
            ) : null}
          </View>
        ) : (
          <SafetySymbolBox icon={sym} tone={symTone} size={34} fill={dotTone === 'danger' && sym === 'siren'} />
        )}
        {inlineMeta ? (
          <View style={styles.workerText}>
            <View style={styles.workerTopLine}>
              <Txt
                weight="semibold"
                numberOfLines={1}
                style={[styles.workerName, styles.workerNameShrink, { color: dotTone === 'offline' ? c.text2 : c.title }]}
              >
                {name}
              </Txt>
              {team ? (
                <Txt variant="caption" numberOfLines={1} style={[styles.workerTeamInline, { color: c.text2 }]}>
                  {team}
                </Txt>
              ) : null}
            </View>
            <Txt variant="caption" numberOfLines={2} style={[styles.workerIssueLine, styles.numerals, { color: c.text2 }]}>
              {statusTag ? (
                <Txt
                  variant="caption"
                  weight={dotTone === 'danger' || dotTone === 'warn' ? 'semibold' : 'medium'}
                  style={[styles.workerIssueLine, { color: tagColor }]}
                >
                  {statusTag}
                </Txt>
              ) : null}
              {statusTag && ago ? ', ' : ''}
              {ago}
            </Txt>
          </View>
        ) : (
          <>
            <View style={styles.workerText}>
              <Txt
                weight="semibold"
                numberOfLines={1}
                style={[styles.workerName, { color: dotTone === 'offline' ? c.text2 : c.title }]}
              >
                {name}
              </Txt>
              {team || statusTag ? (
                <View style={styles.workerMetaLine}>
                  {team ? (
                    <Txt variant="caption" numberOfLines={1} style={[styles.workerTeam, { color: c.text2 }]}>
                      {team}
                    </Txt>
                  ) : null}
                  {team && statusTag ? <Txt variant="caption" style={{ color: c.borderStrong }}>, </Txt> : null}
                  {statusTag ? (
                    <Txt
                      variant="caption"
                      weight={dotTone === 'danger' || dotTone === 'warn' ? 'semibold' : 'medium'}
                      numberOfLines={1}
                      style={[styles.workerStatus, { color: tagColor }]}
                    >
                      {statusTag}
                    </Txt>
                  ) : null}
                </View>
              ) : null}
            </View>
            <View style={styles.workerRight}>
              <View style={styles.batInline}>
                <PhIcon name={batIcon} size={13} color={batColor} />
                <Txt variant="caption" weight="semibold" style={[styles.numerals, styles.workerBat, { color: batColor }]}>
                  {battery !== null ? `${battery}%` : '–'}
                </Txt>
              </View>
              <Txt variant="caption" style={[styles.numerals, styles.workerAgo, { color: c.text2 }]}>
                {ago}
              </Txt>
            </View>
          </>
        )}
      </Pressable>
      {trailing ? (
        <View style={styles.workerTrailing}>{trailing}</View>
      ) : onCall ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={callLabel ?? name}
          onPress={onCall}
          hitSlop={4}
          style={[styles.callIconBtn, { backgroundColor: c.accentWeak }]}
          className="active:opacity-70"
        >
          <PhIcon name="phone" size={16} color={c.title} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Sentence-case section header aligned cleanly to the 16px card grid. */
export function SectionHeader({ label, right }: { icon?: PhName; label: string; right?: string }) {
  const { c } = useTheme();
  return (
    <View style={styles.sectionHead}>
      <Txt variant="caption" weight="semibold" accessibilityRole="header" style={[styles.sectionLbl, { color: c.text2 }]}>
        {label}
      </Txt>
      {right ? (
        <Txt variant="caption" style={[styles.numerals, styles.sectionMeta, { color: c.text2 }]}>
          {right}
        </Txt>
      ) : null}
    </View>
  );
}

/** Inset 14px-radius Manager HSE 7-day digest card. */
export function ManagerHseStrip({
  acceptText,
  falsePct,
  onPress,
}: {
  acceptText: string;
  falsePct: number | null;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const parts = [
    t('safety_hse_bar'),
    t('safety_hse_accept', { time: acceptText }),
    falsePct !== null ? t('safety_hse_false', { pct: falsePct }) : null,
  ].filter(Boolean);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${parts.join(', ')}. ${t('safety_hse_report')}`}
      onPress={onPress}
      className="active:opacity-75"
      style={[
        styles.hseCard,
        { backgroundColor: c.surface, borderColor: c.border },
      ]}
    >
      <SafetyGlyph icon="pulse" width={26} size={20} />
      <Txt variant="caption" weight="medium" numberOfLines={1} style={[styles.hseText, styles.numerals, { color: c.text }]}>
        {parts.join(', ')}
      </Txt>
      <View style={styles.hseLink}>
        <Txt variant="caption" weight="semibold" style={{ color: c.title }}>
          {t('safety_hse_report')}
        </Txt>
        <PhIcon name="next" size={14} color={c.title} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  numerals: { fontVariant: ['tabular-nums'] },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  topBarShell: { width: '100%' },
  topBar: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  topLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  wordmark: { fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  teamSlot: { flexShrink: 1, minWidth: 0 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  readOnlyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderCurve: 'continuous',
  },
  readOnlyText: { fontSize: 11, lineHeight: 14 },
  gearBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },

  deck: {
    marginHorizontal: 16,
    borderRadius: 16,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  deckTop: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 11,
    gap: 9,
  },
  deckHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  deckTitleRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 7 },
  deckHeadline: { flex: 1, fontSize: 14, lineHeight: 18 },
  deckTime: { fontSize: 12, lineHeight: 16, flexShrink: 0 },
  deckFootnote: { fontSize: 12, lineHeight: 16 },
  barTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    flexDirection: 'row',
    gap: 1.5,
  },
  barSeg: { height: '100%', borderRadius: 3 },
  barLegend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4, alignItems: 'center' },
  barLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  barLegendDot: { width: 7, height: 7, borderRadius: 3.5 },
  barLegendText: { fontSize: 11.5, lineHeight: 15 },
  deckGrid: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  deckGridWrap: { flexWrap: 'wrap' },
  deckCell: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH + 8,
    paddingHorizontal: 9,
    paddingVertical: 10,
    justifyContent: 'flex-start',
    gap: 4,
  },
  deckCellHalf: { flex: 0, width: '50%' },
  deckCellTop: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  deckCellZero: { opacity: 0.58 },
  deckCellNum: { fontSize: 17, lineHeight: 20, fontVariant: ['tabular-nums'] },
  deckCellLblRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  deckCellLbl: { fontSize: 11, lineHeight: 14, flexShrink: 1 },


  emergencyCard: {
    marginHorizontal: 16,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1.5,
    padding: 14,
    gap: 12,
  },
  emergencyHead: { gap: 10 },
  emergencyTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  emergencyBadges: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  alarmBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderCurve: 'continuous',
    flexShrink: 1,
  },
  moreCountChip: {
    minHeight: 28,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(200,16,46,0.12)',
    justifyContent: 'center',
  },
  alarmBadgeText: { fontSize: 12, lineHeight: 16 },
  emergencyWhoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  emergencyName: { fontSize: 17, lineHeight: 22 },
  emergencyMetaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 2 },
  emergencyMeta: { fontSize: 12.5, lineHeight: 16 },
  emergencyActions: { flexDirection: 'row', gap: 10 },
  emergencyActionsStacked: { flexDirection: 'column' },
  // Applied to the wrapper around the button: width only, never padding (padding would shrink the button inside it).
  callSideBtn: { minWidth: 96 },

  actionBtn: {
    minHeight: TOUCH,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  actionBtnText: { fontSize: 14, lineHeight: 18, flexShrink: 1, textAlign: 'center' },

  workerRowWrap: { flexDirection: 'row', alignItems: 'center', paddingRight: 12 },
  workerRowMain: {
    flex: 1,
    minWidth: 0,
    minHeight: 58,
    paddingLeft: 14,
    paddingRight: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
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
  workerText: { flex: 1, minWidth: 0, gap: 2 },
  workerTopLine: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  workerName: { fontSize: 15, lineHeight: 20 },
  workerNameShrink: { flexShrink: 1 },
  workerTeamInline: { fontSize: 12, lineHeight: 16, flexShrink: 1 },
  workerIssueLine: { fontSize: 12.5, lineHeight: 17 },
  workerMetaLine: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  workerTeam: { fontSize: 12.5, lineHeight: 16, flexShrink: 1 },
  workerStatus: { fontSize: 12.5, lineHeight: 16, flexShrink: 1 },
  workerRight: { alignItems: 'flex-end', flexShrink: 0, gap: 2 },
  batInline: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  workerBat: { fontSize: 13, lineHeight: 17 },
  workerAgo: { fontSize: 11.5, lineHeight: 15 },
  workerTrailing: { paddingLeft: 4 },
  callIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },

  sectionHead: {
    paddingHorizontal: 18,
    paddingTop: 2,
    paddingBottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionLbl: { fontSize: 12.5, lineHeight: 17 },
  sectionMeta: { fontSize: 11.5, lineHeight: 15 },

  hseCard: {
    marginHorizontal: 16,
    minHeight: 50,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  hseText: { flex: 1, fontSize: 12.5, lineHeight: 17 },
  hseLink: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});
