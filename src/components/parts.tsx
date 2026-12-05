// Screen-level pieces in the NaviCare design (NativeWind classes): scaffold, top bar with centred title, avatars and the watch switcher,
// list rows, switches, navy pill tabs, stat tiles, and the "Đang gửi… / Đã lưu / Cập nhật 2 giờ trước" line.
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { memo, useState, type ComponentProps, type ReactNode } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, View, type ImageSourcePropType, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Chip as PaperChip, Switch } from 'react-native-paper';

import { isSafetyVariant } from '@/config/variant';
import { cn } from '@/lib/cn';
import { ago } from '@/lib/format';
import { freshness, POSITION_FRESH_MS } from '@/lib/freshness';
import { avatarForeground, type WearerColor } from '@/lib/wearerIdentity';
import { useDeadlineNow } from '@/hooks/useIncidents';
import { hapticSelection } from '@/platform/haptics';
import { font, fontStyle, TOUCH, useTheme } from '@/theme';
import type { PhName } from '@/theme/phosphor';

import { DemoBanner } from './DemoBanner';
import { SafetyGlyph } from './safety/SafetyChrome';
import { ScreenViewport } from './ScreenViewport';
import { Card, Txt, useToneColors, type Tone } from './ui';

export type MaterialCommunityIconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
export type MaterialIconName = ComponentProps<typeof MaterialIcons>['name'];
export type IconName = MaterialCommunityIconName | MaterialIconName;

const MATERIAL_MAP: Partial<Record<string, ComponentProps<typeof MaterialIcons>['name']>> = {
  'phone': 'call',
  'phone-outline': 'phone',
  'phone-outgoing': 'phone-forwarded',
  'alarm-light-outline': 'crisis-alert',
  'alert': 'warning',
  'alert-outline': 'warning-amber',
  'access-point': 'wifi',
  'access-point-off': 'portable-wifi-off',
  'calendar-check': 'event-available',
  'battery-alert-variant-outline': 'battery-alert',
  'battery-heart-outline': 'battery-charging-full',
  'battery-medium': 'battery-std',
  'crosshairs-gps': 'my-location',
  'map-marker': 'location-on',
  'map-marker-outline': 'location-on',
  'motion-sensor': 'sensors',
  'motion-sensor-off': 'sensors-off',
  'shield-alert-outline': 'shield',
  'shield-check': 'verified-user',
  'shield-check-outline': 'shield',
  'shield-home-outline': 'shield',
  'shield-account': 'admin-panel-settings',
  'shield-account-outline': 'admin-panel-settings',
  'account-group-outline': 'group',
  'account-multiple-outline': 'group',
  'account-outline': 'person',
  'account-circle-outline': 'account-circle',
  'account-edit-outline': 'manage-accounts',
  'bell': 'notifications',
  'bell-outline': 'notifications-none',
  'clipboard-text-outline': 'assignment',
  'clock-outline': 'schedule',
  'cog-outline': 'settings',
  'arrow-right': 'arrow-forward',
  'arrow-left': 'arrow-back',
  'chevron-right': 'chevron-right',
  'chevron-left': 'chevron-left',
  'chevron-down': 'keyboard-arrow-down',
  'check': 'check',
  'check-circle': 'check-circle',
  'home': 'home',
  'home-outline': 'home',
  'refresh': 'refresh',
  'restart': 'restart-alt',
  'walk': 'directions-walk',
  'run': 'directions-run',
  'history': 'history',
  'flash': 'bolt',
  'flash-outline': 'bolt',
};

