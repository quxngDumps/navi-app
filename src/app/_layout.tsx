// Registers the background alert task at module scope (required by expo-task-manager), then sets up fonts, the
// encrypted cache, the persisted query cache, the session and the protected routes.
import '../../global.css';
import '@/alerts/task';

import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { focusManager, QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PhoneSheetHost } from '@/components/PhoneSheet';
import { ToastHost } from '@/components/Toast';
import { initI18n } from '@/i18n';
import { isPersistAllowed } from '@/session/persistGate';
import { SessionProvider, useSession } from '@/session/session';
import { openCache } from '@/storage/cache';
import type { KV } from '@/storage/kv';
import { useTheme } from '@/theme';
import { paletteVars } from '@/theme/nativeVars';
import { PaperThemeProvider } from '@/theme/PaperThemeProvider';

initI18n();
void SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 10_000,
      gcTime: 24 * 3600_000, // keep for the persisted cache
      refetchOnWindowFocus: true,
    },
  },
});

// React Native has no window focus: refetch when the app comes back to the foreground.
AppState.addEventListener('change', s => {
  if (Platform.OS !== 'web') focusManager.setFocused(s === 'active');
});

// Only screen data that helps an instant/offline start is persisted (in the encrypted cache).
const PERSISTED = new Set(['devices', 'device', 'alarms', 'zoneEvents', 'state', 'zones', 'health', 'settings', 'beacons', 'wifi-anchors']);

function makePersister(cache: KV) {
  return createAsyncStoragePersister({
    key: 'rq.v1',
    storage: {
      getItem: k => cache.getString(k) ?? null,
      setItem: (k, v) => cache.set(k, v),
      removeItem: k => cache.remove(k),
    },
    throttleTime: 2000,
  });
}

const FONT_MAP = {
  // Icon glyphs need their font even when iOS text uses the system font.
  ...MaterialCommunityIcons.font,
  ...MaterialIcons.font,
  Phosphor: require('../../assets/fonts/Phosphor.ttf'),
  'Phosphor-Fill': require('../../assets/fonts/Phosphor-Fill.ttf'),
  ...(Platform.OS === 'ios' ? {} : {
    'Inter-Regular': require('../../assets/fonts/Inter-Regular.ttf'),
    'Inter-Medium': require('../../assets/fonts/Inter-Medium.ttf'),
    'Inter-SemiBold': require('../../assets/fonts/Inter-SemiBold.ttf'),
    'Inter-Bold': require('../../assets/fonts/Inter-Bold.ttf'),
  }),
};

const NOOP_PERSIST_OPTIONS = { persister: makeNoopPersister() };

function RootStack({ fontsReady }: { fontsReady: boolean }) {
  const { session } = useSession();
  const { c, isDark } = useTheme();
  const ready = fontsReady && session.status !== 'loading';

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  if (!ready) return null;
  const signedIn = session.status === 'signedIn';
  return (
    <View style={{ flex: 1 }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
      </Stack>
      <PhoneSheetHost />
      <ToastHost />
    </View>
  );
}

/** Mirrors the active product palette into the CSS variables NativeWind classes read. */
function PaletteScope({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  return <View style={[{ flex: 1 }, paletteVars(c)]}>{children}</View>;
}

export default function RootLayout() {
  const [persister, setPersister] = useState<ReturnType<typeof makePersister> | null>(null);
  const [cacheFailed, setCacheFailed] = useState(false);
  const [fontsLoaded, fontError] = useFonts(FONT_MAP);
  const fontsReady = fontsLoaded || !!fontError;

  useEffect(() => {
    if (fontError) console.warn('NaviCare could not load its bundled fonts', fontError);
  }, [fontError]);

  useEffect(() => {
    openCache()
      .then(cache => setPersister(makePersister(cache)))
      .catch(() => setCacheFailed(true)); // no persisted cache then; the app still works
  }, []);

  const persistOptions = useMemo(
    () =>
      persister
        ? {
            persister,
            maxAge: 24 * 3600_000,
            dehydrateOptions: {
              shouldDehydrateQuery: (q: { state: { status: string }; queryKey: readonly unknown[] }) =>
                isPersistAllowed() && q.state.status === 'success' && PERSISTED.has(String(q.queryKey[0])),
            },
          }
        : NOOP_PERSIST_OPTIONS,
    [persister],
  );

  if (!persister && !cacheFailed) return null;

  // The palette variables wrap the providers, so sheets and menus that render through a portal still read them.
  const content = (
    <SessionProvider>
      <PaletteScope>
        <PaperThemeProvider>
          <BottomSheetModalProvider>
            <RootStack fontsReady={fontsReady} />
          </BottomSheetModalProvider>
        </PaperThemeProvider>
      </PaletteScope>
    </SessionProvider>
  );

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
          {content}
        </PersistQueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function makeNoopPersister() {
  return createAsyncStoragePersister({ storage: null });
}
