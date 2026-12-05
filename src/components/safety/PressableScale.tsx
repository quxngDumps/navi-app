// A pressable that gives under the finger: it shrinks to 97% on press-in and eases back on release, and its fill and border
// ease between states (a chip turning on). Feedback is on press-in, not on release, so it never feels dead. The motion runs
// on the UI thread as a Reanimated CSS transition; reduced motion keeps the colour change and drops the shrink.
import type { ReactNode } from 'react';
import { Pressable, type AccessibilityRole, type AccessibilityState, type Insets, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { EASE_OUT, SPRING_SNAPPY, useReducedMotion } from '@/theme/motion';

const PRESS_IN = { duration: 90, easing: EASE_OUT, reduceMotion: ReduceMotion.System };
const PRESS_OUT = { ...SPRING_SNAPPY, reduceMotion: ReduceMotion.System };
const PRESS_RETENTION: Insets = { top: 10, bottom: 10, left: 10, right: 10 };
const COLOR_TRANSITION = { transitionProperty: ['backgroundColor', 'borderColor'] as ('backgroundColor' | 'borderColor')[], transitionDuration: 130, transitionTimingFunction: 'ease-out' as const };

export function PressableScale({
  onPress,
  children,
  style,
  hitSlop,
  disabled,
  accessibilityLabel,
  accessibilityRole = 'button',
  accessibilityState,
  testID,
}: {
  onPress?: () => void;
  children: ReactNode;
  /** The visible box (fill, border, radius, padding). It is the layer that shrinks and changes colour. */
  style?: StyleProp<ViewStyle>;
  hitSlop?: number | Insets;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
  testID?: string;
}) {
  const reduced = useReducedMotion();
  const pressed = useSharedValue(0);
  const animStyle = useAnimatedStyle(() => ({
    transform: reduced ? [] : [{ scale: 1 - pressed.get() * 0.03 }],
  }));
  return (
    <Pressable
      testID={testID}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      disabled={disabled}
      hitSlop={hitSlop}
      pressRetentionOffset={PRESS_RETENTION}
      onPress={onPress}
      onPressIn={() => { pressed.set(withTiming(1, PRESS_IN)); }}
      onPressOut={() => { pressed.set(withSpring(0, PRESS_OUT)); }}
    >
      <Animated.View style={[style, animStyle, COLOR_TRANSITION]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}
