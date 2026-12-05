// Local notifications. Android channels: one per emergency sound (SOS button, fall, low battery), "urgent" for other
// urgent alerts (system sound) and "info" for everything else. On iOS urgent notices use the timeSensitive level.
import * as Notifications from 'expo-notifications';
import {
  AndroidAudioContentType,
  AndroidAudioUsage,
  AndroidImportance,
  AndroidNotificationPriority,
  AndroidNotificationVisibility,
} from 'expo-notifications';
import { Platform } from 'react-native';

import type { StringKey } from '@/i18n';

import type { Channel, Notice, NoticeSound } from './check';

type Tr = (key: StringKey) => string;

// Channel IDs are permanent on Android (only name/description can change later); never rename them.
// A channel's sound cannot change once it exists, so a different sound means a new ID. The server's FCM `channel_id`
// must use these same IDs (docs/PUSH_SETUP.md).
export const CHANNEL_ID: Record<Channel, string> = { urgent: 'urgent', info: 'info' };
export const SOUND_CHANNEL_ID: Record<NoticeSound, string> = { sos: 'urgent_sos', fall: 'urgent_fall', lowbat: 'lowbat' };
/** Files from assets/sounds, copied into the app by the expo-notifications plugin (app.config.ts). Base names only. */
export const NOTICE_SOUND_FILE: Record<NoticeSound, string> = { sos: 'notice_siren.wav', fall: 'notice_hilo.wav', lowbat: 'notice_pager.wav' };

// The sound files are about 7 s (3 s for low battery) of the loop; the vibration pattern runs as long, in the same beat.
const SIREN_BUZZ = [0, 450, 50, 450, 50];
const HILO_BUZZ = [0, 200, 40, 200, 40, 200, 40, 200, 80];
const PAGER_BUZZ = [0, 140, 30, 140, 30, 140, 30, 140, 250];
const repeat = (pattern: number[], times: number) => Array.from({ length: times }, () => pattern).flat();

export async function ensureChannels(t: Tr) {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID.urgent, {
    name: t('ch_urgent'),
    description: t('ch_urgent_d'),
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 600, 300, 600, 300, 600],
    enableVibrate: true,
    // No `sound`: the channel then uses the phone's default notification sound ('default' means a custom file here).
    lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
    // Whether it may break through Do Not Disturb is the user's choice in the channel settings.
    bypassDnd: false,
  });
  // All channels use the stock OS notification sound (no custom audio files).
  const alarmAudio = { usage: AndroidAudioUsage.ALARM, contentType: AndroidAudioContentType.SONIFICATION };
  await Notifications.setNotificationChannelAsync(SOUND_CHANNEL_ID.sos, {
    name: t('ch_sos'),
    description: t('ch_sos_d'),
    importance: AndroidImportance.MAX,
    audioAttributes: alarmAudio,
    vibrationPattern: repeat(SIREN_BUZZ, 7),
    enableVibrate: true,
    lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
    bypassDnd: false,
  });
  await Notifications.setNotificationChannelAsync(SOUND_CHANNEL_ID.fall, {
    name: t('ch_fall'),
    description: t('ch_fall_d'),
    importance: AndroidImportance.MAX,
    audioAttributes: alarmAudio,
    vibrationPattern: repeat(HILO_BUZZ, 7),
    enableVibrate: true,
    lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
    bypassDnd: false,
  });
  await Notifications.setNotificationChannelAsync(SOUND_CHANNEL_ID.lowbat, {
    name: t('ch_lowbat'),
    description: t('ch_lowbat_d'),
    importance: AndroidImportance.HIGH,
    audioAttributes: { usage: AndroidAudioUsage.NOTIFICATION, contentType: AndroidAudioContentType.SONIFICATION },
    vibrationPattern: repeat(PAGER_BUZZ, 3),
    enableVibrate: true,
    lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
  });
  await Notifications.setNotificationChannelAsync(CHANNEL_ID.info, {
    name: t('ch_info'),
    description: t('ch_info_d'),
    importance: AndroidImportance.DEFAULT,
    lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
  });
}

export async function postNotice(n: Notice) {
  await Notifications.scheduleNotificationAsync({
    identifier: n.id,
    content: {
      title: n.title,
      body: n.body,
      data: { device: n.device, kind: n.channel, ...(n.alarm ? { alarm: n.alarm } : {}) },
      sound: true,
      priority: n.channel === 'urgent' ? AndroidNotificationPriority.MAX : AndroidNotificationPriority.DEFAULT,
      interruptionLevel: n.channel === 'urgent' ? 'timeSensitive' : 'active',
    },
    trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID[n.channel] } : null,
  });
}

export type PermissionState = 'granted' | 'denied' | 'undetermined';

export async function permissionState(): Promise<PermissionState> {
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return 'granted';
  return p.canAskAgain === false || p.status === 'denied' ? 'denied' : 'undetermined';
}

export async function requestPermission(t: Tr): Promise<PermissionState> {
  // Android 13+: channels must exist before the permission prompt.
  await ensureChannels(t);
  const p = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  return p.granted ? 'granted' : 'denied';
}

/** Foreground behaviour: show alerts as banners while the app is open too. */
export function setForegroundHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}
