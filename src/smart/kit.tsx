// The component kit for the Smart layout, drawn in NaviCare's own look: navy and SOS red, Inter on Android, white
// cards with hairline borders. Screens use only this kit; src/__tests__/smartIsolation.test.ts keeps NaviCare's other
// component set out of it.
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, Children, type ReactNode } from 'react';
import {
  ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View,
  type ScrollViewInstance, type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import { Button, TextInput, TouchableRipple } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SmartIcon } from './SmartIcon';
import type { IconName } from './icons';
import { SHAPE, TYPE, useM3, type Variant } from './m3';

const HEADINGS: Variant[] = ['headlineSmall', 'titleLarge', 'titleMedium', 'titleSmall'];

/** MD3 text. `variant` is a type-scale role; the colour defaults to on-surface. */
export function T({ variant = 'bodyMedium', color, style, ...p }: React.ComponentProps<typeof Text> & { variant?: Variant; color?: string }) {
  const { c } = useM3();
  return <Text {...p} maxFontSizeMultiplier={1.3} style={[TYPE[variant] as TextStyle, { color: color ?? (HEADINGS.includes(variant) ? c.title : c.onSurface) }, style as StyleProp<TextStyle>]} />;
}

/** Back to the previous screen, or to the hub when the app was opened straight onto this one. */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/smart');
}

/** 48 dp icon button (MD3 standard icon button). */
export function IconBtn({ icon, label, onPress, color, tonal, solid }: { icon: IconName; label: string; onPress: () => void; color?: string; tonal?: boolean; solid?: boolean }) {
  const { c } = useM3();
  return (
    <TouchableRipple
      onPress={onPress}
      borderless
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: solid ? c.surfaceContainerLow : tonal ? c.secondaryContainer : undefined, ...(solid ? { elevation: 3, shadowColor: c.shadow, shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } } : {}) }}
    >
      <SmartIcon name={icon} size={24} color={color ?? (tonal ? c.onSecondaryContainer : c.onSurfaceVariant)} />
    </TouchableRipple>
  );
}

export function Header({ title, hideBack, onBack, right, children }: { title?: string; hideBack?: boolean; onBack?: () => void; right?: ReactNode; children?: ReactNode }) {
  const { t } = useTranslation();
  const { c, dark } = useM3();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: c.surface, paddingTop: insets.top }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {title !== undefined || !hideBack || right ? (
        <View style={{ height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 }}>
          {hideBack ? <View style={{ width: 8 }} /> : <IconBtn icon="back" label={t('back')} onPress={onBack ?? goBack} color={c.onSurface} />}
          <T variant="titleLarge" accessibilityRole="header" numberOfLines={1} style={{ flex: 1, marginLeft: hideBack ? 0 : 2 }}>{title}</T>
          {right ?? null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function HeaderAction({ label, text, icon, onPress }: { label: string; text?: string; icon?: IconName; onPress: () => void }) {
  const { c } = useM3();
  if (icon) return <IconBtn icon={icon} label={label} onPress={onPress} color={c.onSurfaceVariant} />;
  return <Button mode="text" onPress={onPress} accessibilityLabel={label} compact>{text ?? label}</Button>;
}

/** Lets a screen's content pin its Save button to the bottom of the Page (see StickyFooter). */
type FooterSlotApi = { set: (id: string, node: ReactNode | undefined) => void; count: number };
const FooterSlot = createContext<FooterSlotApi | null>(null);

export function Page({
  title, hideBack, onBack, right, scroll = true, refreshing, onRefresh, children, footer,
}: {
  title?: string; hideBack?: boolean; onBack?: () => void; right?: ReactNode; bg?: string; scroll?: boolean; refreshing?: boolean; onRefresh?: () => void; children: ReactNode; footer?: ReactNode;
}) {
  const { c } = useM3();
  const insets = useSafeAreaInsets();
  const [stickies, setStickies] = useState<ReadonlyMap<string, ReactNode>>(() => new Map());
  const [slot] = useState(() => ({
    set: (id: string, node: ReactNode | undefined) => setStickies(prev => {
      if (node === undefined ? !prev.has(id) : prev.get(id) === node) return prev;
      const next = new Map(prev);
      if (node === undefined) next.delete(id);
      else next.set(id, node);
      return next;
    }),
  }));
  const slotApi = useMemo(() => ({ set: slot.set, count: stickies.size }), [slot, stickies.size]);
  // Only a page with one Save button pins it; with several, each stays next to what it saves.
  const sticky = stickies.size === 1 ? [...stickies.values()][0] : null;
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header title={title} hideBack={hideBack} onBack={onBack} right={right} />
      <FooterSlot.Provider value={slotApi}>
      {scroll ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: sticky ? 24 : insets.bottom + 24 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} colors={[c.primary]} progressBackgroundColor={c.surfaceContainerHigh} /> : undefined}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{children}</View>
      )}
      </FooterSlot.Provider>
      {footer}
      {sticky ? (
        <View style={{ backgroundColor: c.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.outlineVariant, paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 12 }}>
          {sticky}
        </View>
      ) : null}
    </View>
  );
}

