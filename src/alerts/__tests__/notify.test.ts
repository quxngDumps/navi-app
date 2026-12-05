import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { tFor } from '@/test/t';

import { ensureChannels, NOTICE_SOUND_FILE, postNotice, SOUND_CHANNEL_ID } from '../notify';

const vi = tFor('vi');
const setChannel = Notifications.setNotificationChannelAsync as jest.Mock;
const schedule = Notifications.scheduleNotificationAsync as jest.Mock;

describe('emergency notification channels (Android)', () => {
  const os = Platform.OS;
  beforeEach(() => {
    Platform.OS = 'android';
    setChannel.mockClear();
    schedule.mockClear();
  });
  afterEach(() => {
    Platform.OS = os;
  });

  it('creates one channel per emergency sound, with its own file and alarm-volume audio for SOS and fall', async () => {
    await ensureChannels(vi);
    const byId = new Map(setChannel.mock.calls.map(([id, cfg]) => [id as string, cfg as Record<string, any>]));
    expect([...byId.keys()].sort()).toEqual(['info', 'lowbat', 'urgent', 'urgent_fall', 'urgent_sos']);
    expect(byId.get(SOUND_CHANNEL_ID.sos)).toMatchObject({ sound: NOTICE_SOUND_FILE.sos, audioAttributes: { usage: 4 }, importance: 7 });
    expect(byId.get(SOUND_CHANNEL_ID.fall)).toMatchObject({ sound: NOTICE_SOUND_FILE.fall, audioAttributes: { usage: 4 }, importance: 7 });
    expect(byId.get(SOUND_CHANNEL_ID.lowbat)).toMatchObject({ sound: NOTICE_SOUND_FILE.lowbat, audioAttributes: { usage: 5 } });
    // The old channel keeps the system sound: a channel's sound cannot change once it exists.
    expect(byId.get('urgent')).not.toHaveProperty('sound');
    // Every vibration pattern starts with a wait and ends on a pause.
    for (const id of ['urgent_sos', 'urgent_fall', 'lowbat']) expect(byId.get(id)!.vibrationPattern.length % 2).toBe(1);
  });

  it('posts a notice on its sound channel with the sound file, and other notices on their channel', async () => {
    await postNotice({ id: 'e1', channel: 'urgent', title: 'Bà nội', body: 'SOS', device: '1', alarm: '5', sound: 'sos' });
    expect(schedule.mock.calls[0][0].content).toMatchObject({ sound: 'notice_siren.wav', data: { kind: 'urgent', alarm: '5' } });
    expect(schedule.mock.calls[0][0].trigger).toEqual({ channelId: 'urgent_sos' });

    await postNotice({ id: 'e2', channel: 'info', title: 'Bà nội', body: 'Pin yếu', device: '1', sound: 'lowbat' });
    expect(schedule.mock.calls[1][0].trigger).toEqual({ channelId: 'lowbat' });

    await postNotice({ id: 'e3', channel: 'urgent', title: 'Bà nội', body: 'Bất động', device: '1' });
    expect(schedule.mock.calls[2][0].content.sound).toBe(true);
    expect(schedule.mock.calls[2][0].trigger).toEqual({ channelId: 'urgent' });
  });
});
