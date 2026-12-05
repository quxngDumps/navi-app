// The Smart layout: a plain stack (no tabs). Hub → devices → device map → settings, with its theme and snackbar.
import { Stack } from 'expo-router';
import { PaperProvider } from 'react-native-paper';

import { useM3 } from '@/smart/m3';
import { SnackHost } from '@/smart/snack';

export default function SmartLayout() {
  const { c, paper } = useM3();
  return (
    <PaperProvider theme={paper}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.surface }, animation: 'default' }} />
      <SnackHost />
    </PaperProvider>
  );
}