export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color?: string }) {
  const { c } = useTheme();
  const iconColor = color ?? c.title;
  const mapped = MATERIAL_MAP[name];
  if (mapped) {
    return <MaterialIcons name={mapped} size={size} color={iconColor} accessible={false} importantForAccessibility="no" />;
  }
  // Check if it directly matches a MaterialIcons glyph name
  if ((MaterialIcons as any)?.glyphMap && name in (MaterialIcons as any).glyphMap) {
    return <MaterialIcons name={name as MaterialIconName} size={size} color={iconColor} accessible={false} importantForAccessibility="no" />;
  }
  return <MaterialCommunityIcons name={name as MaterialCommunityIconName} size={size} color={iconColor} accessible={false} importantForAccessibility="no" />;
}

export function Screen({
  children,
  refreshing,
  onRefresh,
  header,
  noTopInset,
  noBottomInset,
  contentClassName,
  hideDemoBanner,
  footer,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  header?: ReactNode;
  noTopInset?: boolean;
  noBottomInset?: boolean;
  contentClassName?: string;
  hideDemoBanner?: boolean;
  /** Pinned below the scrolling content (a sticky action bar). */
  footer?: ReactNode;
}) {
  const { c, isDark } = useTheme();
  return (
    <ScreenViewport backgroundColor={c.bg} noTopInset={noTopInset} noBottomInset={noBottomInset}>
      {/* A screen opened from NaviCare Smart can leave light status-bar icons behind; set them for this background. */}
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {header ? (
        <View className="w-full max-w-[760px] self-center px-5 pb-3 pt-2">
          {header}
        </View>
      ) : null}
      <ScrollView
      style={{ flex: 1 }}
      className="bg-bg"
      contentContainerClassName={cn('w-full max-w-[760px] gap-5 self-center px-5', contentClassName)}
      contentContainerStyle={{ paddingTop: header ? 4 : 8, paddingBottom: 32 }}
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustContentInsets={false}
      automaticallyAdjustsScrollIndicatorInsets={false}
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} colors={[c.accent]} tintColor={c.accent} /> : undefined}
      keyboardShouldPersistTaps="handled"
    >
      {!hideDemoBanner ? <DemoBanner /> : null}
      {children}
      </ScrollView>
      {footer}
    </ScreenViewport>
  );
}

/** Stack screen header from the design: back chevron, centred title, optional action on the right. */
export function TopBar({ title, right, onBack }: { title: string; right?: ReactNode; onBack?: () => void }) {
  const { t } = useTranslation();
  return (
    <View className="-mx-2 min-h-touch flex-row items-center">
      <Pressable
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        accessibilityRole="button"
        accessibilityLabel={t('back')}
        className="h-touch w-touch items-center justify-center"
        hitSlop={6}
      >
        <Icon name="chevron-left" size={30} />
      </Pressable>
      <Txt variant="h3" className="flex-1 text-center text-[20px]" accessibilityRole="header" numberOfLines={1}>
        {title}
      </Txt>
      <View className="h-touch w-touch items-center justify-center">{right}</View>
    </View>
  );
}

/** Large left-aligned title for tab screens. */
export function PageTitle({ children, badge, right }: { children: string; badge?: ReactNode; right?: ReactNode }) {
  return (
    <View className="min-h-touch flex-row items-center gap-3">
      <View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-2">
        <Txt variant="h1" accessibilityRole="header">
          {children}
        </Txt>
        {badge}
      </View>
      {right}
    </View>
  );
}

export function SectionTitle({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View className="mt-2.5 min-h-8 flex-row items-center gap-3">
      <Txt variant="h3" className="flex-1 text-[20px]" accessibilityRole="header">
        {children}
      </Txt>
      {right}
    </View>
  );
}

