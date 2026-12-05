// Unified "Command Precision" architectural primitives for Navi Safety.
// Enforces one consistent 16px horizontal grid, 16px continuous cards, crisp Phosphor symbols,
// hairline dividers, and tactile stack headers without DemoBanner or negative-margin edge gaps.
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScreenViewport } from '@/components/ScreenViewport';
import { Txt } from '@/components/ui';
import { hapticSelection } from '@/platform/haptics';
import { TOUCH, useTheme } from '@/theme';
import type { PhName } from '@/theme/phosphor';

import { PhIcon } from './PhIcon';


/** Standardized 16px-grid Navi Safety screen scaffold with sticky header and safely padded footer. */
export function SafetyScreen({
  header,
  footer,
  refreshing,
  onRefresh,
  noTopInset,
  noBottomInset,
  keyboardAvoiding,
  scroll = true,
  contentStyle,
  children,
}: {
  header?: ReactNode;
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  noTopInset?: boolean;
  noBottomInset?: boolean;
  keyboardAvoiding?: boolean;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { c, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const threeButtonNav = Platform.OS === 'android' && !noBottomInset && insets.bottom >= 36;
  const bottomPad = noBottomInset ? 12 : insets.bottom + 12;

  const body = (
    <>
      {scroll ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.scrollContent, !footer && { paddingBottom: bottomPad + 16 }, contentStyle]}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          automaticallyAdjustsScrollIndicatorInsets={false}
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} colors={[c.accent]} tintColor={c.accent} /> : undefined}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.nonScrollBody, !footer && { paddingBottom: noBottomInset ? 0 : insets.bottom }, contentStyle]}>
          {children}
        </View>
      )}
      {footer ? (
        <View>
          <View style={[styles.footerBar, { backgroundColor: c.surface, borderTopColor: c.border, paddingBottom: threeButtonNav ? 12 : bottomPad }]}>
            <View style={styles.footerInner}>{footer}</View>
          </View>
          {threeButtonNav ? (
            <View style={{ height: insets.bottom, backgroundColor: c.bg, }} />
          ) : null}
        </View>
      ) : null}
    </>
  );

  return (
    <ScreenViewport backgroundColor={c.bg} noTopInset={noTopInset} noBottomInset noBottomInsetIOS>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {header ? <View style={[styles.headerShell, { backgroundColor: c.bg }]}>{header}</View> : null}
      {keyboardAvoiding && Platform.OS === 'ios' ? (
        <KeyboardAvoidingView style={styles.flex} behavior="padding">
          {body}
        </KeyboardAvoidingView>
      ) : (
        body
      )}
    </ScreenViewport>
  );
}

