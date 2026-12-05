require('react-native-gesture-handler/jestSetup');

// Placeholder server addresses. The real ones come from .env and never appear in the source.
{
  const Constants = require('expo-constants').default;
  Constants.expoConfig = Constants.expoConfig ?? {};
  Constants.expoConfig.extra = Object.assign(Constants.expoConfig.extra ?? {}, {
    defaultServer: 'https://app.example.test',
    deviceServerHost: 'device.example.test',
    deviceServerPort: 40000,
    vendorServerHost: 'vendor.example.test',
    vendorServerPort: 6060,
  });
}

// In-memory SecureStore for tests (the native module is not available under Jest).
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    AFTER_FIRST_UNLOCK: 0,
    getItemAsync: jest.fn(async (k: string) => store.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => {
      store.set(k, v);
    }),
    deleteItemAsync: jest.fn(async (k: string) => {
      store.delete(k);
    }),
    __store: store,
  };
});

// In-memory MMKV (its Nitro native module is not available under Jest).
jest.mock('react-native-mmkv', () => {
  const instances = new Map<string, Map<string, string | number | boolean>>();
  return {
    createMMKV: ({ id }: { id: string }) => {
      const m = instances.get(id) ?? new Map<string, string | number | boolean>();
      instances.set(id, m);
      return {
        set: (k: string, v: string | number | boolean) => m.set(k, v),
        getString: (k: string) => {
          const v = m.get(k);
          return typeof v === 'string' ? v : undefined;
        },
        getNumber: (k: string) => {
          const v = m.get(k);
          return typeof v === 'number' ? v : undefined;
        },
        getBoolean: (k: string) => {
          const v = m.get(k);
          return typeof v === 'boolean' ? v : undefined;
        },
        contains: (k: string) => m.has(k),
        remove: (k: string) => m.delete(k),
        getAllKeys: () => [...m.keys()],
        clearAll: () => m.clear(),
      };
    },
  };
});

// MapLibre is a native view; under Jest render plain Views so screens can be tested.
jest.mock('@maplibre/maplibre-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Passthrough = ({ children }: { children?: unknown }) => React.createElement(View, null, children);
  return { Map: Passthrough, Camera: () => null, GeoJSONSource: Passthrough, Layer: () => null, Images: () => null, Marker: Passthrough };
});

// Notifications and background tasks are native; record calls instead.
jest.mock('expo-notifications', () => ({
  AndroidAudioUsage: { ALARM: 4, NOTIFICATION: 5 },
  AndroidAudioContentType: { SONIFICATION: 4 },
  AndroidImportance: { DEFAULT: 5, HIGH: 6, MAX: 7 },
  AndroidNotificationVisibility: { PUBLIC: 1, PRIVATE: 2 },
  AndroidNotificationPriority: { DEFAULT: 'default', MAX: 'max' },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  scheduleNotificationAsync: jest.fn(async () => 'id'),
  getPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted', canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted', canAskAgain: true })),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: 'ExponentPushToken[test]' })),
  getDevicePushTokenAsync: jest.fn(async () => ({ type: 'android', data: 'fcm-test-token' })),
  addPushTokenListener: jest.fn(() => ({ remove: jest.fn() })),
  dismissAllNotificationsAsync: jest.fn(async () => undefined),
  clearLastNotificationResponseAsync: jest.fn(async () => undefined),
  useLastNotificationResponse: () => undefined,
}));

jest.mock('expo-task-manager', () => ({
  defineTask: jest.fn(),
  isTaskRegisteredAsync: jest.fn(async () => false),
}));

jest.mock('expo-background-task', () => ({
  BackgroundTaskResult: { Success: 1, Failed: 2 },
  BackgroundTaskStatus: { Restricted: 1, Available: 2 },
  getStatusAsync: jest.fn(async () => 2),
  registerTaskAsync: jest.fn(async () => undefined),
  unregisterTaskAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-intent-launcher', () => ({ startActivityAsync: jest.fn(async () => ({ resultCode: 0 })) }));

// One shared player, so tests can see whether the emergency ring is playing.
jest.mock('expo-audio', () => {
  const player = { loop: false, volume: 1, play: jest.fn(), pause: jest.fn(), seekTo: jest.fn(async () => undefined), remove: jest.fn() };
  return { __player: player, useAudioPlayer: jest.fn(() => player), setAudioModeAsync: jest.fn(async () => undefined) };
});

jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy', Rigid: 'rigid', Soft: 'soft' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  selectionAsync: jest.fn(async () => undefined),
}));

// Icon fonts are assets that Jest cannot load; icons render as nothing.
const mockIcon = Object.assign(() => null, { glyphMap: {} });
jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({ __esModule: true, default: mockIcon }));
jest.mock('@expo/vector-icons/MaterialIcons', () => ({ __esModule: true, default: mockIcon }));
jest.mock('@expo/vector-icons', () => ({
  __esModule: true,
  MaterialCommunityIcons: mockIcon,
  MaterialIcons: mockIcon,
}));