/** Round photo, or the first letter on a soft navy circle. */
export const Avatar = memo(function Avatar({ uri, name, size = 56, ring, color }: { uri?: string | ImageSourcePropType; name: string; size?: number; ring?: string; color?: WearerColor }) {
  const { c } = useTheme();
  const [failedUri, setFailedUri] = useState<string | ImageSourcePropType | undefined>(undefined);
  const s = { width: size, height: size, borderRadius: size / 2 };
  const source = uri && failedUri !== uri ? (typeof uri === 'string' ? { uri } : uri) : undefined;
  return (
    <View className="items-center justify-center overflow-hidden bg-accent-weak" style={[s, color ? { backgroundColor: c[color] } : null, ring ? { borderWidth: 3, borderColor: ring } : null]} accessible={false}>
      {source ? (
        <Image source={source} className="h-full w-full" onError={() => setFailedUri(uri)} />
      ) : (
        <Txt weight="bold" allowFontScaling={false} className="text-accent" style={{ fontSize: size * 0.4, lineHeight: size * 0.5, ...(color ? { color: avatarForeground(c[color]) } : {}) }}>
          {(name.trim()[0] ?? '?').toUpperCase()}
        </Txt>
      )}
    </View>
  );
});

export function IdentityDot({ color }: { color: WearerColor }) {
  const { c } = useTheme();
  return <View accessible={false} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c[color], flexShrink: 0 }} />;
}

/** Keep last-known values useful while qualifying them beside the value itself. */
export function StaleValue({ value, ts, online, kind = 'device', style, numberOfLines, ageWhenLive = false }: {
  value: string; ts: string | null | undefined; online: boolean; kind?: 'position' | 'device'; style?: StyleProp<TextStyle>; numberOfLines?: number; ageWhenLive?: boolean;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const now = useDeadlineNow(kind === 'position' && ts ? [Date.parse(ts) + POSITION_FRESH_MS + 1] : []);
  const stale = freshness(ts, online, kind, now).state === 'stale';
  const age = ago(t, ts);
  const note = stale ? t('freshness_last_known', { ago: age }) : t('home_location_age', { ago: age });
  return <View accessible accessibilityLabel={`${value}${stale || ageWhenLive ? `, ${note}` : ''}`}>
    <Txt weight="semibold" numberOfLines={numberOfLines} style={[style, stale ? { color: c.text2 } : null]}>{value}</Txt>
    {stale || ageWhenLive ? <Txt variant="caption" muted>{note}</Txt> : null}
  </View>;
}

/** A card holding a list of rows, optionally with a small section label above. */
export function GroupCard({ title, note, children, style }: { title?: string; note?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const safety = isSafetyVariant();
  return (
    <View className="gap-1.5">
      {title ? (
        <Txt variant="caption" weight="semibold" muted className={safety ? 'mx-0.5' : 'mx-1.5'} accessibilityRole="header">
          {title}
        </Txt>
      ) : null}
      <Card className="overflow-hidden p-0" style={[safety && { borderRadius: 16 }, style]}>
        {note ? (
          <Txt variant="caption" muted className="px-4 pt-3.5">
            {note}
          </Txt>
        ) : null}
        {children}
      </Card>
    </View>
  );
}

const SAFETY_PH_MAP: Partial<Record<string, PhName>> = {
  bluetooth: 'bluetooth',
  'shield-alert-outline': 'fall',
  'phone-outgoing': 'phoneCall',
  'watch-export': 'watch',
  'watch-export-outline': 'watch',
  'calendar-check': 'clock',
  'event-available': 'clock',
  'motion-sensor-off': 'walk',
  'screen-rotation': 'sliders',
  'battery-alert': 'batteryLow',
  'battery-alert-variant-outline': 'batteryLow',
  'battery-low': 'batteryLow',
  'power-plug-off': 'power',
  'power-plug': 'power',
  'tune-variant': 'sliders',
  'walk': 'walk',
  'sleep': 'dnd',
  'heart-pulse': 'pulse',
  'bell-ring-outline': 'bell',
  'microphone': 'microphone',
  'speedometer': 'gauge',
  'volume-high': 'volume',
  'volume-off': 'dnd',
  'bell-sleep': 'dnd',
  'moon-waning-crescent': 'dnd',
  'lightbulb-outline': 'switches',
  'vibrate': 'bell',
  'led-on': 'beacon',
  'account-voice': 'chat',
  'bullhorn-outline': 'volume',
  'crosshairs-gps': 'gps',
  'satellite-variant': 'crosshair',
  'sos': 'siren',
  'personal-injury': 'fall',
  'sensors-off': 'walk',
  'fence': 'geofence',
  'notifications': 'bell',
  'portable-wifi-off': 'offline',
  'bell-outline': 'bell',
  'shield-home-outline': 'geofence',
  'chart-box-outline': 'pulse',
  'alert-outline': 'flask',
  'translate': 'language',
  'information-outline': 'info',
  'account-outline': 'user',
  'history': 'history',
  'directions-walk': 'walk',
  'groups': 'users',
  'domain': 'building',
};

export function Row({ children, first, style, className }: { children: ReactNode; first?: boolean; style?: StyleProp<ViewStyle>; className?: string }) {
  return (
    <View className={cn(ROW, !first && 'border-t-hairline border-line', className)} style={style}>
      {children}
    </View>
  );
}

/** Settings list row from the design: icon, label, value on the right, chevron. */
export function ListRow({
  icon,
  label,
  detail,
  value,
  onPress,
  first,
  tone,
  right,
}: {
  icon?: IconName;
  label: string;
  detail?: string;
  value?: string;
  onPress?: () => void;
  first?: boolean;
  tone?: 'danger';
  right?: ReactNode;
}) {
  const { c } = useTheme();
  const safety = isSafetyVariant();
  const ph = icon ? SAFETY_PH_MAP[icon] : undefined;
  const body = (
    <>
      {icon ? (safety ? <SafetyGlyph icon={ph ?? 'sliders'} width={34} size={21} /> : <IconBubble name={icon} tone={tone === 'danger' ? 'danger' : 'info'} size={40} />) : null}
      <View className="flex-1">
        <Txt weight="medium" className={tone === 'danger' ? 'text-sos-text' : 'text-title'}>
          {label}
        </Txt>
        {detail ? (
          <Txt variant="caption" muted>
            {detail}
          </Txt>
        ) : null}
      </View>
      {value ? (
        <Txt variant="caption" muted className="max-w-[45%] text-right" numberOfLines={2}>
          {value}
        </Txt>
      ) : null}
      {right}
      {onPress ? <Icon name="chevron-right" size={22} color={c.text2} /> : null}
    </>
  );
  if (!onPress) return <Row first={first}>{body}</Row>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[label, detail, value].filter(Boolean).join(', ')}
      className={cn(ROW, !first && 'border-t-hairline border-line', 'active:bg-surface2')}
    >
      {body}
    </Pressable>
  );
}

