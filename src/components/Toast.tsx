// Short messages at the bottom of the screen (errors stay longer), swipe left to dismiss. Callable from anywhere, including job callbacks.
import { useMemo } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Toaster, toast as sonner } from 'sonner-native';

import { PhIcon } from '@/components/safety/PhIcon';
import { font, useTheme } from '@/theme';

type ToastOptions = {
  /** A tap target inside the toast, e.g. "Hoàn tác". */
  action?: { label: string; onPress: () => void };
  /** A toast with the same id replaces the one on screen, e.g. one form's validation message. */
  id?: string;
};

export function toast(text: string, error = false, options?: ToastOptions) {
  AccessibilityInfo.announceForAccessibility(text);
  const data = {
    duration: error ? 2800 : 1800,
    action: options?.action ? { label: options.action.label, onClick: options.action.onPress } : undefined,
    ...(options?.id ? { id: options.id } : null),
  };
  if (error) sonner.error(text, data);
  else sonner(text, data);
}

export function ToastHost() {
  const insets = useSafeAreaInsets();
  const { c, isDark } = useTheme();
  const icons = useMemo(() => ({ info: null, error: <PhIcon name="warning" size={20} color={c.bg} /> }), [c.bg]);
  const toastOptions = useMemo(() => ({
    style: { backgroundColor: c.text, borderColor: c.text },
    titleStyle: { color: c.bg, fontFamily: font.medium, fontSize: 15 },
    actionButtonStyle: { backgroundColor: c.bg, borderRadius: 10, minHeight: 48, justifyContent: 'center' as const },
    actionButtonTextStyle: { color: c.text, fontFamily: font.semibold },
    error: { backgroundColor: c.bad, borderColor: c.bad },
  }), [c.bad, c.bg, c.text]);
  return (
    <Toaster
      position="bottom-center"
      theme={isDark ? 'dark' : 'light'}
      offset={insets.bottom + 72}
      visibleToasts={1}
      swipeToDismissDirection="left"
      // The built-in error icon is red, which vanishes on the red error toast: draw one in the text colour instead.
      icons={icons}
      toastOptions={toastOptions}
    />
  );
}
