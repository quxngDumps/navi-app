// Navi Safety, platform administrator: when the app opens (or comes back to the front) and devices are waiting for the
// setup wizard, say so. One button starts it; the X at the top right (or the back button) hides the prompt until the
// app is opened again. The waiting devices stay reachable from the Overview badge, Settings and the new-devices list.
// It is never shown over an incident screen, and a device that arrives after the X brings the prompt back.
import * as Haptics from 'expo-haptics';
import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useUnownedIncidents } from '@/components/IncidentBand';
import { SafetySymbolBox } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { PromptClose } from '@/components/safety/SetupParts';
import { Txt } from '@/components/ui';
import { useDevicesToSetup } from '@/hooks/queries';
import { promptIds, resetPromptSession, sessionSnoozed } from '@/lib/deviceSetup';
import { useTheme } from '@/theme';
import { EASE_OUT, useReducedMotion } from '@/theme/motion';

export { resetPromptSession };

const QUIET_ROUTES = ['/device-setup', '/assign-wearer', '/new-devices', '/sos', '/onboarding', '/sign-in'];

export function NewDevicePrompt() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const waiting = useDevicesToSetup().data ?? [];
  const reduced = useReducedMotion();
  // An emergency nobody has accepted comes first: never put a setup prompt in front of it.
  const emergencies = useUnownedIncidents().length > 0;
  const [, bump] = useState(0);

  const ids = promptIds(waiting.map(d => d.id), sessionSnoozed);
  const shown = ids.length > 0 && !emergencies && !QUIET_ROUTES.some(r => path.startsWith(r));

  // Calm dialog entrance from scale(0.95) + opacity: 0 on UI thread (never scale(0)).
  const enter = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (!shown) {
      enter.set(0);
      return;
    }
    if (reduced) {
      enter.set(1);
    } else {
      enter.set(0);
      enter.set(withTiming(1, { duration: 200, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
    }
  }, [shown, reduced, enter]);

  const cardAnimStyle = useAnimatedStyle(() => {
    const v = enter.get();
    return {
      opacity: v,
      transform: reduced ? [] : [{ scale: 0.95 + 0.05 * v }],
    };
  });

  if (!shown) return null;

  const close = () => {
    void Promise.resolve(Haptics.selectionAsync()).catch(() => undefined);
    ids.forEach(id => sessionSnoozed.add(id));
    bump(n => n + 1);
  };

  const start = () => {
    void Promise.resolve(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)).catch(() => undefined);
    // From here the wizard owns these devices; coming back from it must not raise the prompt again.
    ids.forEach(id => sessionSnoozed.add(id));
    bump(n => n + 1);
    router.push('/device-setup');
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={[styles.scrim, { paddingBottom: Math.max(insets.bottom + 16, 24) }]}>
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.card,
            { backgroundColor: c.surface, borderColor: c.border },
            cardAnimStyle,
          ]}
        >
          <View style={styles.headRow}>
            <SafetySymbolBox icon="watch" tone="navy" size={44} />
            <PromptClose label={t('nd_close')} onPress={close} />
          </View>

          <View style={styles.copyBlock}>
            <Txt variant="h3" accessibilityRole="header" accessibilityLiveRegion="polite" style={{ color: c.title }}>
              {t(ids.length === 1 ? 'nd_prompt_one' : 'nd_notice', { n: ids.length })}
            </Txt>
            <Txt variant="caption" style={[styles.desc, { color: c.text2 }]}>
              {t('nd_prompt_d')}
            </Txt>
          </View>

          <SafetyActionBtn variant="primary" icon="watch" label={t('nd_prompt_cta')} onPress={start} />

        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'center', paddingHorizontal: 20, backgroundColor: 'rgba(15,23,42,0.48)' },
  card: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    gap: 14,
    padding: 18,
    borderRadius: 18,
    borderCurve: 'continuous',
  },
  copyBlock: { gap: 4 },
  desc: { fontSize: 13.5, lineHeight: 19 },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
});