export type LineTone = 'busy' | 'ok' | 'warn' | 'muted';

const LINE_TONE: Record<LineTone, string> = { ok: 'text-ok', warn: 'text-warn', busy: 'text-link', muted: 'text-muted' };
const ROW = 'min-h-[56px] flex-row items-center gap-4 px-4 py-3';

export function StatusLine({ text, tone = 'muted' }: { text: string | null; tone?: LineTone }) {
  const { c } = useTheme();
  if (!text) return null;
  if (tone === 'busy') return <View className="flex-row items-center gap-2 self-start rounded-control bg-accent-weak px-2 py-1" accessibilityLiveRegion="polite"><Icon name="clock-outline" size={16} /><Txt variant="caption" className="flex-shrink text-accent">{text}</Txt></View>;
  const line = (
    <Txt variant="caption" className={cn('mt-0.5 text-[14px]', LINE_TONE[tone])} accessibilityLiveRegion="polite">
      {text}
    </Txt>
  );
  if (tone !== 'ok') return line;
  return <View className="flex-row items-center gap-1 self-start"><Icon name="check" size={16} color={c.ok} />{line}</View>;
}

/**
 * A switch with a 48 dp touch area. The native switch is only 47 x 27 dp, so the control sits in a 48 dp box that toggles on a
 * touch anywhere inside it; the switch itself is the one accessibility node (its own action still toggles it for TalkBack).
 */