/** Pins its children (a Save button) to the bottom of the Page so a long form never has to be scrolled to save. Inline outside a Page. */
export function StickyFooter({ children }: { children: ReactNode }) {
  const slot = useContext(FooterSlot);
  const id = useId();
  const set = slot?.set;
  // Layout effects, so the button moves to the bar before the first paint instead of flashing inline.
  useLayoutEffect(() => { set?.(id, children); }, [set, id, children]);
  useLayoutEffect(() => () => set?.(id, undefined), [set, id]);
  return slot && slot.count === 1 ? null : <>{children}</>;
}

/** Column with MD3's 16 dp page margin; settings groups, notes and the Save button stack inside it. */
export function FormBox({ children }: { children: ReactNode; white?: boolean; top?: number }) {
  return <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 18 }}>{children}</View>;
}

/** A grouped list card (surface container low, 16 dp corners) whose rows are separated by their own padding, not by lines. */
export function Group({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useM3();
  const items = Children.toArray(children).filter(Boolean);
  return (
    <View style={[{ backgroundColor: c.surfaceContainerLow, borderRadius: SHAPE.lg, overflow: 'hidden' }, style]}>
      {items.map((item, i) => (
        <View key={i}>
          {item}
        </View>
      ))}
    </View>
  );
}

// ---------- list rows ----------

export function Row({ children, minHeight = 56, onPress, label }: { children: ReactNode; minHeight?: number; onPress?: () => void; label?: string }) {
  const body = <View style={{ minHeight, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 14 }}>{children}</View>;
  return onPress ? <TouchableRipple onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>{body}</TouchableRipple> : body;
}

export function Label({ children, dim }: { children: ReactNode; dim?: boolean }) {
  const { c } = useM3();
  return <T variant="bodyLarge" color={dim ? c.onSurfaceVariant : c.onSurface} style={{ flex: 1 }}>{children}</T>;
}

/** MD3 switch: 52×32 track, handle grows when on and shows a check. */
export function M3Switch({ value, onValueChange, disabled, label }: { value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  const { c } = useM3();
  const [anim] = useState(() => new Animated.Value(value ? 1 : 0));
  useEffect(() => { Animated.timing(anim, { toValue: value ? 1 : 0, duration: 150, useNativeDriver: false }).start(); }, [value, anim]);
  const track = anim.interpolate({ inputRange: [0, 1], outputRange: [c.surfaceContainerHighest, c.primary] });
  const border = anim.interpolate({ inputRange: [0, 1], outputRange: [c.outline, c.primary] });
  const size = anim.interpolate({ inputRange: [0, 1], outputRange: [16, 24] });
  const left = anim.interpolate({ inputRange: [0, 1], outputRange: [6, 22] });
  const handle = anim.interpolate({ inputRange: [0, 1], outputRange: [c.outline, c.onPrimary] });
  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      hitSlop={8}
      style={{ opacity: disabled ? 0.38 : 1 }}
    >
      <Animated.View style={{ width: 52, height: 32, borderRadius: 16, borderWidth: 2, borderColor: border, backgroundColor: track, justifyContent: 'center' }}>
        <Animated.View style={{ position: 'absolute', left, width: size, height: size, borderRadius: 12, backgroundColor: handle, alignItems: 'center', justifyContent: 'center' }}>
          {value ? <SmartIcon name="check" size={16} color={c.onPrimaryContainer} /> : null}
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

export function SwitchRow({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; divider?: boolean }) {
  return (
    <Row>
      <Label dim={disabled}>{label}</Label>
      <M3Switch
        value={value}
        onValueChange={v => {
          void Haptics.selectionAsync().catch(() => undefined);
          onChange(v);
        }}
        disabled={disabled}
        label={label}
      />
    </Row>
  );
}

/** Tonal − value + stepper (two 40 dp tonal icon buttons around the value), with an optional unit. */
export function StepperRow({ label, value, min, max, step = 1, unit, format, onChange, disabled }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string; format?: (v: number) => string; onChange: (v: number) => void; disabled?: boolean; divider?: boolean;
}) {
  const { t } = useTranslation();
  const { c } = useM3();
  const [typing, setTyping] = useState(false);
  const unitText = unitLabel(t, unit);
  // A formatted value (time zone, slot number) is not typed as a plain number.
  const typeable = !format && !disabled;
  const latest = useRef(value);
  useEffect(() => { latest.current = value; }, [value]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  useEffect(() => stop, []);
  const move = (dir: 1 | -1) => {
    const next = Math.min(max, Math.max(min, latest.current + dir * step));
    if (next !== latest.current) { latest.current = next; onChange(next); }
  };
  const repeat = (dir: 1 | -1) => {
    stop();
    const tick = () => { move(dir); timer.current = setTimeout(tick, 80); };
    tick();
  };
  const btn = (dir: 1 | -1, icon: IconName, name: string, off: boolean) => (
    <TouchableRipple
      onPress={() => move(dir)}
      onLongPress={() => repeat(dir)}
      delayLongPress={350}
      onPressOut={stop}
      disabled={disabled || off}
      borderless
      accessibilityRole="button"
      accessibilityLabel={`${name}: ${label}`}
      accessibilityState={{ disabled: !!disabled || off }}
      style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: c.secondaryContainer, opacity: disabled || off ? 0.38 : 1 }}
    >
      <SmartIcon name={icon} size={20} color={c.onSecondaryContainer} />
    </TouchableRipple>
  );
  return (
    <Row>
      <Label dim={disabled}>{label}</Label>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: `${format ? format(value) : String(value)}${unitText ? ` ${unitText}` : ''}`, min, max, now: value }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, ...(typeable ? [{ name: 'activate', label: t('sm_type_value') }] : [])]}
        onAccessibilityAction={e => {
          if (e.nativeEvent.actionName === 'activate') { if (typeable) setTyping(true); return; }
          move(e.nativeEvent.actionName === 'increment' ? 1 : -1);
        }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, opacity: disabled ? 0.6 : 1 }}
      >
        {btn(-1, 'remove', t('sm_decrease'), value <= min)}
        <Pressable
          onPress={typeable ? () => setTyping(true) : undefined}
          disabled={!typeable}
          hitSlop={6}
          className="active:opacity-60"
          style={{ minWidth: 56, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: SHAPE.sm }}
        >
          <T variant="titleMedium" style={typeable ? { textDecorationLine: 'underline', textDecorationStyle: 'dotted', textDecorationColor: c.outline } : undefined}>
            {format ? format(value) : String(value)}
          </T>
          {unitText ? <T variant="bodySmall" color={c.onSurfaceVariant}>{unitText}</T> : null}
        </Pressable>
        {btn(1, 'add', t('sm_increase'), value >= max)}
      </View>
      {typing ? (
        <NumberEntryDialog
          label={label}
          value={value}
          min={min}
          max={max}
          unit={unitText}
          onClose={() => setTyping(false)}
          onDone={v => { setTyping(false); if (v !== latest.current) { latest.current = v; onChange(v); } }}
        />
      ) : null}
    </Row>
  );
}

