// Leaving a form with unsaved edits asks first. `allowLeave()` lets a deliberate exit (after a save) through at once.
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
    Alert.alert(t('sm_discard_title'), t('sm_discard_body'), [
      { text: t('sm_keep'), style: 'cancel' },
      { text: t('sm_discard'), style: 'destructive', onPress: () => repeat() },
    ]);
  });
  return () => { allowed.current = true; };
}
