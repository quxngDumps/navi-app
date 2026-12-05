// Tactile feedback helpers via expo-haptics. Kept centralized so callers stay concise and web/unsupported hardware
// degrade silently without blocking user actions.
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

export function hapticSelection() {
  if (Platform.OS === 'web') return;
  void Haptics.selectionAsync().catch(() => undefined);
}

export function hapticImpact(style: 'light' | 'medium' = 'light') {
  if (Platform.OS === 'web') return;
  const kind = style === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light;
  void Haptics.impactAsync(kind).catch(() => undefined);
}

export function hapticNotify(kind: 'success' | 'error' = 'success') {
  if (Platform.OS === 'web') return;
  const type = kind === 'error' ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success;
  void Haptics.notificationAsync(type).catch(() => undefined);
}