/** "Sec" and "Min" are written in the reader's language (giây, phút); any other unit (cm, kg, °) is shown as given. */
function unitLabel(t: (k: string) => string, unit: string | undefined): string | undefined {
  if (unit === 'Sec') return t('sm_unit_sec');
  if (unit === 'Min') return t('sm_unit_min');
  return unit;
}

/** Type a stepper's value: number pad, the allowed range under the field, clamped to it on OK. */
function NumberEntryDialog({ label, value, min, max, unit, onClose, onDone }: {
  label: string; value: number; min: number; max: number; unit?: string; onClose: () => void; onDone: (v: number) => void;
}) {
  const { t } = useTranslation();
  const { c } = useM3();
  const [text, setText] = useState(String(value));
  const parsed = Number.parseInt(text.replace(/[^0-9-]/g, ''), 10);
  const ok = Number.isFinite(parsed);
  const outside = ok && (parsed < min || parsed > max);
  const commit = () => { if (ok) onDone(Math.min(max, Math.max(min, parsed))); };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable accessibilityLabel={t('sm_cancel')} onPress={onClose} style={{ flex: 1, backgroundColor: c.scrim + '66', justifyContent: 'center', padding: 24 }}>
          <Pressable onPress={() => undefined} style={{ backgroundColor: c.surfaceContainerHigh, borderRadius: SHAPE.xl, padding: 24, gap: 16 }}>
            <T variant="titleLarge">{label}</T>
            <TextInput
              mode="outlined"
              value={text}
              onChangeText={setText}
              keyboardType="number-pad"
              autoFocus
              selectTextOnFocus
              returnKeyType="done"
              onSubmitEditing={commit}
              right={unit ? <TextInput.Affix text={unit} /> : undefined}
              accessibilityLabel={label}
            />
            <T variant="bodySmall" color={outside ? c.error : c.onSurfaceVariant}>
              {t('sm_type_range', { min, max })}{unit ? ` ${unit}` : ''}
            </T>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
              <Button mode="text" onPress={onClose}>{t('sm_cancel')}</Button>
              <Button mode="text" onPress={commit} disabled={!ok}>{t('sm_done')}</Button>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const THUMB = 28;

/** A slider with a large handle, dragged anywhere on the bar. Whole-number scales of up to 12 steps show a dot for each. */
function M3Slider({ value, min, max, step, onChange, disabled, label, text }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; disabled?: boolean; label: string; text: string }) {
  const { c } = useM3();
  const [width, setWidth] = useState(0);
  // Touch handling reads the latest props from this ref when a touch happens.
  const live = useRef({ width, min, max, step, onChange, value });
  useEffect(() => { live.current = { width, min, max, step, onChange, value }; });
  const set = (x: number) => {
    const s2 = live.current;
    const span = s2.width - THUMB;
    if (span <= 0) return;
    const r = Math.min(1, Math.max(0, (x - THUMB / 2) / span));
    const v = Math.round((s2.min + r * (s2.max - s2.min)) / s2.step) * s2.step;
    const next = Math.min(s2.max, Math.max(s2.min, v));
    if (next !== s2.value) s2.onChange(next);
  };
  const ratio = max > min ? (value - min) / (max - min) : 0;
  const span = Math.max(0, width - THUMB);
  const steps = Math.round((max - min) / step);
  const nudge = (dir: 1 | -1) => onChange(Math.min(max, Math.max(min, value + dir * step)));
  return (
    <View
      onStartShouldSetResponder={() => !disabled}
      onMoveShouldSetResponder={() => !disabled}
      onResponderTerminationRequest={() => false}
      onResponderGrant={e => set(e.nativeEvent.locationX)}
      onResponderMove={e => set(e.nativeEvent.locationX)}
      onLayout={e => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text, min, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => nudge(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={{ height: 48, justifyContent: 'center', opacity: disabled ? 0.38 : 1 }}
    >
      <View pointerEvents="none" style={{ position: 'absolute', left: THUMB / 2, right: THUMB / 2, height: 4, borderRadius: 2, backgroundColor: c.outlineVariant }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: THUMB / 2, width: ratio * span, height: 4, borderRadius: 2, backgroundColor: c.primary }} />
      {steps <= 12 && width > 0 ? Array.from({ length: steps + 1 }, (_, i) => (
        <View key={i} pointerEvents="none" style={{ position: 'absolute', left: THUMB / 2 + (i / steps) * span - 4, width: 8, height: 8, borderRadius: 4, backgroundColor: i / steps <= ratio ? c.primary : c.outline }} />
      )) : null}
      <View pointerEvents="none" style={{ position: 'absolute', left: ratio * span, width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: c.primary, borderWidth: 3, borderColor: c.surfaceContainerLow }} />
    </View>
  );
}

export function SliderRow({ label, value, min, max, step = 1, format, onChange, disabled, ends, caption }: {
  label: string; value: number; min: number; max: number; step?: number; format: (v: number) => string; onChange: (v: number) => void; disabled?: boolean; divider?: boolean; labelWidth?: number; ends?: [string, string]; caption?: string;
}) {
  const { c } = useM3();
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: ends || caption ? 12 : 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <T variant="bodyLarge" color={disabled ? c.onSurfaceVariant : c.onSurface} style={{ flex: 1 }}>{label}</T>
        <T variant={ends || caption ? 'titleLarge' : 'labelLarge'} color={c.title} style={{ opacity: disabled ? 0.5 : 1 }}>{format(value)}</T>
      </View>
      <M3Slider value={value} min={min} max={max} step={step} onChange={onChange} disabled={disabled} label={label} text={format(value)} />
      {caption ? (
        <T variant="bodySmall" color={c.onSurfaceVariant} style={{ marginTop: 2 }}>{caption}</T>
      ) : null}
      {ends ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <T variant="bodySmall" color={c.onSurfaceVariant} style={{ flex: 1 }}>{ends[0]}</T>
          <T variant="bodySmall" color={c.onSurfaceVariant} style={{ flex: 1, textAlign: 'right' }}>{ends[1]}</T>
        </View>
      ) : null}
    </View>
  );
}

