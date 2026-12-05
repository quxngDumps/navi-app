import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useReducedMotion } from '@/theme/motion';

import { Icon } from './parts';
import { Txt } from './ui';

export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();
  const deg = useSharedValue(0);
  useEffect(() => {
    const target = open ? 180 : 0;
    deg.set(reduced ? target : withTiming(target, { duration: 180, easing: Easing.out(Easing.cubic) }));
  }, [open, reduced, deg]);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${deg.value}deg` }] }));
  return <View className="gap-3">
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }} onPress={() => setOpen(v => !v)} className="min-h-touch flex-row items-center gap-3 px-1">
      <Txt weight="semibold" className="flex-1">{title}</Txt>
      <Animated.View style={iconStyle}>
        <Icon name="chevron-down" />
      </Animated.View>
    </Pressable>
    {open ? children : null}
  </View>;
}
