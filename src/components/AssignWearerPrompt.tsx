// Navi Safety, stage 2: when the app opens (or comes back to the front) and the company has devices that nobody wears,
// say so and offer "Gán người đeo". The X at the top right (or the back button) holds the devices that are waiting now
// until the app is opened again; a device that arrives later brings the prompt back. Never shown over an unaccepted incident, or while the stage 1 prompt is up.
import * as Haptics from 'expo-haptics';
import { router, usePathname } from 'expo-router';
import { Modal, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useState } from 'react';

import { useUnownedIncidents } from '@/components/IncidentBand';
import { SafetySymbolBox } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { PromptClose } from '@/components/safety/SetupParts';
import { Txt } from '@/components/ui';
import { useDevicesToSetup, useWearerQueue } from '@/hooks/queries';
import { wearerLater } from '@/lib/wearerQueue';
import { useTheme } from '@/theme';

const QUIET_ROUTES = ['/assign-wearer', '/device-setup', '/new-devices', '/sos', '/onboarding', '/sign-in'];

export function AssignWearerPrompt() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const waiting = useWearerQueue().data ?? [];
  const stage1 = (useDevicesToSetup().data ?? []).length > 0;
  const emergencies = useUnownedIncidents().length > 0;
  const [, bump] = useState(0);

  const ids = waiting.map(d => d.id).filter(id => !wearerLater.has(id));
  const shown = ids.length > 0 && !stage1 && !emergencies && !QUIET_ROUTES.some(r => path.startsWith(r));
  if (!shown) return null;

  const close = () => {
    void Promise.resolve(Haptics.selectionAsync()).catch(() => undefined);
    ids.forEach(id => wearerLater.add(id));
    bump(n => n + 1);
  };
  const start = () => {
    void Promise.resolve(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)).catch(() => undefined);
    // From here the screen owns these devices; coming back from it must not raise the prompt again.
    ids.forEach(id => wearerLater.add(id));
    bump(n => n + 1);
    router.push('/assign-wearer');
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={[styles.scrim, { paddingBottom: Math.max(insets.bottom + 16, 24) }]}>
        <View accessibilityViewIsModal style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.headRow}>
            <SafetySymbolBox icon="users" tone="navy" size={44} />
            <PromptClose label={t('nd_close')} onPress={close} />
          </View>
          <View style={styles.copyBlock}>
            <Txt variant="h3" accessibilityRole="header" accessibilityLiveRegion="polite" style={{ color: c.title }}>
              {t('aw_notice', { n: ids.length })}
            </Txt>
            <Txt variant="caption" style={[styles.desc, { color: c.text2 }]}>{t('aw_prompt_d')}</Txt>
          </View>
          <SafetyActionBtn variant="primary" icon="users" label={t('aw_prompt_cta')} onPress={start} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'center', paddingHorizontal: 20, backgroundColor: 'rgba(15,23,42,0.48)' },
  card: { width: '100%', maxWidth: 420, alignSelf: 'center', gap: 14, padding: 18, borderRadius: 18, borderCurve: 'continuous' },
  copyBlock: { gap: 4 },
  desc: { fontSize: 13.5, lineHeight: 19 },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
});