/** A value on the right that may open something (Repeat: Never ›). */
export function ChoiceRow({ label, value, onPress, disabled }: { label: string; value: string; onPress?: () => void; disabled?: boolean; valueColor?: string; divider?: boolean }) {
  const { c } = useM3();
  return (
    <Row onPress={disabled ? undefined : onPress} label={`${label}: ${value}`}>
      <Label>{label}</Label>
      <T variant="bodyMedium" color={c.onSurfaceVariant}>{value}</T>
      {onPress ? <SmartIcon name="chevronRight" size={20} color={c.onSurfaceVariant} /> : null}
    </Row>
  );
}

/** MD3 outlined text field with a floating label. */
export function InputRow({ label, value, onChange, placeholder, keyboardType, editable = true, secure }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; keyboardType?: 'default' | 'phone-pad' | 'numeric'; divider?: boolean; editable?: boolean; secure?: boolean; tall?: boolean;
}) {
  const { c } = useM3();
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
      <TextInput
        mode="outlined"
        label={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        keyboardType={keyboardType}
        editable={editable}
        secureTextEntry={secure}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={label}
        style={{ backgroundColor: c.surfaceContainerLow }}
      />
    </View>
  );
}

export function NoteText({ children }: { children: ReactNode }) {
  const { c } = useM3();
  return <T variant="bodySmall" color={c.onSurfaceVariant} style={{ paddingHorizontal: 4 }}>{children}</T>;
}