// MapKit and foreground positioning are native modules; tests drive explicit events/results.
jest.mock('react-native-maps', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Passthrough = ({ children, ...props }: { children?: unknown; [key: string]: unknown }) => React.createElement(View, props, children);
  const NativeMap = ({ ref, ...props }: { ref?: unknown; [key: string]: unknown }) => {
    React.useImperativeHandle(ref, () => ({ animateToRegion: jest.fn() }));
    return React.createElement(Passthrough, props);
  };
  return { __esModule: true, default: NativeMap, Marker: Passthrough, Circle: Passthrough, Polyline: Passthrough };
});
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true, ios: { accuracy: 'full' } })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true, ios: { accuracy: 'full' } })),
  hasServicesEnabledAsync: jest.fn(async () => true),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: 21, longitude: 105, accuracy: 20 }, timestamp: Date.now() })),
}));

// FlashList v2 relies on synchronous Fabric measureLayout; fall back to windowed FlatList under Jest.
jest.mock('@shopify/flash-list', () => {
  const React = require('react');
  const { FlatList } = require('react-native');
  return {
    __esModule: true,
    FlashList: React.forwardRef((props: Record<string, unknown>, ref: unknown) =>
      React.createElement(FlatList, {
        ref,
        initialNumToRender: 10,
        maxToRenderPerBatch: 10,
        windowSize: 5,
        ...props,
      }),
    ),
  };
});

// BottomSheetModal only mounts children while presented and keeps dismiss/onDismiss synchronized.
jest.mock('@gorhom/bottom-sheet', () => {
  const React = require('react');
  const ReactNative = require('react-native');
  const BottomSheetModal = React.forwardRef(
    ({ children, onDismiss }: { children?: unknown; onDismiss?: () => void }, ref: unknown) => {
      const [open, setOpen] = React.useState(false);
      React.useImperativeHandle(ref, () => ({
        present: () => setOpen(true),
        dismiss: () => {
          setOpen(false);
          onDismiss?.();
        },
        close: () => {
          setOpen(false);
          onDismiss?.();
        },
        forceClose: () => {
          setOpen(false);
          onDismiss?.();
        },
        snapToIndex: () => undefined,
        snapToPosition: () => undefined,
        expand: () => undefined,
        collapse: () => undefined,
      }));
      if (!open) return null;
      return React.createElement(ReactNative.View, null, typeof children === 'function' ? children({}) : children);
    },
  );
  // The persistent (non-modal) sheet under the Navi Safety map: always rendered, snapping does nothing under Jest.
  const BottomSheet = React.forwardRef(({ children, onChange, onAnimate }: { children?: unknown; onChange?: (i: number) => void; onAnimate?: (from: number, to: number) => void }, ref: unknown) => {
    React.useImperativeHandle(ref, () => ({
      snapToIndex: (i: number) => { onAnimate?.(0, i); onChange?.(i); }, snapToPosition: () => undefined, expand: () => undefined, collapse: () => undefined, close: () => undefined, forceClose: () => undefined,
    }));
    return React.createElement(ReactNative.View, { testID: 'map-sheet' }, typeof children === 'function' ? children({}) : children);
  });
  BottomSheet.displayName = 'BottomSheet';
  return {
    __esModule: true,
    default: BottomSheet,
    BottomSheet,
    BottomSheetModal,
    BottomSheetModalProvider: ({ children }: { children?: unknown }) => children,
    BottomSheetView: ({ children, ...p }: { children?: unknown; [key: string]: unknown }) =>
      React.createElement(ReactNative.View, p, children),
    BottomSheetScrollView: ReactNative.ScrollView,
    BottomSheetFlatList: ReactNative.FlatList,
    BottomSheetFlashList: ReactNative.FlatList,
    BottomSheetTextInput: ReactNative.TextInput,
    BottomSheetBackdrop: () => null,
    useBottomSheet: () => ({ snapToIndex: () => undefined, close: () => undefined }),
    useBottomSheetModal: () => ({ dismiss: () => undefined, dismissAll: () => undefined }),
  };
});

// Native menus: pressing the menu opens a list of its actions; choosing one reports its id, like the native onPressAction.
jest.mock('@react-native-menu/menu', () => {
  const React = require('react');
  const ReactNative = require('react-native');
  return {
    MenuView: ({ children, actions, onPressAction }: { children?: unknown; actions: { id: string; title: string }[]; onPressAction?: (e: { nativeEvent: { event: string } }) => void }) => {
      const [open, setOpen] = React.useState(false);
      return React.createElement(
        ReactNative.View,
        null,
        React.createElement(ReactNative.Pressable, { onPress: () => setOpen(!open) }, children),
        open
          ? actions.map(a =>
              React.createElement(
                ReactNative.Pressable,
                { key: a.id, accessibilityRole: 'menuitem', onPress: () => { onPressAction?.({ nativeEvent: { event: a.id } }); setOpen(false); } },
                React.createElement(ReactNative.Text, null, a.title),
              ),
            )
          : null,
      );
    },
  };
});

// Skia draws on a native canvas; tests only need the tree to render.
jest.mock('@shopify/react-native-skia', () => {
  const React = require('react');
  const ReactNative = require('react-native');
  const none = () => null;
  return {
    Canvas: ({ children, style }: { children?: unknown; style?: unknown }) => React.createElement(ReactNative.View, { style }, children),
    RoundedRect: none,
    Line: none,
    DashPathEffect: none,
    vec: (x: number, y: number) => ({ x, y }),
  };
});
