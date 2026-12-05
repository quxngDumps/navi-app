import type { ConfigContext, ExpoConfig } from 'expo/config';

// Navi Safety (com.navi.safety) is the only app built from this source. The NaviCare and Fake variants were retired
// on 2026-12-05. `extra.variant`/`product` stay so code that still asks which product it is gets "safety".
const variant = 'safety';
const product = 'safety';
const appName = 'Navi Safety';
const appId = 'com.navi.safety';
const appScheme = 'navisafety';
const art = './assets/safety';
const notificationColor = '#C8102E';
const splashDark = '#0E1726';

// A real build without these would sign in nowhere and could write an empty server address into a device.
const serverEnv = ['DEFAULT_SERVER', 'DEVICE_SERVER_HOST', 'DEVICE_SERVER_PORT', 'VENDOR_SERVER_HOST', 'VENDOR_SERVER_PORT'] as const;
const missingServerEnv = process.env.NODE_ENV === 'test' ? [] : serverEnv.filter(k => !process.env[k]);
if (missingServerEnv.length) {
  throw new Error(`app.config: set ${missingServerEnv.join(', ')} in .env (see .env.example) before building ${appName}.`);
}

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: appName,
  slug: 'navisafety',
  owner: 'quxng',
  version: '1.0.0',
  orientation: 'portrait',
  icon: `${art}/icon.png`,
  scheme: appScheme,
  userInterfaceStyle: 'automatic',
  primaryColor: '#1B2F4E',
  ios: {
    bundleIdentifier: appId,
    supportsTablet: false,
    infoPlist: {
      // Phone positioning is optional, foreground-only and requested from Location on iOS.
      ITSAppUsesNonExemptEncryption: false,
      NSCameraUsageDescription: 'Navi Safety uses the camera to scan Navi Beacon QR codes.',
    },
    entitlements: {
      // "Khẩn cấp" notifications use the timeSensitive interruption level.
      'com.apple.developer.usernotifications.time-sensitive': true,
    },
  },
  locales: { en: './assets/safety/locales/en.json', vi: './assets/safety/locales/vi.json' },
  android: {
    package: appId,
    googleServicesFile: './google-services.json',
    adaptiveIcon: {
      backgroundColor: '#FFFFFF',
      foregroundImage: `${art}/android-icon-foreground.png`,
      monochromeImage: `${art}/android-icon-monochrome.png`,
    },
    predictiveBackGestureEnabled: true,
    // Private APK (not Play): the app may ask directly to be exempt from battery optimisation, which keeps the
    // background alert check alive on Xiaomi/Oppo/Vivo/Samsung. Remove this before any Play Store release.
    permissions: [
      'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
      'android.permission.ACCESS_WIFI_STATE',
      'android.permission.CHANGE_WIFI_STATE',
    ],
    // No Google cloud backup of app data (preferences, encrypted cache); credentials are excluded anyway.
    allowBackup: false,
    // Phone positioning is foreground-only; background location remains blocked on Android.
    blockedPermissions: [
      'android.permission.ACCESS_BACKGROUND_LOCATION',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
  },
  plugins: [
    'expo-router',
    './plugins/with-alert-accent',
    './plugins/with-keep-notice-sounds',
    'expo-secure-store',
    'expo-localization',
    ['expo-location', {
      locationWhenInUsePermission: 'Navi Safety uses your location to show where you are on the map.',
      locationAlwaysPermission: false, locationAlwaysAndWhenInUsePermission: false,
      motionUsagePermission: false, locationFullAccuracyPermission: false,
      isIosBackgroundLocationEnabled: false, isAndroidBackgroundLocationEnabled: false,
      isAndroidForegroundServiceEnabled: false,
    }],
    'expo-background-task',
    ['expo-font', {
      // Register icons at native startup too; iOS text still uses the system font.
      ios: { fonts: ['./node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.ttf'] },
    }],
    // Navi Safety emblem, with transparent negative space for both themes.
    ['expo-splash-screen', { image: `${art}/splash-icon.png`, backgroundColor: '#FFFFFF', imageWidth: 140, dark: { backgroundColor: splashDark } }],
    // The three emergency sounds (SOS siren, fall hi-lo, low-battery pager) are copied into the app for notification channels.
    ['expo-notifications', {
      color: notificationColor,
      icon: `${art}/notification-icon.png`,
      defaultChannel: 'info',
      sounds: ['./assets/sounds/notice_siren.wav', './assets/sounds/notice_hilo.wav', './assets/sounds/notice_pager.wav'],
    }],
    // Photos come from the system photo picker; the camera is used only to scan Navi Beacon QR codes.
    [
      'expo-image-picker',
      {
        cameraPermission: 'Navi Safety uses the camera to scan Navi Beacon QR codes.',
        microphonePermission: false,
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: 'Navi Safety uses the camera to scan Navi Beacon QR codes.',
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    // Note: react-native-wifi-reborn is autolinked without its Expo plugin because the plugin forces
    // HotspotConfiguration + wifi-info iOS entitlements that crash unsigned/sideloaded IPAs.
    '@maplibre/maplibre-react-native',
    // Bluetooth sets up nearby devices and their settings. Scanning is not used to work out location.
    [
      'react-native-ble-manager',
      {
        neverForLocation: true,
        bluetoothAlwaysPermission: 'Navi Safety uses Bluetooth to point nearby devices at your server.',
      },
    ],
    '@react-native-community/datetimepicker',
    [
      'expo-build-properties',
      {
        ios: {
          // Precompiled ExpoCamera.xcframework (58.0.14) references an older ExpoModulesCore Swift symbol
          // (_classTypes) removed in expo-modules-core 58.0.22, causing a dyld launch crash on iOS.
          usePrecompiledModules: false,
        },
        // HTTPS only (Basic auth is the only protection).
        android: {
          usesCleartextTraffic: false,
          // Current delivery target: arm64 Android phones only.
          buildArchs: ['arm64-v8a'],
          enableMinifyInReleaseBuilds: true,
          // Off: the resource shrinker deletes res/raw/notice_*.wav (the notification channels name them as text, and
          // the keep rule is not honoured), which silently turns the SOS, fall and low-battery sounds into the default one.
          enableShrinkResourcesInReleaseBuilds: false,
          // Room 2.5's consumer rule keeps the class but R8 full mode removes this reflective constructor.
          // WorkManager creates its database before Application/React Native starts.
          extraProguardRules: `
-keep class androidx.work.impl.WorkDatabase_Impl {
    public <init>();
}
`,
        },
      },
    ],
  ],
  experiments: { typedRoutes: true },
  extra: {
    variant,
    product,
    isSafety: true,
    isSmart: false,
    // Map keys (git-ignored .env / EAS secrets). Prefer server-side reverse geocoding in production.
    maptilerKey: process.env.MAPTILER_KEY ?? '',
    vietmapTileKey: process.env.VIETMAP_TILE_KEY ?? '',
    vietmapApiKey: process.env.VIETMAP_API_KEY ?? '',
    goongMapKey: process.env.GOONG_MAP_KEY ?? '',
    goongApiKey: process.env.GOONG_API_KEY ?? '',
    // Server addresses live only in .env (git-ignored) or CI secrets, never in the source. See serverEnv below.
    defaultServer: process.env.DEFAULT_SERVER ?? '',
    // Where an EView device reports (TCP). The app writes this into a device over Bluetooth.
    deviceServerHost: process.env.DEVICE_SERVER_HOST ?? '',
    deviceServerPort: Number(process.env.DEVICE_SERVER_PORT ?? 0),
    // The device maker's own server, where a new device reports until it is pointed elsewhere.
    vendorServerHost: process.env.VENDOR_SERVER_HOST ?? '',
    vendorServerPort: Number(process.env.VENDOR_SERVER_PORT ?? 0),
    // Native FCM/APNs registration (needs google-services.json on Android). The in-app demo never registers.
    pushEnabled: process.env.PUSH_ENABLED === '1',
    eas: { projectId: 'df192985-d2f0-4a0a-ba45-7a0d6d00f313' },
  },
});