/** A labelled row of equal buttons; one is chosen (or a range around it, for presets that stand for several values). */
export function PresetFieldRow({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  options: { label: string; value: number; range?: [number, number] }[];
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const { c } = useM3();
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 10 }}>
      <T variant="bodyLarge" color={disabled ? c.onSurfaceVariant : c.onSurface}>
        {label}
      </T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {options.map(opt => {
          const active = opt.range ? value >= opt.range[0] && value <= opt.range[1] : value === opt.value;
          return (
            <Pressable
              key={opt.label}
              accessibilityRole="radio"
              accessibilityState={{ selected: active, disabled }}
              disabled={disabled}
              onPress={() => onChange(opt.value)}
              className="active:opacity-75"
              style={{
                flex: 1,
                minHeight: 46,
                paddingHorizontal: 8,
                paddingVertical: 10,
                borderRadius: SHAPE.md,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: active ? c.primary : c.surfaceContainer,
                opacity: disabled ? 0.5 : 1,
              }}
            >
              <T
                variant="labelLarge"
                color={active ? c.onPrimary : c.onSurface}
                style={{ textAlign: 'center', fontSize: 13 }}
              >
                {t(opt.label)}
              </T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** A titled card of radio choices, each with a line saying what it does. A disabled choice says why. */
export function ModeListCard({ title, value, options, onChange, disabled }: {
  title: string;
  value: number;
  /** `children` are the option's own settings (its time intervals), shown under it while it is the chosen one. */
  options: { value: number; label: string; note: string; disabled?: boolean; disabledNote?: string; children?: ReactNode }[];
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  const { c } = useM3();
  return (
    <View style={{ gap: 8 }}>
      <T variant="titleSmall" color={c.onSurfaceVariant} style={{ paddingHorizontal: 4 }}>{title}</T>
      <Group>
        {options.map((o, i) => {
          const active = value === o.value;
          const off = disabled || o.disabled;
          return (
            <View key={o.value} style={{ borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth, borderTopColor: c.outlineVariant }}>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ selected: active, disabled: off }}
              accessibilityLabel={[o.label, o.note, o.disabled ? o.disabledNote : null].filter(Boolean).join('. ')}
              disabled={off}
              onPress={() => onChange(o.value)}
              className="active:opacity-75"
              style={{
                flexDirection: 'row',
                alignItems: 'flex-start',
                gap: 14,
                paddingHorizontal: 16,
                paddingVertical: 12,
              }}
            >
              <View
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 10,
                  borderWidth: 2,
                  borderColor: active ? c.primary : o.disabled ? c.outlineVariant : c.outline,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: 2,
                }}
              >
                {active ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.primary }} /> : null}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="bodyLarge" color={o.disabled ? c.onSurfaceVariant : c.onSurface}>{o.label}</T>
                <T variant="bodySmall" color={c.onSurfaceVariant}>{o.note}</T>
                {o.disabled && o.disabledNote ? <T variant="bodySmall" color={c.onSurfaceVariant} style={{ fontStyle: 'italic' }}>{o.disabledNote}</T> : null}
              </View>
            </Pressable>
            {active && o.children ? <View style={{ paddingLeft: 34, paddingBottom: 4 }}>{o.children}</View> : null}
            </View>
          );
        })}
      </Group>
    </View>
  );
}

