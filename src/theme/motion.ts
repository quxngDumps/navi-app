import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { Easing, FadeIn, FadeOut, LinearTransition, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
export const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);

export const MOTION_EASING = EASE_OUT;
export const MOTION_FAST = 160;
export const MOTION_MEDIUM = 220;

export const SPRING_SNAPPY = { damping: 22, stiffness: 340, mass: 0.75 } as const;
export const SHEET_SPRING = { damping: 30, stiffness: 300, mass: 0.85, overshootClamping: true } as const;

export const layoutSpring = LinearTransition.springify().damping(24).stiffness(280).mass(0.8);
export const enterFade = FadeIn.duration(MOTION_FAST).easing(EASE_OUT);
export const exitFade = FadeOut.duration(120).easing(EASE_OUT);

// Default to still content until the OS preference has been read.
export const ReducedMotionContext = createContext(true);
export const useReducedMotion = () => useContext(ReducedMotionContext);

const subscribe = (notify: () => void) => {
  const subscription = AppState.addEventListener('change', notify);
  return () => subscription.remove();
};
const snapshot = () => AppState.currentState === 'active';
const serverSnapshot = () => false;

/** Native animation loops must stop when the app is backgrounded. */
export const useAppActive = () => useSyncExternalStore(subscribe, snapshot, serverSnapshot);

/** Subtle breathing opacity/scale for unowned critical alerts; halts when reduced motion or backgrounded. */
export function useUrgentPulse(enabled: boolean) {
  const reduced = useReducedMotion();
  const active = useAppActive();
  const pulse = useSharedValue(0);
  const run = enabled && active && !reduced;

  useEffect(() => {
    if (!run) {
      pulse.value = withTiming(0, { duration: 120 });
      return;
    }
    pulse.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.ease) }), -1, true);
  }, [run, pulse]);

  return useAnimatedStyle(() => ({
    opacity: 1 - pulse.value * 0.25,
    transform: [{ scale: 1 + pulse.value * 0.08 }],
  }));
}
