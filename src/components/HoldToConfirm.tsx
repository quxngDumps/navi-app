// A deliberate, high-consequence action: press and hold until the bar fills. Prevents an accidental tap closing an
// incident, without a confirmation dialog that people tap through. Screen readers get a plain "activate" action that
// asks once in a system dialog, because a long press is not reliable with assistive technology.
import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { hapticImpact, hapticNotify } from '@/platform/haptics';
import { radius, TOUCH, useTheme } from '@/theme';
import { useReducedMotion } from '@/theme/motion';

import { Txt } from './ui';

export const HOLD_MS = 1200;
const HOLD_RETENTION = { top: 16, bottom: 16, left: 16, right: 16 };

export function HoldToConfirm({ label, onConfirm, disabled, tone = 'primary' }: { label: string; onConfirm: () => void; disabled?: boolean; tone?: 'primary' | 'danger' }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(0));
  const [holding, setHolding] = useState(false);
  const fired = useRef(false);

  const fireConfirm = () => {
    if (tone === 'danger') hapticImpact('medium');
    else hapticNotify('success');
    onConfirm();
  };

  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!disabled) return;
    clearTimeout(timer.current);
    progress.stopAnimation();
    progress.setValue(0);
  }, [disabled, progress]);

  const complete = () => {
    if (fired.current) return;
    fired.current = true;
    setHolding(false);
    progress.setValue(0);
    fireConfirm();
  };

  const start = () => {
    if (disabled) return;
    fired.current = false;
    setHolding(true);
    hapticImpact('light');
    if (reduced) {
      // No sweeping bar: the fill appears at once and the same hold time applies, so the action stays deliberate.
      progress.setValue(1);
      timer.current = setTimeout(complete, HOLD_MS);
      return;
    }
    Animated.timing(progress, { toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: true }).start(({ finished }) => {
      if (finished) complete();
    });
  };
  const cancel = () => {
    if (fired.current) return;
    clearTimeout(timer.current);
    setHolding(false);
    progress.stopAnimation();
    progress.setValue(0);
  };

  const fill = tone === 'danger' ? c.sosFill : c.accent;
  return (
    <Pressable
      disabled={disabled}
      pressRetentionOffset={HOLD_RETENTION}
      onPressIn={start}
      onPressOut={cancel}
      accessibilityRole="button"
      accessibilityLabel={t('inc_hold_a11y', { action: label })}
      accessibilityState={{ disabled: !!disabled }}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={() => Alert.alert(label, undefined, [{ text: t('cancel'), style: 'cancel' }, { text: label, onPress: fireConfirm }])}
      style={[styles.box, { borderColor: fill, backgroundColor: c.surface, opacity: disabled ? 0.5 : 1 }]}
    >
      <Animated.View pointerEvents="none" style={[styles.fill, { backgroundColor: fill, opacity: 0.16, transform: [{ scaleX: progress }] }]} />
      <View style={styles.text} pointerEvents="none">
        <Txt weight="semibold" style={{ color: fill }}>{label}</Txt>
        <Txt variant="caption" muted accessibilityLiveRegion="polite">{holding && !disabled ? t('inc_holding') : t('inc_hold')}</Txt>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { minHeight: TOUCH + 12, borderRadius: radius.control, borderCurve: 'continuous', borderWidth: 1.5, overflow: 'hidden', justifyContent: 'center' },
  // The fill grows from the left edge; transform keeps the animation off the layout thread.
  fill: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, transformOrigin: 'left center' },
  text: { alignItems: 'center', paddingVertical: 8, paddingHorizontal: 16 },
});