/** Filled button, full width. Always looks enabled; a tap with nothing to do says so (the screens decide). */
export function SaveButton({ label, onPress, busy, tone = 'primary' }: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean; tone?: 'primary' | 'error' }) {
  const { c } = useM3();
  return (
    <Button
      mode="contained"
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        onPress();
      }}
      loading={busy}
      disabled={busy}
      accessibilityLabel={label}
      buttonColor={tone === 'error' ? c.error : c.primary}
      textColor={tone === 'error' ? c.onError : c.onPrimary}
      contentStyle={{ height: 56 }}
      labelStyle={{ ...TYPE.titleMedium }}
      style={{ borderRadius: SHAPE.md }}
    >
      {label}
    </Button>
  );
}

export function LinkText({ label, onPress, busy }: { label: string; onPress: () => void; busy?: boolean }) {
  return <Button mode="text" onPress={onPress} loading={busy} disabled={busy} accessibilityLabel={label} style={{ alignSelf: 'center' }}>{label}</Button>;
}

export function Message({ children }: { children: ReactNode }) {
  const { c } = useM3();
  return <T variant="bodyMedium" color={c.onSurfaceVariant} style={{ textAlign: 'center', paddingHorizontal: 32, paddingVertical: 28 }}>{children}</T>;
}

