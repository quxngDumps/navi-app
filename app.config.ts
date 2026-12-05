import type { ConfigContext, ExpoConfig } from 'expo/config';

// Variants:
// - prod: NaviCare (com.navi.care) — formerly NaviCare Smart (EView locator hub)
// - fake: NaviCare Fake (com.navi.care.fake)
// - safety: Navi Safety (com.navi.safety)
// - safety-fake: Navi Safety Fake (com.navi.safety.fake)
const VARIANTS = ['prod', 'fake', 'safety', 'safety-fake'] as const;
const rawVariant = process.env.APP_VARIANT ?? 'prod';
const variant = rawVariant === 'smart'
  ? 'prod'
  : rawVariant === 'smart-fake'
    ? 'fake'
    : (VARIANTS as readonly string[]).includes(rawVariant) ? rawVariant : 'prod';
const isFake = variant.endsWith('fake');
const isSafety = variant.startsWith('safety');
const isSmart = !isSafety;
const product = isSafety ? 'safety' : 'smart';

const appName = isSafety
  ? (isFake ? 'Navi Safety Fake' : 'Navi Safety')
  : (isFake ? 'NaviCare Fake' : 'NaviCare');

const appId = isSafety
  ? (isFake ? 'com.navi.safety.fake' : 'com.navi.safety')
  : (isFake ? 'com.navi.care.fake' : 'com.navi.care');

const appScheme = isSafety
  ? (isFake ? 'navisafety-fake' : 'navisafety')
  : (isFake ? 'navicare-fake' : 'navicare');

// NaviCare (formerly Smart) wears NaviCare's look and art.
const art = isSafety ? './assets/safety' : './assets';
const notificationColor = '#C8102E';
const splashDark = '#0E1726';

// A real build without these would sign in nowhere and could write an empty server address into a device.
const serverEnv = ['DEFAULT_SERVER', 'DEVICE_SERVER_HOST', 'DEVICE_SERVER_PORT', 'VENDOR_SERVER_HOST', 'VENDOR_SERVER_PORT'] as const;
const missingServerEnv = isFake || process.env.NODE_ENV === 'test' ? [] : serverEnv.filter(k => !process.env[k]);
if (missingServerEnv.length) {
  throw new Error(`app.config: set ${missingServerEnv.join(', ')} in .env (see .env.example) before building ${appName}.`);
}

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: appName,
  slug: isSafety ? 'navisafety' : 'navicare',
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
      ...(isSafety ? { NSCameraUsageDescription: 'Navi Safety uses the camera to scan Navi Beacon QR codes.' } : {}),
    },
    entitlements: {
      // "Khẩn cấp" notifications use the timeSensitive interruption level.
      'com.apple.developer.usernotifications.time-sensitive': true,
    },
  },
  locales: isSafety
    ? { en: './assets/safety/locales/en.json', vi: './assets/safety/locales/vi.json' }
    : { en: './assets/locales/en.json', vi: './assets/locales/vi.json' },
  android: {
    package: appId,
    // Smart has no Firebase app yet (push is a later milestone), so it ships without google-services.json.
    ...(!isFake && !isSmart ? { googleServicesFile: './google-services.json' } : {}),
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
      locationWhenInUsePermission: isSafety
        ? 'Navi Safety uses your location to show where you are on the map.'
        : 'NaviCare uses your location to show where you are relative to your loved one.',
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
    // Official NaviCare emblem, with transparent negative space for both themes.
    ['expo-splash-screen', { image: `${art}/splash-icon.png`, backgroundColor: '#FFFFFF', imageWidth: 140, dark: { backgroundColor: splashDark } }],
    // The three emergency sounds (SOS siren, fall hi-lo, low-battery pager) are copied into the app for notification channels.
    ['expo-notifications', {
      color: notificationColor,
      icon: `${art}/notification-icon.png`,
      defaultChannel: 'info',
      sounds: ['./assets/sounds/notice_siren.wav', './assets/sounds/notice_hilo.wav', './assets/sounds/notice_pager.wav'],
    }],
    // Photos come from the system photo picker; camera is used only to scan Navi Beacon QR codes in Navi Safety.
    [
      'expo-image-picker',
      {
        cameraPermission: isSafety ? 'Navi Safety uses the camera to scan Navi Beacon QR codes.' : false,
        microphonePermission: false,
      },
    ],
    ...(isSafety
      ? [
          [
            'expo-camera',
            {
              cameraPermission: 'Navi Safety uses the camera to scan Navi Beacon QR codes.',
              microphonePermission: false,
              recordAudioAndroid: false,
            },
          ] as [string, object],
        ]
      : []),
    // Note: react-native-wifi-reborn is autolinked without its Expo plugin because the plugin forces
    // HotspotConfiguration + wifi-info iOS entitlements that crash unsigned/sideloaded IPAs.
    '@maplibre/maplibre-react-native',
    // Bluetooth is in Smart (full BLE settings) and Navi Safety (server provisioning only). Scanning is not used to work out location.
    ...(isSmart || isSafety
      ? [
          [
            'react-native-ble-manager',
            {
              neverForLocation: true,
              bluetoothAlwaysPermission: isSafety
                ? 'Navi Safety uses Bluetooth to point nearby devices at your server.'
                : 'NaviCare uses Bluetooth to connect to nearby devices.',
            },
          ] as [string, object],
        ]
      : []),
    '@react-native-community/datetimepicker',
    [
      'expo-build-properties',
      {
        ios: {
          // Precompiled ExpoCamera.xcframework (58.0.14) references an older ExpoModulesCore Swift symbol
          // (_classTypes) removed in expo-modules-core 58.0.22, causing a dyld launch crash on iOS.
          usePrecompiledModules: false,
        },
        // HTTPS only (Basic auth is the only protection). The fake variant talks to nothing.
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
    isSafety,
    isSmart,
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
    // Native FCM/APNs registration; demo and fake builds never register with the server.
    // Smart has no Firebase app yet (no google-services.json), so it never registers, whatever .env says.
    pushEnabled: !isFake && !isSmart && process.env.PUSH_ENABLED === '1',
    eas: { projectId: 'df192985-d2f0-4a0a-ba45-7a0d6d00f313' },
  },
});
