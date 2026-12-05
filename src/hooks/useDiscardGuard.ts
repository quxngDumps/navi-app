// Leaving a form with unsaved edits asks first. `allowLeave()` lets a deliberate exit (after a save) through at once.
// Same behaviour as the Smart screens' guard, without depending on the Smart kit.
import { usePreventRemove } from 'expo-router';
import { useRef } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';

export function useDiscardGuard(dirty: boolean) {
  const { t } = useTranslation();
  const allowed = useRef(false);
  // `repeat` turns the guard off and redoes the navigation. Re-dispatching the action by hand is blocked again.
  usePreventRemove(dirty, ({ repeat }) => {
    if (allowed.current) return repeat();
    Alert.alert(t('discard_title'), t('discard_body'), [
      { text: t('discard_keep'), style: 'cancel' },
      { text: t('discard_confirm'), style: 'destructive', onPress: () => repeat() },
    ]);
  });
  return () => { allowed.current = true; };
}