export function Spinner({ label }: { label: string }) {
  const { c } = useM3();
  return <ActivityIndicator style={{ marginTop: 60 }} color={c.primary} accessibilityLabel={label} />;
}

// ---------- drawings ----------

/** Map pin: a teardrop in the primary colour (online) or outline grey (offline) with a dot. */
export function Pin({ online = true, size = 32 }: { online?: boolean; size?: number }) {
  const { c } = useM3();
  const body = size * 0.86;
  return (
    <View accessible={false} style={{ width: size, height: size * 1.5, alignItems: 'center' }}>
      <View style={{ width: body, height: body, backgroundColor: online ? c.primary : c.outline, borderRadius: body / 2, borderBottomRightRadius: 0, transform: [{ rotate: '45deg' }], marginTop: size * 0.12 }} />
      <View style={{ position: 'absolute', top: size * 0.12 + body * 0.27, width: body * 0.42, height: body * 0.42, borderRadius: body * 0.21, backgroundColor: online ? c.onPrimary : c.surface }} />
    </View>
  );
}

/** Tinted rounded-square icon container (hub rows, lists). */
export function Round({ icon, size = 48, iconSize = 24, dim, elevated }: { icon: IconName; size?: number; iconSize?: number; dim?: boolean; elevated?: boolean }) {
  const { c } = useM3();
  return (
    <View
      style={{
        width: size, height: size, borderRadius: Math.round(size * 0.32), alignItems: 'center', justifyContent: 'center',
        backgroundColor: dim ? c.surfaceContainerHighest : c.primaryContainer,
        ...(elevated ? { elevation: 3, shadowColor: c.shadow, shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } } : {}),
      }}
    >
      <SmartIcon name={icon} size={iconSize} color={dim ? c.onSurfaceVariant : c.onPrimaryContainer} />
    </View>
  );
}

/** A small icon and a short fact, used in rows of facts ("2 min ago", "68%"). */
export function Meta({ icon, text, color, size = 'bodySmall' }: { icon: IconName; text: string; color?: string; size?: Variant }) {
  const { c } = useM3();
  const tint = color ?? c.onSurfaceVariant;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
      <SmartIcon name={icon} size={size === 'bodyLarge' ? 18 : 16} color={tint} />
      <T variant={size} color={tint} style={{ flexShrink: 1 }}>{text}</T>
    </View>
  );
}

/** A labelled action button with an icon (Call, Locate). */
export function ActionBtn({ icon, label, onPress, primary, busy, disabled, urgent }: { icon: IconName; label: string; onPress: () => void; primary?: boolean; busy?: boolean; disabled?: boolean; urgent?: boolean }) {
  const { c } = useM3();
  const fg = urgent ? (primary ? c.urgent : '#FFFFFF') : primary ? c.onPrimary : c.title;
  const bg = urgent ? (primary ? '#FFFFFF' : 'transparent') : primary ? c.primary : c.primaryContainer;
  return (
    <TouchableRipple
      onPress={onPress}
      disabled={busy || disabled}
      borderless
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: !!busy, disabled: !!disabled }}
      style={{ flex: 1, minHeight: 52, borderRadius: SHAPE.md, backgroundColor: bg, borderWidth: urgent && !primary ? 1 : 0, borderColor: '#FFFFFF', justifyContent: 'center', opacity: disabled ? 0.7 : 1 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12 }}>
        {busy ? <ActivityIndicator size="small" color={fg} /> : <SmartIcon name={icon} size={20} color={fg} />}
        <T variant="titleMedium" color={fg}>{label}</T>
      </View>
    </TouchableRipple>
  );
}

export function NoData({ text }: { text: string }) {
  const { c } = useM3();
  return (
    <View accessible accessibilityLabel={text} style={{ alignItems: 'center', paddingTop: 96, gap: 12 }}>
      <Round icon="search" size={72} iconSize={36} dim />
      <T variant="bodyLarge" color={c.onSurfaceVariant}>{text}</T>
    </View>
  );
}

