// Platform-specific system screens: battery optimisation, Xiaomi autostart, notification channel settings, opening
// a position in a maps app. Keep Platform.OS checks here instead of scattering them through screens.
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as IntentLauncher from 'expo-intent-launcher';
import { Linking, Platform } from 'react-native';

const androidPackage = () => Constants.expoConfig?.android?.package ?? 'com.navi.care';

const tryIntents = async (attempts: (() => Promise<unknown>)[]) => {
  for (const a of attempts) {
    try {
      await a();
      return true;
    } catch {
      // try the next one
    }
  }
  return false;
};

/**
 * Asks Android to stop optimising the app's battery use. The direct prompt needs REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
 * which Google Play restricts; this app is distributed as a private APK, so it uses the direct prompt and falls back
 * to the general settings list.
 */
export function openBatteryOptimisation() {
  if (Platform.OS !== 'android') return Promise.resolve(false);
  return tryIntents([
    () => IntentLauncher.startActivityAsync('android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS', { data: `package:${androidPackage()}` }),
    () => IntentLauncher.startActivityAsync('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS'),
    () => Linking.openSettings(),
  ]);
}

export const isXiaomi = () => Platform.OS === 'android' && /xiaomi|redmi|poco/i.test(`${Device.manufacturer} ${Device.brand}`);

/** MIUI/HyperOS autostart list; falls back to the app's own settings page. */
export function openAutostart() {
  if (Platform.OS !== 'android') return Promise.resolve(false);
  return tryIntents([
    () =>
      IntentLauncher.startActivityAsync('android.intent.action.MAIN', {
        packageName: 'com.miui.securitycenter',
        className: 'com.miui.permcenter.autostart.AutoStartManagementActivity',
      }),
    () => IntentLauncher.startActivityAsync('android.settings.APPLICATION_DETAILS_SETTINGS', { data: `package:${androidPackage()}` }),
  ]);
}

/** The "Khẩn cấp" channel's settings (sound, Do Not Disturb override). */
export function openChannelSettings(channelId: string) {
  if (Platform.OS !== 'android') return Linking.openSettings().then(() => true);
  return tryIntents([
    () =>
      IntentLauncher.startActivityAsync('android.settings.CHANNEL_NOTIFICATION_SETTINGS', {
        extra: { 'android.provider.extra.APP_PACKAGE': androidPackage(), 'android.provider.extra.CHANNEL_ID': channelId },
      }),
    () => Linking.openSettings(),
  ]);
}

/** This app's notification settings on Android (not the generic App info page); the app's settings page elsewhere. */
export function openNotificationSettings() {
  if (Platform.OS !== 'android') return Linking.openSettings().then(() => true, () => false);
  return tryIntents([
    () =>
      IntentLauncher.startActivityAsync('android.settings.APP_NOTIFICATION_SETTINGS', {
        extra: { 'android.provider.extra.APP_PACKAGE': androidPackage() },
      }),
    () => Linking.openSettings(),
  ]);
}

/** The system settings page for this app. Resolves even when the device cannot open it. */
export const openAppSettings = () => Linking.openSettings().catch(() => undefined);

export const googleMapsUrl = (lat: number, lon: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`;
export const appleMapsUrl = (lat: number, lon: number, label: string) =>
  `https://maps.apple.com/?ll=${lat},${lon}&q=${encodeURIComponent(label)}`;

/** Whether to offer Apple Maps as a second choice (iOS only). */
export const offersAppleMaps = () => Platform.OS === 'ios';

/** Turn-by-turn directions to the watch in Google Maps (app if installed, else browser). */
export const directionsUrl = (lat: number, lon: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;
