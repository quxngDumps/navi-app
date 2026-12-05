// The ring of the full-screen emergency takeover. Each kind of emergency has its own sound, and the phone vibrates
// in time with it, so the supervisor can tell what happened before looking at the screen:
//   siren  SOS button pressed: a big continuous wail
//   hilo   fall detected: the two-tone emergency pattern
//   pager  anything else that needs attention (and low battery): high-low twice, calmer
// The beats below are the loops in assets/sounds/ring_*.wav; change a sound file and its pattern together.
import type { AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform, Vibration } from 'react-native';

import { kindSeverity, kindType } from './alarms';

export type RingKind = 'siren' | 'hilo' | 'pager';

type Ring = {
  /** One loop of the sound, played gapless. */
  sound: number;
  /** Android pattern: [wait, buzz, pause, buzz, pause, ...]. Repeating from the start gives one beat per loop. */
  pattern: number[];
};

export const RINGS: Record<RingKind, Ring> = {
  // 1.0 s: two long surges, one per half of the wail
  siren: { sound: require('../../assets/sounds/ring_siren.wav') as number, pattern: [0, 450, 50, 450, 50] },
  // 1.0 s: four notes
  hilo: { sound: require('../../assets/sounds/ring_hilo.wav') as number, pattern: [0, 200, 40, 200, 40, 200, 40, 200, 80] },
  // 0.9 s: four short notes, then a rest
  pager: { sound: require('../../assets/sounds/ring_pager.wav') as number, pattern: [0, 140, 30, 140, 30, 140, 30, 140, 250] },
};

export const ringCycleMs = (kind: RingKind) => RINGS[kind].pattern.reduce((sum, ms) => sum + ms, 0);

/** Which ring an incident gets: SOS beats fall, and everything else uses the calm pager. */
export function ringKindFor(kinds: string[]): RingKind {
  const live = kinds.filter(k => kindSeverity(k) === 'critical');
  if (live.some(k => kindType(k) === 'sos')) return 'siren';
  if (live.some(k => kindType(k) === 'fall')) return 'hilo';
  return 'pager';
}

/** iOS cannot repeat a vibration pattern, so it taps the error haptic about once a second instead. */
const IOS_TAP_EVERY_MS = 1000;

/**
 * The ring starts at half gain and gets louder while nobody answers: 0.75 after 30 s, 1.0 after 60 s (the server's
 * alert-sound README). Never above the file's own level; the phone's volume still decides what is heard.
 */
export const RING_GAIN_STEPS: { afterMs: number; gain: number }[] = [
  { afterMs: 0, gain: 0.5 },
  { afterMs: 30_000, gain: 0.75 },
  { afterMs: 60_000, gain: 1 },
];

export const ringGainAt = (elapsedMs: number): number =>
  RING_GAIN_STEPS.reduce((gain, step) => (elapsedMs >= step.afterMs ? step.gain : gain), RING_GAIN_STEPS[0]!.gain);

export function setRingGain(player: AudioPlayer, gain: number) {
  player.volume = gain;
}

/** Plays the ring on a gapless loop, at the first gain step. */
export function playRing(player: AudioPlayer) {
  player.loop = true;
  setRingGain(player, RING_GAIN_STEPS[0]!.gain);
  player.play();
}

/** Raises the gain on the schedule above. Returns the function that cancels it. */
export function startRingGainRamp(player: AudioPlayer): () => void {
  const timers = RING_GAIN_STEPS.filter(step => step.afterMs > 0).map(step => setTimeout(() => setRingGain(player, step.gain), step.afterMs));
  return () => timers.forEach(clearTimeout);
}

/** Starts vibrating in time with the ring. Returns the function that stops it. Web does nothing. */
export function startRingVibration(kind: RingKind): () => void {
  if (Platform.OS === 'android') {
    Vibration.vibrate(RINGS[kind].pattern, true);
    return () => Vibration.cancel();
  }
  if (Platform.OS === 'ios') {
    const tap = () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
    tap();
    const timer = setInterval(tap, IOS_TAP_EVERY_MS);
    return () => clearInterval(timer);
  }
  return () => undefined;
}
