import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import type { WearerColor } from '@/lib/wearerIdentity';
import { useTheme } from '@/theme';
import { useAppActive, useReducedMotion } from '@/theme/motion';
import { Avatar, Icon } from '../parts';
import { Txt } from '../ui';

/** The design's map pin: the wearer's photo in a ring with radar waves and callout above. */
export function PhotoPin({
  photo,
  name,
  color,
  identityColor,
  stale,
  pulsing,
  calloutText,
  calloutSubtext,
}: {
  photo?: string;
  name: string;
  color?: string;
  identityColor?: WearerColor;
  stale?: boolean;
  pulsing?: boolean;
  calloutText?: string;
  calloutSubtext?: string;
}) {
  const { c } = useTheme();
  const status = color ?? '#2563EB';

  return (
    <View style={styles.pinWrapper} accessible={false}>
      {calloutText ? (
        <View style={styles.calloutContainer}>
          <View style={[styles.calloutCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={styles.calloutHeader}>
              <Txt weight="semibold" numberOfLines={2} style={[styles.calloutTitle, { color: c.title }]}>
                {calloutText}
              </Txt>
              <Icon name="chevron-right" size={16} color={c.text2} />
            </View>
            {calloutSubtext ? (
              <Txt variant="caption" style={[styles.calloutSubtext, { color: c.text2 }]}>
                {calloutSubtext}
              </Txt>
            ) : null}
          </View>
          <View style={[styles.calloutArrow, { borderTopColor: c.surface }]} />
        </View>
      ) : null}

      <View style={styles.avatarContainer}>
        {/* Radar concentric accuracy circles */}
        <View style={styles.radarOuter}>
          <View style={styles.radarInner} />
        </View>

        {pulsing && !stale ? <PinPulse color={status} /> : null}

        <View
          style={[
            styles.avatarBorder,
            { borderColor: stale ? c.text2 : status, backgroundColor: c.surface },
          ]}
        >
          <Avatar uri={photo} name={name} size={48} color={identityColor} ring={stale ? c.text2 : undefined} />
        </View>

        {stale ? (
          <View
            testID="photo-pin-stale"
            style={[styles.staleBadge, { backgroundColor: c.surface, borderColor: c.text2 }]}
          >
            <Icon name="clock-outline" size={16} color={c.text2} />
          </View>
        ) : null}

        {/* Pointer dot underneath */}
        <View
          style={[
            styles.pointerDot,
            { backgroundColor: stale ? c.text2 : status },
          ]}
        />
      </View>
    </View>
  );
}

/** "Định vị ngay" running: a ring spreading out from the photo pin until the new position arrives. */
function PinPulse({ color }: { color: string }) {
  const reduced = useReducedMotion();
  const active = useAppActive();
  const [v] = useState(() => new Animated.Value(0));
  const animate = active && !reduced;
  useEffect(() => {
    if (!animate) return;
    v.setValue(0);
    const loop = Animated.loop(
      Animated.timing(v, {
        toValue: 1,
        duration: 1400,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
        isInteraction: false,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [v, animate]);
  if (!animate) return null;
  return (
    <Animated.View
      style={[
        styles.pinPulse,
        {
          borderColor: color,
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 2.2] }) }],
        },
      ]}
    />
  );
}

export function PulseDot({ animate }: { animate: boolean }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!animate) return;
    v.setValue(0);
    const loop = Animated.loop(
      Animated.timing(v, {
        toValue: 1,
        duration: 2200,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
        isInteraction: false,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [v, animate]);
  return (
    <View className="h-11 w-11 items-center justify-center" accessible={false}>
      {animate ? (
        <Animated.View
          className="absolute h-11 w-11 rounded-full bg-accent"
          style={[
            {
              opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
              transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.3] }) }],
            },
          ]}
        />
      ) : null}
      <View className="h-[18px] w-[18px] rounded-full border-[3px] border-white bg-accent elevation-3" />
    </View>
  );
}

const styles = StyleSheet.create({
  pinWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  calloutContainer: {
    alignItems: 'center',
    marginBottom: 4,
  },
  calloutCard: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    maxWidth: 220,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 4,
  },
  calloutHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  calloutTitle: {
    fontSize: 12,
    lineHeight: 16,
    flexShrink: 1,
  },
  calloutSubtext: {
    fontSize: 11,
    lineHeight: 14,
    marginTop: 2,
  },
  calloutArrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 6,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    alignSelf: 'center',
  },
  avatarContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  radarOuter: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(37, 99, 235, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: -1,
  },
  radarInner: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(37, 99, 235, 0.18)',
  },
  avatarBorder: {
    borderRadius: 30,
    borderWidth: 3,
    padding: 1,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  staleBadge: {
    position: 'absolute',
    right: -2,
    bottom: 10,
    padding: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  pointerDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    marginTop: 2,
    elevation: 3,
  },
  pinPulse: {
    position: 'absolute',
    top: 0,
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
  },
});
