import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Slot } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PhoneSheetHost } from '@/components/PhoneSheet';
import { ToastHost } from '@/components/Toast';
import { SessionProvider, useSession } from '@/session/session';
import { PaperThemeProvider } from '@/theme/PaperThemeProvider';

function Ready() {
  const { session } = useSession();
  return session.status === 'signedIn' ? <><Slot /><PhoneSheetHost /><ToastHost /></> : null;
}

/** A fresh query cache per scenario so a previous screen test cannot supply its alarm rows. */
export function renderFakeApp(initialUrl: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Root() {
    useEffect(() => () => client.clear(), []);
    return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><QueryClientProvider client={client}><SessionProvider><PaperThemeProvider><BottomSheetModalProvider><Ready /></BottomSheetModalProvider></PaperThemeProvider></SessionProvider></QueryClientProvider></SafeAreaProvider></GestureHandlerRootView>;
  }
  return renderRouter({ appDir: './src/app', overrides: { _layout: Root } }, { initialUrl });
}