export function TouchSwitch({ value, onChange, disabled, label }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessible={false}
      importantForAccessibility="no"
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={{ minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' }}
    >
      <Switch pointerEvents="none" value={value} onValueChange={onChange} disabled={disabled} accessibilityLabel={label} color={c.accent} />
    </Pressable>
  );
}

/** The unfilled part of a slider: text2 blended toward the card, dark enough to keep 3:1 against it in both themes. */
export function sliderTrackColor(c: { text2: string; surface: string }) {
  const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const [a, b] = [rgb(c.text2), rgb(c.surface)];
  return `#${a.map((x, i) => Math.round(x * 0.8 + b[i]! * 0.2).toString(16).padStart(2, '0')).join('')}`;
}

export function SwitchRow({
  label,
  detail,
  value,
  onChange,
  status,
  disabled,
  first,
  icon,
  tone = 'info',
}: {
  label: string;
  detail?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  status?: { text: string | null; tone?: LineTone };
  disabled?: boolean;
  first?: boolean;
  icon?: IconName;
  tone?: Tone;
}) {
  const safety = isSafetyVariant();
  const ph = icon ? SAFETY_PH_MAP[icon] : undefined;
  return (
    <Row first={first}>
      {icon ? (safety ? <SafetyGlyph icon={ph ?? 'sliders'} tone={tone === 'warn' ? 'warn' : 'neutral'} width={34} size={21} /> : <IconBubble name={icon} tone={tone} size={36} />) : null}
      <View className="flex-1">
        <Txt weight="medium" className="text-title">
          {label}
        </Txt>
        {detail ? (
          <Txt variant="caption" muted>
            {detail}
          </Txt>
        ) : null}
        {status ? <StatusLine text={status.text} tone={status.tone} /> : null}
      </View>
      <TouchSwitch value={value} onChange={onChange} disabled={disabled} label={label} />
    </Row>
  );
}

/** How many options a Navi Safety segmented control puts on one row: all of them if the labels fit, else half, never one alone. */
export function segmentColumns(n: number, longestLabel: number): number {
  const fits = (k: number) => 322 / k >= longestLabel * 6.6 + 14;
  return fits(n) ? n : n >= 4 && fits(Math.ceil(n / 2)) ? Math.ceil(n / 2) : Math.min(3, n);
}

/** Navy pill tabs from the design ("Hôm nay | Tuần | Tháng", "Danh sách | Thêm vùng", sound modes…). */
export function Segmented<V extends string | number>({
  options,
  value,
  onChange,
  disabled,
  label,
  showLabel,
}: {
  options: { value: V; label: string }[];
  value: V | null;
  onChange: (v: V) => void;
  disabled?: boolean;
  label: string;
  /** Navi Safety: also show the label above the control, for pages where nothing else says what it sets. */
  showLabel?: boolean;
}) {
  const safety = isSafetyVariant();
  const { c } = useTheme();
  if (safety) {
    // An even grid: every option has the same width, and no row holds a single option (6 options are 3 and 3, not 5 and 1).
    const n = options.length;
    const cols = segmentColumns(n, Math.max(...options.map(o => o.label.length)));
    const rows: (typeof options)[] = [];
    for (let i = 0; i < n; i += cols) rows.push(options.slice(i, i + cols));
    return (
      <View style={{ gap: 8 }}>
        {showLabel ? <Txt weight="semibold" style={{ color: c.title }}>{label}</Txt> : null}
        <View style={{ backgroundColor: c.surface2, borderRadius: 12, padding: 3, gap: 3 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
          {rows.map((row, ri) => (
            <View key={ri} style={{ flexDirection: 'row', gap: 3 }}>
              {row.map(o => {
                const on = o.value === value;
                return (
                  <Pressable
                    key={String(o.value)}
                    onPress={() => {
                      if (on) return;
                      hapticSelection();
                      onChange(o.value);
                    }}
                    disabled={disabled}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on, disabled: !!disabled }}
                    accessibilityLabel={o.label}
                    className="active:opacity-75"
                    style={[
                      { flex: 1, minWidth: 0, minHeight: TOUCH, paddingHorizontal: 4, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
                      on ? { backgroundColor: c.surface, borderWidth: 0.5, borderColor: c.border } : null,
                    ]}
                  >
                    <Txt
                      weight={on ? 'bold' : 'semibold'}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      style={{ textAlign: 'center', fontSize: 13, lineHeight: 17, color: on ? c.title : c.text2 }}
                    >
                      {o.label}
                    </Txt>
                  </Pressable>
                );
              })}
              {Array.from({ length: cols - row.length }, (_, i) => <View key={`pad${i}`} style={{ flex: 1 }} />)}
            </View>
          ))}
        </View>
      </View>
    );
  }
  return (
    <View className="flex-row gap-1 rounded-control bg-surface2 p-1" accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map(o => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => {
              if (on) return;
              hapticSelection();
              onChange(o.value);
            }}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, disabled: !!disabled }}
            accessibilityLabel={o.label}
            className={cn('min-h-touch flex-1 items-center justify-center rounded-[11px] px-1.5', on && 'bg-accent')}
          >
            <Txt weight={on ? 'semibold' : 'medium'} className={cn('text-center text-[14px] leading-5', on ? 'text-on-accent' : 'text-muted')}>
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Wrapping filter chips ("Tất cả", "SOS", "Té ngã"…), selected one navy. */
export function FilterChips<V extends string>({ options, value, onChange, label }: { options: { value: V; label: string }[]; value: V; onChange: (v: V) => void; label: string }) {
  const { c } = useTheme();
  return (
    <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map(o => {
        const on = o.value === value;
        return (
          <PaperChip
            key={o.value}
            mode="outlined"
            selected={on}
            showSelectedCheck={false}
            onPress={() => {
              if (!on) hapticSelection();
              onChange(o.value);
            }}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: on }}
            style={{ backgroundColor: on ? c.accent : c.surface, borderColor: on ? c.accent : c.borderStrong, borderRadius: 24, minHeight: TOUCH }}
            textStyle={{ color: on ? c.onAccent : c.title, ...fontStyle.semibold }}
            theme={{ colors: { secondaryContainer: c.accent } }}
            compact={false}
          >
            {o.label}
          </PaperChip>
        );
      })}
    </View>
  );
}

