// Paper controls with NaviCare colours and NativeWind layout tokens.
// Font scaling stays on everywhere (no fixed text heights); touch targets are at least 48 dp.
import { cva } from 'class-variance-authority';
import type { ComponentProps, ComponentType, ReactNode, Ref } from 'react';
import { cssInterop } from 'nativewind';
import { ActivityIndicator, Button as PaperButton, HelperText, Surface, TextInput as PaperInput, TouchableRipple } from 'react-native-paper';
import {
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';

import { isSafetyVariant } from '@/config/variant';
import { cn } from '@/lib/cn';
import { fontStyle, radius, type, useTheme } from '@/theme';

// Resolve utility classes on the actual Paper surface, including caller layout overrides.
cssInterop(Surface, { className: 'style' });
cssInterop(PaperButton, { className: 'style' });
cssInterop(TouchableRipple, { className: 'style' });
const PaperAction = PaperButton as ComponentType<ComponentProps<typeof PaperButton> & { className?: string }>;
const PaperSurface = Surface as ComponentType<ComponentProps<typeof Surface> & { className?: string }>;
const Ripple = TouchableRipple as ComponentType<ComponentProps<typeof TouchableRipple> & { className?: string }>;

type Variant = keyof typeof type;
type Weight = 'regular' | 'medium' | 'semibold' | 'bold';

// Keep platform font families and weights together; layout and color remain utility classes.
const textVariants = {
  h1: { weight: 'semibold', box: 'text-[28px] leading-9 text-title' },
  h2: { weight: 'semibold', box: 'text-[24px] leading-8 text-title' },
  h3: { weight: 'semibold', box: 'text-[20px] leading-7 text-title' },
  body: { weight: 'regular', box: 'text-[16px] leading-6 text-body' },
  caption: { weight: 'regular', box: 'text-[14px] leading-5 text-body' },
} satisfies Record<Variant, { weight: Weight; box: string }>;

export function Txt({
  className,
  weight,
  muted,
  variant = 'body',
  title,
  style,
  ...p
}: TextProps & { className?: string; weight?: Weight; muted?: boolean; variant?: Variant; title?: boolean }) {
  const v = textVariants[variant];
  // Navi Safety never sets type heavier than semibold: hierarchy comes from size and colour, not from bold everywhere.
  const w = weight ?? v.weight;
  const used: Weight = w === 'bold' && isSafetyVariant() ? 'semibold' : w;
  return <Text {...p} className={cn(v.box, title && 'text-title', muted && 'text-muted', className)} style={[fontStyle[used], style]} />;
}

export function Card({
  children,
  style,
  className,
  onPress,
  accessibilityLabel,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  className?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const { c, isDark } = useTheme();
  const shadowStyle: ViewStyle | null = isDark
    ? null
    : { shadowColor: c.shadow, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.05, shadowRadius: 12, elevation: 1 };
  const cls = cn('rounded-card bg-surface p-5 border-hairline border-line', className);
  // Keep padding/gap on the content container for existing screen and GroupCard layouts.
  if (!onPress) return <PaperSurface elevation={0} className={cls} style={[{ borderCurve: 'continuous' }, shadowStyle, style]}>{children}</PaperSurface>;
  const content = <View className={cls} style={style}>{children}</View>;
  return (
    <PaperSurface elevation={0} style={[{ borderRadius: radius.card, borderCurve: 'continuous' }, shadowStyle]}>
      <TouchableRipple onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
          style={{ borderRadius: radius.card }} borderless>
        {content}
      </TouchableRipple>
    </PaperSurface>
  );
}

export type ButtonVariant = 'primary' | 'secondary' | 'sos' | 'success' | 'white' | 'outlineLight' | 'ghost' | 'danger';

const buttonBox = cva('overflow-hidden min-h-button flex-row items-center justify-center gap-2 rounded-control border-[1.5px] px-4 py-2.5', {
  variants: {
    variant: {
      primary: 'border-accent bg-accent',
      secondary: 'border-surface2 bg-surface2',
      sos: 'border-sos-fill bg-sos-fill',
      success: 'border-safe bg-safe',
      white: 'border-white bg-white',
      outlineLight: 'border-white/70 bg-transparent',
      ghost: 'border-transparent bg-transparent',
      danger: 'border-sos-weak bg-sos-weak',
    },
    small: { true: 'min-h-touch px-3.5' },
    stacked: { true: 'px-1.5 py-2.5' },
  },
});

const buttonText = cva('flex-shrink text-center leading-[22px]', {
  variants: {
    variant: {
      primary: 'text-on-accent',
      secondary: 'text-title',
      sos: 'text-white',
      success: 'text-on-safe',
      white: 'text-sos-fill',
      outlineLight: 'text-white',
      ghost: 'text-link',
      danger: 'text-sos-text',
    },
    small: { true: 'text-[15px]', false: 'text-[16px]' },
  },
});

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  busy?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  className?: string;
  testID?: string;
  small?: boolean;
  /** Icon above the label, for narrow buttons in a row (Home actions). */
  stacked?: boolean;
};

/** Foreground colour of a button variant, for the spinner and icons drawn inside it (they take a colour, not a class). */
export function useButtonColors(variant: ButtonVariant) {
  const { c } = useTheme();
  switch (variant) {
    case 'primary': return { bg: c.accent, fg: c.onAccent, border: c.accent };
    case 'sos': return { bg: c.sosFill, fg: c.deckText, border: c.sosFill };
    case 'success': return { bg: c.safe, fg: c.onSafe, border: c.safe };
    case 'white': return { bg: c.deckText, fg: c.sosFill, border: c.deckText };
    case 'outlineLight': return { bg: 'transparent', fg: c.deckText, border: 'rgba(255,255,255,0.7)' };
    case 'ghost': return { bg: 'transparent', fg: c.link, border: 'transparent' };
    case 'danger': return { bg: c.sosWeak, fg: c.sosText, border: c.sosWeak };
    default: return { bg: c.surface2, fg: c.title, border: c.surface2 };
  }
}

export function Button({ label, onPress, variant = 'secondary', busy, disabled, icon, accessibilityHint, style, className, testID, small, stacked }: ButtonProps) {
  const { fg, bg, border } = useButtonColors(variant);
  const { fontScale } = useWindowDimensions();
  const off = disabled || busy;
  // Paper's regular button is single-line. Use its ripple primitive for stacked actions,
  // long translations and large text, where labels need room to wrap.
  // A disabled outline button on red would take Paper's dark disabled text colour, so it uses the ripple branch (white, dimmed).
  if (!stacked && !(variant === 'outlineLight' && off) && fontScale < 1.3 && label.length < 40) {
    const mode = variant === 'ghost' ? 'text' : variant === 'outlineLight' ? 'outlined' : variant === 'secondary' ? 'contained-tonal' : 'contained';
    return (
      <PaperAction
        mode={mode}
        compact={!!small}
        onPress={onPress}
        disabled={!!off}
        loading={busy}
        icon={icon ? () => icon : undefined}
        buttonColor={bg}
        textColor={fg}
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        testID={testID}
        className={cn('rounded-control', className)}
        style={[{ borderColor: border }, style]}
        contentStyle={{ minHeight: small ? 48 : 56 }}
        labelStyle={{ ...fontStyle.semibold, fontSize: small ? 14 : 16, lineHeight: 24, marginHorizontal: small ? 12 : 24 }}
      >
        {label}
      </PaperAction>
    );
  }
  return (
    <Ripple
      testID={testID}
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      className={cn(buttonBox({ variant, small, stacked }), off ? 'opacity-55' : 'active:opacity-85', className)}
      style={style}
    >
      <View className={cn('min-w-0 flex-1 flex-row items-center justify-center gap-2', stacked && 'flex-col gap-1')}>
        {busy ? <ActivityIndicator color={fg} size="small" /> : icon}
        <Text className={buttonText({ variant, small: !!small })} style={fontStyle.semibold}>{label}</Text>
      </View>
    </Ripple>
  );
}

export type Tone = 'safe' | 'warn' | 'danger' | 'neutral' | 'info';

const toneBox: Record<Tone, string> = {
  safe: 'bg-safe-weak',
  warn: 'bg-warm-weak',
  danger: 'bg-sos-weak',
  info: 'bg-accent-weak',
  neutral: 'bg-surface2',
};
const toneDot: Record<Tone, string> = { safe: 'bg-safe', warn: 'bg-warm', danger: 'bg-sos', info: 'bg-accent', neutral: 'bg-muted' };
const toneText: Record<Tone, string> = { safe: 'text-ok', warn: 'text-warn', danger: 'text-sos-text', info: 'text-accent', neutral: 'text-muted' };

/** Tone colours for callers that draw icons (which take a colour value rather than a class). */
export function useToneColors(tone: Tone) {
  const { c } = useTheme();
  switch (tone) {
    case 'safe': return { fg: c.ok, bg: c.safeWeak, dot: c.safe };
    case 'warn': return { fg: c.warn, bg: c.warmWeak, dot: c.warm };
    case 'danger': return { fg: c.sosText, bg: c.sosWeak, dot: c.sos };
    case 'info': return { fg: c.accent, bg: c.accentWeak, dot: c.accent };
    default: return { fg: c.text2, bg: c.surface2, dot: c.text2 };
  }
}

/** Status chip from the design ("An toàn", "Cảnh báo", "Mất kết nối"…): soft fill, icon in a coloured circle. */
export function Chip({ label, tone = 'neutral', icon, style, className }: { label: string; tone?: Tone; icon?: ReactNode; style?: StyleProp<ViewStyle>; className?: string }) {
  return (
    <View className={cn('flex-row items-center gap-2 self-start rounded-full py-[5px] pl-1.5 pr-3', toneBox[tone], className)} style={style}>
      {icon ? (
        <View className={cn('h-5 w-5 items-center justify-center rounded-full', toneDot[tone])}>{icon}</View>
      ) : (
        <View className={cn('ml-1 h-2 w-2 rounded-full', toneDot[tone])} />
      )}
      <Text className={cn('text-[14px] leading-[18px]', toneText[tone])} style={fontStyle.semibold}>{label}</Text>
    </View>
  );
}

type FieldProps = TextInputProps & { label: string; error?: string | null; right?: ReactNode; left?: ReactNode; ref?: Ref<TextInputInstance> };

export function Field({ label, error, right, left, style, ref, selectionColor, cursorColor, ...p }: FieldProps) {
  const { c } = useTheme();
  return (
    <View>
      <PaperInput
        {...p}
        selectionColor={typeof selectionColor === 'string' ? selectionColor : undefined}
        cursorColor={typeof cursorColor === 'string' ? cursorColor : undefined}
        mode="outlined"
        label={label}
        accessibilityLabel={p.accessibilityLabel ?? label}
        error={!!error}
        outlineStyle={{ borderRadius: radius.control }}
        outlineColor={c.borderStrong}
        activeOutlineColor={c.accent}
        textColor={c.title}
        placeholderTextColor={c.text2}
        style={[{ backgroundColor: c.surface, fontSize: 16, ...fontStyle.regular }, style]}
        left={left ? <PaperInput.Icon icon={() => left} forceTextInputFocus={false} /> : undefined}
        right={right}
        render={inputProps => (
          <TextInput {...inputProps} ref={instance => {
            // Paper 5 still types refs as the pre-RN-0.88 TextInput class.
            inputProps.ref(instance as Parameters<typeof inputProps.ref>[0]);
            if (typeof ref === 'function') ref(instance);
            else if (ref) ref.current = instance;
          }} />
        )}
      />
      {error ? <HelperText type="error" accessibilityLiveRegion="polite">{error}</HelperText> : null}
    </View>
  );
}

export function Banner({ text, tone = 'warn', action }: { text: string; tone?: 'warn' | 'bad' | 'info'; action?: ReactNode }) {
  const t: Tone = tone === 'bad' ? 'danger' : tone;
  return (
    <View className={cn('flex-row items-center gap-2.5 rounded-control px-4 py-3', toneBox[t])} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Txt variant="caption" weight="semibold" className={cn('flex-1', toneText[t])}>
        {text}
      </Txt>
      {action}
    </View>
  );
}