/** Crisp stack header with tactile 40dp Back surface, left-aligned title + optional worker subtitle, and trailing slot. */
export function SafetyStackHeader({
  title,
  subtitle,
  right,
  onBack,
  tone = 'canvas',
}: {
  title: string;
  subtitle?: string | null;
  right?: ReactNode;
  onBack?: () => void;
  tone?: 'canvas' | 'danger';
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const danger = tone === 'danger';
  const titleColor = danger ? c.deckText : c.title;
  const subColor = danger ? 'rgba(255,255,255,0.86)' : c.text2;

  return (
    <View style={[styles.stackHeader, { backgroundColor: danger ? c.sosFill : c.bg }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('back')}
        hitSlop={8}
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        className="active:opacity-60"
        style={[
          styles.backBtn,
          danger
            ? { backgroundColor: 'rgba(0,0,0,0.2)', borderColor: 'rgba(255,255,255,0.24)' }
            : { backgroundColor: 'transparent', borderColor: 'transparent', marginLeft: -8 },
        ]}
      >
        <PhIcon name="back" size={danger ? 18 : 22} color={titleColor} />
      </Pressable>
      <View style={styles.headerText}>
        <Txt weight="bold" numberOfLines={1} accessibilityRole="header" style={[styles.headerTitle, { color: titleColor }]}>
          {title}
        </Txt>
        {subtitle ? (
          <Txt variant="caption" numberOfLines={1} style={[styles.headerSub, { color: subColor }]}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {right ? <View style={styles.headerRight}>{right}</View> : null}
    </View>
  );
}

/** 16px-radius continuous white card with 1px cool-slate hairline border. */
export function SafetyCard({
  children,
  padding,
  style,
}: {
  children: ReactNode;
  padding?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: c.surface, borderColor: c.border },
        padding !== undefined ? { padding } : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export type SegmentedOption<V extends string> = {
  value: V;
  label: string;
  icon?: PhName;
  badge?: number;
  hot?: boolean;
  accessibilityLabel?: string;
};

/** Precision 42dp segmented mode switcher inside a cool-slate track. */
export function SafetySegmented<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: V;
  options: SegmentedOption<V>[];
  onChange: (v: V) => void;
}) {
  const { c } = useTheme();
  return (
    <View style={[styles.segTrack, { backgroundColor: c.surface2 }]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map(opt => {
        const active = opt.value === value;
        const hot = !!opt.hot && !active;
        const fg = active ? c.title : hot ? c.sosText : c.text2;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="radio"
            accessibilityLabel={opt.accessibilityLabel ?? opt.label}
            accessibilityState={{ checked: active }}
            onPress={() => {
              if (!active) {
                hapticSelection();
                onChange(opt.value);
              }
            }}
            className="active:opacity-80"
            style={[
              styles.segBtn,
              active && [styles.segBtnActive, { backgroundColor: c.surface, borderColor: c.border, shadowColor: c.shadow }],
            ]}
          >
            {opt.icon ? (
              <PhIcon name={opt.icon} size={15} color={fg} fill={hot && opt.icon === 'siren'} />
            ) : null}
            <Txt
              variant="caption"
              weight={active || hot ? 'bold' : 'semibold'}
              numberOfLines={1}
              style={[styles.segText, { color: fg }]}
            >
              {opt.label}
            </Txt>
            {typeof opt.badge === 'number' && opt.badge > 0 ? (
              <View style={[styles.segBadge, { backgroundColor: hot ? c.sosFill : active ? c.accentWeak : c.surface }]}>
                <Txt
                  variant="caption"
                  weight="bold"
                  style={[styles.segBadgeText, { color: hot ? c.deckText : c.title }]}
                >
                  {opt.badge > 99 ? '99+' : opt.badge}
                </Txt>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export type SymbolTone = 'neutral' | 'navy' | 'danger' | 'warn' | 'ok';

/** Crisp 10px-radius tonal icon container with Phosphor glyph (no cartoonish large icon bubbles). */
export function SafetySymbolBox({
  icon,
  tone = 'neutral',
  size = 34,
  iconSize,
  fill,
}: {
  icon: PhName;
  tone?: SymbolTone;
  size?: number;
  iconSize?: number;
  fill?: boolean;
}) {
  const { c } = useTheme();
  const bg =
    tone === 'navy' ? c.accentWeak
    : tone === 'danger' ? c.sosWeak
    : tone === 'warn' ? c.warmWeak
    : tone === 'ok' ? c.safeWeak
    : c.surface2;
  const fg =
    tone === 'navy' ? c.title
    : tone === 'danger' ? c.sosText
    : tone === 'warn' ? c.warn
    : tone === 'ok' ? c.ok
    : c.text2;

  return (
    <View
      accessible={false}
      style={[
        styles.symBox,
        {
          width: size,
          height: size,
          borderRadius: Math.max(8, Math.round(size * 0.28)),
          backgroundColor: bg,
        },
      ]}
    >
      <PhIcon name={icon} size={iconSize ?? Math.round(size * 0.52)} color={fg} fill={fill} />
    </View>
  );
}

/**
 * The icon of a repeated list row: a plain glyph, no tile. A tinted tile on every row of a list reads as decoration, so the
 * tile (SafetySymbolBox) is kept for a state that needs noticing (warning, urgent) and for one hero icon per screen.
 */
export function SafetyGlyph({ icon, tone = 'neutral', size = 22, width = 28, fill }: { icon: PhName; tone?: SymbolTone; size?: number; width?: number; fill?: boolean }) {
  const { c } = useTheme();
  const fg = tone === 'navy' ? c.title : tone === 'warn' ? c.warn : tone === 'ok' ? c.ok : tone === 'danger' ? c.sosText : c.text2;
  return (
    <View accessible={false} style={{ width, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <PhIcon name={icon} size={size} color={fg} fill={fill} />
    </View>
  );
}

/** Hairline-separated list row inside a SafetyCard. */
export function SafetyListRow({
  icon,
  tone = 'navy',
  title,
  detail,
  value,
  badge,
  first,
  right,
  disabled,
  titleLines = 1,
  accessibilityLabel,
  onPress,
}: {
  icon?: PhName;
  tone?: SymbolTone;
  title: string;
  detail?: string | null;
  value?: string | null;
  badge?: string | null;
  first?: boolean;
  right?: ReactNode;
  disabled?: boolean;
  titleLines?: number;
  accessibilityLabel?: string;
  onPress?: () => void;
}) {
  const { c } = useTheme();
  const content = (
    <View style={[styles.listRow]}>
      {/* Only a row that signals something (danger, warning) gets a tinted tile; a row of plain navigation is just an icon, so a list does not read as a column of identical coloured squares. */}
      {icon ? (tone === 'danger' || tone === 'warn' ? <SafetySymbolBox icon={icon} tone={tone} size={34} /> : (
        <View accessible={false} style={styles.rowIconCol}><PhIcon name={icon} size={21} color={c.text2} /></View>
      )) : null}
      <View style={styles.listRowText}>
        <Txt weight="semibold" numberOfLines={titleLines} style={[styles.listRowTitle, { color: c.title }]}>
          {title}
        </Txt>
        {detail ? (
          <Txt variant="caption" numberOfLines={2} style={[styles.listRowDetail, { color: c.text2 }]}>
            {detail}
          </Txt>
        ) : null}
      </View>
      {badge ? (
        <View style={[styles.rowBadge, { backgroundColor: c.accentWeak }]}>
          <Txt variant="caption" weight="bold" style={{ color: c.title, fontSize: 12 }}>
            {badge}
          </Txt>
        </View>
      ) : null}
      {value ? (
        <Txt variant="caption" weight="semibold" numberOfLines={1} style={[styles.rowVal, { color: c.text2 }]}>
          {value}
        </Txt>
      ) : null}
      {right !== undefined ? right : onPress ? <PhIcon name="next" size={16} color={c.text2} /> : null}
    </View>
  );

  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [title, detail, badge, value].filter(Boolean).join(', ')}
      accessibilityState={disabled ? { disabled: true } : undefined}
      disabled={disabled}
      onPress={onPress}
      className="active:opacity-75"
    >
      {content}
    </Pressable>
  );
}

/** Sentence-case section label aligned to the 16px card grid. */
export function SafetySectionLabel({
  label,
  right,
}: {
  icon?: PhName;
  label: string;
  right?: string;
}) {
  const { c } = useTheme();
  return (
    <View style={styles.sectionLabelRow}>
      <Txt variant="caption" weight="semibold" accessibilityRole="header" style={[styles.sectionLabelText, { color: c.text2 }]}>
        {label}
      </Txt>
      {right ? (
        <Txt variant="caption" style={[styles.numerals, styles.sectionRightText, { color: c.text2 }]}>
          {right}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  numerals: { fontVariant: ['tabular-nums'] },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerShell: { width: '100%', maxWidth: 760, alignSelf: 'center' },
  scrollContent: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 14,
  },
  nonScrollBody: { flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center' },
  footerBar: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  footerInner: { width: '100%', maxWidth: 760, alignSelf: 'center' },

  stackHeader: {
    minHeight: 54,
    paddingHorizontal: 16,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backBtn: {
    // 48 dp: the commitment in PRODUCT.md for every touch target.
    width: 48,
    height: 48,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1, minWidth: 0, gap: 1 },
  headerTitle: { fontSize: 17, lineHeight: 22 },
  headerSub: { fontSize: 12.5, lineHeight: 16 },
  headerRight: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },

  card: {
    borderRadius: 16,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },

  segTrack: {
    borderRadius: 12,
    borderCurve: 'continuous',
    padding: 3,
    flexDirection: 'row',
    gap: 3,
  },
  segBtn: {
    flex: 1,
    minHeight: TOUCH,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 9,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  segBtnActive: {
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 1,
  },
  segText: { fontSize: 13, lineHeight: 17, fontVariant: ['tabular-nums'], flexShrink: 1 },
  segBadge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBadgeText: { fontSize: 11, lineHeight: 14, fontVariant: ['tabular-nums'] },

  symBox: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },

  listRow: {
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowIconCol: { width: 34, alignItems: 'center', justifyContent: 'center' },
  listRowText: { flex: 1, minWidth: 0, gap: 2 },
  listRowTitle: { fontSize: 14.5, lineHeight: 19 },
  listRowDetail: { fontSize: 12.5, lineHeight: 17 },
  rowBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderCurve: 'continuous' },
  rowVal: { fontSize: 13, lineHeight: 17, maxWidth: '38%', textAlign: 'right' },

  sectionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 2,
    marginBottom: 8,
  },
  sectionLabelText: { fontSize: 12.5, lineHeight: 17 },
  sectionRightText: { fontSize: 12, lineHeight: 16 },
});
