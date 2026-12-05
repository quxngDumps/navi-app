import * as Haptics from 'expo-haptics';
import { Platform, Vibration } from 'react-native';

import { setTestProductVariant } from '@/config/variant';

import { RINGS, ringCycleMs, ringGainAt, ringKindFor, startRingGainRamp, startRingVibration, type RingKind } from '../alarmRing';

describe('emergency ring', () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
    setTestProductVariant(null);
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('keeps each vibration beat as long as its sound loop', () => {
    // The loops in assets/sounds/ring_*.wav are 1.0 s, 1.0 s and 0.9 s.
    expect(ringCycleMs('siren')).toBe(1000);
    expect(ringCycleMs('hilo')).toBe(1000);
    expect(ringCycleMs('pager')).toBe(900);
    // [wait, buzz, pause, buzz, pause, ...] always ends on a pause, so the length is odd.
    for (const kind of Object.keys(RINGS) as RingKind[]) expect(RINGS[kind].pattern.length % 2).toBe(1);
  });

  it('picks the siren for SOS, the hi-lo for a fall and the pager for the rest', () => {
    expect(ringKindFor(['SOS'])).toBe('siren');
    expect(ringKindFor(['FALL'])).toBe('hilo');
    expect(ringKindFor(['FALL', 'SOS'])).toBe('siren');
    expect(ringKindFor(['LOW_BATTERY'])).toBe('pager');
    expect(ringKindFor(['SOS_END'])).toBe('pager');
    setTestProductVariant('safety');
    expect(ringKindFor(['NO_MOTION'])).toBe('pager');
  });

  it('repeats the kind\'s pattern on Android until stopped', () => {
    Platform.OS = 'android';
    const vibrate = jest.spyOn(Vibration, 'vibrate').mockImplementation(() => undefined);
    const cancel = jest.spyOn(Vibration, 'cancel').mockImplementation(() => undefined);
    const stop = startRingVibration('hilo');
    expect(vibrate).toHaveBeenCalledWith(RINGS.hilo.pattern, true);
    stop();
    expect(cancel).toHaveBeenCalled();
  });

  it('taps the error haptic about once a second on iOS until stopped', () => {
    jest.useFakeTimers();
    Platform.OS = 'ios';
    const stop = startRingVibration('siren');
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(2000);
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(3);
    stop();
    jest.advanceTimersByTime(5000);
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(3);
  });

  it('starts at half gain and gets louder while nobody answers', () => {
    expect(ringGainAt(0)).toBe(0.5);
    expect(ringGainAt(29_999)).toBe(0.5);
    expect(ringGainAt(30_000)).toBe(0.75);
    expect(ringGainAt(60_000)).toBe(1);
    expect(ringGainAt(10 * 60_000)).toBe(1);

    jest.useFakeTimers();
    const player = { volume: 0.5 } as Parameters<typeof startRingGainRamp>[0];
    const stop = startRingGainRamp(player);
    jest.advanceTimersByTime(30_000);
    expect(player.volume).toBe(0.75);
    jest.advanceTimersByTime(30_000);
    expect(player.volume).toBe(1);
    stop();
  });

  it('stops raising the gain once the ring is stopped', () => {
    jest.useFakeTimers();
    const player = { volume: 0.5 } as Parameters<typeof startRingGainRamp>[0];
    startRingGainRamp(player)();
    jest.advanceTimersByTime(120_000);
    expect(player.volume).toBe(0.5);
  });
});