/** A soft coloured circle with an icon (list items, stat tiles, zone icons). */
export function IconBubble({ name, tone = 'info', size = 44 }: { name: IconName; tone?: Tone; size?: number }) {
  const { fg, bg } = useToneColors(tone);
  if (isSafetyVariant()) {
    const ph = SAFETY_PH_MAP[name];
    return <SafetyGlyph icon={ph ?? 'sliders'} tone={tone === 'warn' ? 'warn' : 'neutral'} width={Math.min(size, 38)} size={21} />;
  }
  return (
    <View className="items-center justify-center" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg }} accessible={false}>
      <Icon name={name} color={fg} size={size * 0.5} />
    </View>
  );
}

/** "3.842 bước chân" style tile: icon bubble, big number, small label. */
export function Stat({ icon, tone, value, label }: { icon: IconName; tone: Tone; value: string; label: string }) {
  return (
    <View className="min-w-[140px] flex-1 gap-3 rounded-control bg-surface2 p-4" accessible accessibilityLabel={`${value} ${label}`}>
      <IconBubble name={icon} tone={tone} />
      <View className="shrink">
        <Txt variant="h3" className="text-[20px]">
          {value}
        </Txt>
        <Txt variant="caption">
          {label}
        </Txt>
      </View>
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <Txt muted className="p-[18px] text-center">
      {text}
    </Txt>
  );
}

export const fontFamily = font;
