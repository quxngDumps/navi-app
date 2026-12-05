import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { playRing, RINGS, startRingGainRamp, startRingVibration, type RingKind } from '@/lib/alarmRing';

/**
 * Rings and vibrates for as long as the caller is mounted, until `silence()` is called. `ringKey` names what is
 * ringing: a different key (the next incident taking over) rings again even after the last one was silenced.
 * `kind` picks the sound (SOS, fall or other) and the vibration beat. The sound starts at half gain and gets louder
 * while nobody answers. `silence()` stops sound and vibration; the caller keeps showing the incident.
 *
 * The ring pauses while the app is in the background, where the notification is responsible, and resumes on return.
 * Playback follows the media volume on Android, so a phone with media volume at zero stays silent but still vibrates.
 */
const MAX_RING_MS = 30 * 60_000;

export function useAlarmRing(ringKey: string, kind: RingKind): { silence: () => void; silenced: boolean } {
  const player = useAudioPlayer(RINGS[kind].sound);
  const [silencedKey, setSilencedKey] = useState<string | null>(null);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');

  useEffect(() => {
    const sub = AppState.addEventListener('change', s => setForeground(s !== 'background'));
    return () => sub.remove();
  }, []);

  const ringing = foreground && silencedKey !== ringKey;

  useEffect(() => {
    if (!ringing) return;
    let stopped = false;
    void (async () => {
      try {
        // Ring even with the silent switch on, and take the audio focus from any music that is playing.
        await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix', shouldPlayInBackground: false });
      } catch {
        // The default audio mode still plays; the vibration below does not depend on it.
      }
      if (stopped) return;
      playRing(player);
    })();
    const stopVibration = startRingVibration(kind);
    const stopRamp = startRingGainRamp(player);
    const stopAtLimit = setTimeout(() => setSilencedKey(ringKey), MAX_RING_MS);
    return () => {
      stopped = true;
      clearTimeout(stopAtLimit);
      player.pause();
      stopVibration();
      stopRamp();
    };
  }, [ringing, ringKey, kind, player]);

  const silence = useCallback(() => setSilencedKey(ringKey), [ringKey]);
  return { silence, silenced: silencedKey === ringKey };
}
