// Pieces shared by the onboarding and device-assignment flows of Navi Safety:
// stage 1 (/device-setup), stage 2 (/assign-wearer), and the Waiting Devices sheet (/new-devices).
import * as Haptics from 'expo-haptics';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { PhIcon } from '@/components/safety/PhIcon';
import { Txt } from '@/components/ui';
import { TOUCH, useTheme } from '@/theme';
import { EASE_IN_OUT, EASE_OUT, useAppActive, useReducedMotion } from '@/theme/motion';
import type { PhName } from '@/theme/phosphor';

const HAIR = StyleSheet.hairlineWidth;

export const tickHaptic = () => {
  void Promise.resolve(Haptics.selectionAsync()).catch(() => undefined);
};
export const impactLight = () => {
  void Promise.resolve(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)).catch(() => undefined);
};
export const notifySuccess = () => {
  void Promise.resolve(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)).catch(() => undefined);
};
export const notifyError = () => {
  void Promise.resolve(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)).catch(() => undefined);
};

/** Tactile hardware-ring trigger with subtle UI-thread pulse while the command is in flight. */
export function RingButton({
  label,
  accessibilityHint,
  ringing,
  done,
  compact,
  onPress,
}: {
  label: string;
  accessibilityHint?: string;
  ringing: boolean;
  done?: boolean;
  compact?: boolean;
  onPress: () => void;
}) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const active = useAppActive();
  const pulse = useSharedValue(0);
  const pressed = useSharedValue(0);

  useEffect(() => {
    if (ringing && active && !reduced) {
      pulse.set(withRepeat(withTiming(1, { duration: 750, easing: EASE_IN_OUT }), -1, true));
    } else {
      pulse.set(withTiming(0, { duration: 140, easing: EASE_OUT }));
    }
  }, [ringing, active, reduced, pulse]);

  const btnStyle = useAnimatedStyle(() => {
    const p = pressed.get();
    return {
      opacity: 1 - p * 0.14,
      transform: reduced ? [] : [{ scale: 1 - p * 0.03 }],
    };
  });

  const ringHaloStyle = useAnimatedStyle(() => {
    const v = pulse.get();
    return {
      opacity: v * 0.22,
      transform: [{ scale: 1 + v * 0.16 }],
    };
  });

  return (
    <Animated.View style={btnStyle}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ busy: ringing, disabled: ringing }}
        disabled={ringing}
        hitSlop={compact ? 4 : undefined}
        pressRetentionOffset={{ top: 10, bottom: 10, left: 10, right: 10 }}
        onPress={onPress}
        onPressIn={() => {
          pressed.set(withTiming(1, { duration: 110, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
        }}
        onPressOut={() => {
          pressed.set(withTiming(0, { duration: 140, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
        }}
        style={[
          styles.ringBtn,
          compact ? styles.ringBtnCompact : styles.ringBtnFull,
          {
            backgroundColor: done ? c.safeWeak : c.surface,
            borderColor: done ? c.ok : c.border,
          },
        ]}
      >
        <View style={styles.ringIconWrap} accessible={false}>
          <Animated.View style={[styles.ringHalo, { backgroundColor: c.accent }, ringHaloStyle]} />
          {ringing ? (
            <ActivityIndicator size="small" color={c.title} />
          ) : (
            <PhIcon name={done ? 'check' : 'bell'} size={15} color={done ? c.ok : c.title} />
          )}
        </View>
        <Txt
          variant="caption"
          weight="semibold"
          numberOfLines={1}
          style={[styles.ringBtnLabel, { color: done ? c.ok : c.title }]}
        >
          {label}
        </Txt>
      </Pressable>
    </Animated.View>
  );
}

/** Crisp labelled native TextInput with optional leading glyph and clear button. */
export function SetupInput({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  multiline,
  keyboardType,
  autoCapitalize,
  autoCorrect,
  maxLength,
  leadingIcon,
  clearable,
  clearLabel,
  hideLabel,
  returnKeyType,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  error?: string | null;
  multiline?: boolean;
  keyboardType?: 'default' | 'phone-pad' | 'number-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words';
  autoCorrect?: boolean;
  maxLength?: number;
  leadingIcon?: PhName;
  clearable?: boolean;
  clearLabel?: string;
  hideLabel?: boolean;
  returnKeyType?: 'done' | 'search' | 'next';
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.fieldWrap}>
      {!hideLabel ? (
        <Txt variant="caption" weight="semibold" style={{ color: error ? c.sosText : c.text2 }}>
          {label}
        </Txt>
      ) : null}
      <View
        style={[
          styles.inputBox,
          multiline && styles.inputBoxMultiline,
          {
            backgroundColor: c.bg,
            borderColor: error ? c.sosFill : focused ? c.accent : c.border,
            borderWidth: error || focused ? 1.5 : 1,
          },
        ]}
      >
        {leadingIcon ? (
          <View style={styles.inputIcon} accessible={false}>
            <PhIcon name={leadingIcon} size={16} color={c.text2} />
          </View>
        ) : null}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={c.text2}
          accessibilityLabel={label}
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : 'center'}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          maxLength={maxLength}
          returnKeyType={returnKeyType}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[
            styles.input,
            multiline && styles.inputMultiline,
            { color: c.title },
          ]}
        />
        {clearable && value.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={clearLabel ?? t('clear_input')}
            hitSlop={10}
            onPress={() => onChangeText('')}
            style={styles.clearBtn}
            className="active:opacity-60"
          >
            <PhIcon name="close" size={15} color={c.text2} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Txt variant="caption" style={{ color: c.sosText }} accessibilityLiveRegion="polite">
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

/** Tactile single-select option choices: flush hairline list for 1 column, crisp tiles for 2 columns. */
export function OptionGrid<V extends string>({
  label,
  value,
  options,
  onChange,
  columns = 2,
}: {
  label: string;
  value: V;
  options: { value: V; label: string }[];
  onChange: (v: V) => void;
  columns?: 1 | 2;
}) {
  const { c } = useTheme();

  if (columns === 1) {
    return (
      <View
        style={[styles.optionList, { borderColor: c.border, backgroundColor: c.surface }]}
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
      >
        {options.map((opt, idx) => {
          const selected = opt.value === value;
          return (
            <Pressable
              key={opt.value}
              accessibilityRole="radio"
              accessibilityLabel={opt.label}
              accessibilityState={{ checked: selected }}
              onPress={() => {
                if (!selected) {
                  tickHaptic();
                  onChange(opt.value);
                }
              }}
              className="active:opacity-80"
              style={[
                styles.optionListRow,
                idx > 0 && { borderTopWidth: HAIR, borderTopColor: c.border },
                { backgroundColor: selected ? c.accentWeak : c.surface },
              ]}
            >
              <Txt
                variant="caption"
                weight={selected ? 'semibold' : 'medium'}
                numberOfLines={2}
                style={[styles.optionLabel, { color: selected ? c.title : c.text }]}
              >
                {opt.label}
              </Txt>
              <RadioDot selected={selected} />
            </Pressable>
          );
        })}
      </View>
    );
  }

  return (
    <View style={styles.optionGrid} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map(opt => {
        const selected = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="radio"
            accessibilityLabel={opt.label}
            accessibilityState={{ checked: selected }}
            onPress={() => {
              if (!selected) {
                tickHaptic();
                onChange(opt.value);
              }
            }}
            className="active:opacity-80"
            style={[
              styles.optionBtn,
              styles.optionHalf,
              {
                backgroundColor: selected ? c.accentWeak : c.surface,
                borderColor: selected ? c.accent : c.border,
                borderWidth: selected ? 1.5 : 1,
              },
            ]}
          >
            <RadioDot selected={selected} />
            <Txt
              variant="caption"
              weight={selected ? 'semibold' : 'medium'}
              numberOfLines={2}
              style={[styles.optionLabel, { color: selected ? c.title : c.text }]}
            >
              {opt.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Flush contacts-style row for picking a worker inside /assign-wearer or AssignDeviceSheet. */
export function PersonPickerRow({
  name,
  detail,
  deviceCount = 0,
  selected,
  first,
  right,
  onPress,
}: {
  name: string;
  detail?: string | null;
  deviceCount?: number;
  selected?: boolean;
  first?: boolean;
  right?: ReactNode;
  onPress?: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const initial = name.trim().slice(0, 1).toUpperCase() || '?';
  const deviceNote = deviceCount > 0 ? t('aw_has_devices', { n: deviceCount }) : null;

  const content = (
    <View
      style={[
        styles.personRow,
        !first && { borderTopWidth: HAIR, borderTopColor: c.border },
        { backgroundColor: selected ? c.accentWeak : c.surface },
      ]}
    >
      <View
        accessible={false}
        style={[
          styles.avatar,
          { backgroundColor: selected ? c.accent : c.accentWeak },
        ]}
      >
        <Txt weight="bold" style={[styles.avatarText, { color: selected ? c.onAccent : c.title }]}>
          {initial}
        </Txt>
      </View>
      <View style={styles.flex}>
        <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 15, lineHeight: 20 }}>
          {name}
        </Txt>
        {detail ? (
          <Txt variant="caption" numberOfLines={1} style={{ color: c.text2, fontSize: 13, lineHeight: 18 }}>
            {detail}
          </Txt>
        ) : null}
        {deviceNote ? (
          <View style={styles.deviceNoteRow}>
            <PhIcon name="watch" size={12} color={c.warn} />
            <Txt variant="caption" numberOfLines={1} style={{ color: c.warn, fontSize: 12.5, lineHeight: 17 }}>
              {deviceNote}
            </Txt>
          </View>
        ) : null}
      </View>
      {right !== undefined ? right : <RadioDot selected={!!selected} />}
    </View>
  );

  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: !!selected }}
      accessibilityLabel={[name, detail, deviceNote].filter(Boolean).join(', ')}
      onPress={onPress}
      className="active:opacity-75"
    >
      {content}
    </Pressable>
  );
}

function RadioDot({ selected }: { selected: boolean }) {
  const { c } = useTheme();
  return (
    <View
      accessible={false}
      style={[
        styles.optionRadio,
        {
          borderColor: selected ? c.accent : c.borderStrong,
          backgroundColor: selected ? c.accent : 'transparent',
        },
      ]}
    >
      {selected ? <PhIcon name="check" size={12} color={c.onAccent} /> : null}
    </View>
  );
}

/** The close X at the top right of the two setup popups: it hides the popup for this app session and nothing more. */
export function PromptClose({ label, onPress }: { label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      className="active:opacity-60"
      style={styles.promptClose}
    >
      <PhIcon name="close" size={20} color={c.text2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  ringBtn: {
    borderWidth: 1,
    minHeight: 44,
    borderRadius: 10,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ringBtnCompact: { paddingHorizontal: 12, minHeight: 44 },
  ringBtnFull: { paddingHorizontal: 14, minHeight: 46 },
  ringBtnLabel: { fontSize: 13.5, lineHeight: 18 },
  ringIconWrap: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  ringHalo: { position: 'absolute', width: 22, height: 22, borderRadius: 11 },

  fieldWrap: { gap: 6 },
  inputBox: {
    minHeight: TOUCH,
    borderRadius: 12,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inputBoxMultiline: { minHeight: 88, alignItems: 'flex-start', paddingVertical: 8 },
  inputIcon: { justifyContent: 'center', alignItems: 'center' },
  input: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 10,
    fontSize: 15,
    lineHeight: 20,
  },
  inputMultiline: { minHeight: 72, paddingVertical: 2 },
  clearBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },

  optionList: {
    borderWidth: HAIR,
    borderRadius: 12,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  optionListRow: {
    minHeight: TOUCH,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  optionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optionBtn: {
    minHeight: TOUCH,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  optionHalf: { width: '48.5%', flexGrow: 1 },
  optionRadio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  optionLabel: { flex: 1, fontSize: 13.5, lineHeight: 18 },

  personRow: {
    minHeight: 60,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarText: { fontSize: 15, lineHeight: 18 },
  deviceNoteRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },

  promptClose: { width: TOUCH, height: TOUCH, marginTop: -8, marginRight: -8, alignItems: 'center', justifyContent: 'center' },
});