// ---------- sheets ----------

/** MD3 modal bottom sheet: drag handle, 28 dp top corners, list items. */
export function OptionSheet({ visible, onClose, options }: { visible: boolean; onClose: () => void; options: { label: string; icon?: IconName; onPress: () => void }[] }) {
  const { c } = useM3();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.32)', justifyContent: 'flex-end' }} onPress={onClose} accessibilityLabel="close" accessibilityRole="button">
        <View accessibilityViewIsModal style={{ backgroundColor: c.surfaceContainerLow, borderTopLeftRadius: SHAPE.xl, borderTopRightRadius: SHAPE.xl, paddingBottom: insets.bottom + 8, overflow: 'hidden' }}>
          <View style={{ alignSelf: 'center', width: 32, height: 4, borderRadius: 2, backgroundColor: c.onSurfaceVariant, opacity: 0.4, marginTop: 12, marginBottom: 8 }} />
          {options.map(o => (
            <Row key={o.label} onPress={() => { onClose(); o.onPress(); }} label={o.label} minHeight={56}>
              {o.icon ? <SmartIcon name={o.icon} size={24} color={c.onSurfaceVariant} /> : null}
              <T variant="bodyLarge" style={{ flex: 1 }}>{o.label}</T>
            </Row>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}

// ---------- wheel picker ----------

const COPIES = 7;

/** One scrolling column with an MD3 selection pill behind the middle value. `loop` wraps 12→1 and 59→00. */
export function Wheel({ values, index, onChange, itemHeight, width = 72, label, loop = true }: {
  values: string[]; index: number; onChange: (i: number) => void; itemHeight: number; lineGap?: number; width?: number; label: string; loop?: boolean;
}) {
  const { c } = useM3();
  const n = values.length;
  const data = loop ? Array.from({ length: n * COPIES }, (_, i) => values[i % n]!) : values;
  const origin = loop ? Math.floor(COPIES / 2) * n : 0;
  const ref = useRef<ScrollViewInstance>(null);
  const settled = useRef(index);
  // While the user scrolls, `moving` follows the finger; otherwise the highlighted row is simply the value.
  const [moving, setMoving] = useState<number | null>(null);
  const shown = moving ?? origin + index;
  useEffect(() => {
    ref.current?.scrollTo({ y: (origin + index) * itemHeight, animated: false });
    settled.current = index;
  }, [index, itemHeight, origin]);
  const commit = (y: number) => {
    const raw = Math.min(data.length - 1, Math.max(0, Math.round(y / itemHeight)));
    const i = ((raw % n) + n) % n;
    if (loop && raw !== origin + i) ref.current?.scrollTo({ y: (origin + i) * itemHeight, animated: false });
    setMoving(null);
    if (i !== settled.current) { settled.current = i; onChange(i); }
  };
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: values[index] }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => onChange(((index + (e.nativeEvent.actionName === 'increment' ? 1 : -1)) % n + n) % n)}
      style={{ width, height: itemHeight * 3 }}
    >
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: itemHeight, height: itemHeight, borderRadius: SHAPE.md, backgroundColor: c.secondaryContainer }} />
      <ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        snapToInterval={itemHeight}
        decelerationRate="fast"
        scrollEventThrottle={32}
        onScroll={e => setMoving(Math.round(e.nativeEvent.contentOffset.y / itemHeight))}
        onMomentumScrollEnd={e => commit(e.nativeEvent.contentOffset.y)}
        onScrollEndDrag={e => commit(e.nativeEvent.contentOffset.y)}
        contentContainerStyle={{ paddingVertical: itemHeight }}
      >
        {data.map((v, i) => (
          <View key={i} style={{ height: itemHeight, alignItems: 'center', justifyContent: 'center' }}>
            <T variant={i === shown ? 'titleLarge' : 'bodyLarge'} color={i === shown ? c.onSecondaryContainer : c.onSurfaceVariant}>{v}</T>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
