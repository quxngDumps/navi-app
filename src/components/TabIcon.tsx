import { useEffect } from 'react';
import { StyleSheet, View, type ColorValue } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/parts';
import { PhIcon } from '@/components/safety/PhIcon';
import { useTheme } from '@/theme';
import { useReducedMotion } from '@/theme/motion';
import type { PhName } from '@/theme/phosphor';

/** The selection pill settles into place on the UI thread; labels and the navigation target stay still. */
export function TabIcon({ on, off, ph, color, size, focused }: { on: IconName; off: IconName; ph?: PhName; color: ColorValue; size: number; focused: boolean }) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const selection = useSharedValue(focused ? 1 : 0);

  useEffect(() => {
    const target = focused ? 1 : 0;
    selection.value = reduced ? target : withTiming(target, { duration: focused ? 180 : 110, easing: Easing.out(Easing.cubic) });
  }, [focused, reduced, selection]);

  const pillStyle = useAnimatedStyle(() => ({
    opacity: selection.value,
    transform: [{ scaleX: 0.65 + 0.35 * selection.value }],
  }));

  const iconColor = typeof color === 'string' ? color : undefined;
  return (
    <View style={styles.icon}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.pill, { backgroundColor: c.accentWeak }, pillStyle]} />
      {ph ? <PhIcon name={ph} fill={focused} color={iconColor} size={size} /> : <Icon name={focused ? on : off} color={iconColor} size={size} />}
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 56, minHeight: 32, alignItems: 'center', justifyContent: 'center' },
  pill: { borderRadius: 16 },
});
