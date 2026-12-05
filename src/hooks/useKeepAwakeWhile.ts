// Keeps the screen on while `active` is true, and lets it sleep again when it turns false or the screen goes away.
// A supervisor on a call with an open incident should not watch the screen dim. A failure to hold the lock is ignored.
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';

export function useKeepAwakeWhile(active: boolean, tag = 'incident') {
  useEffect(() => {
    if (!active) return;
    void activateKeepAwakeAsync(tag).catch(() => undefined);
    return () => {
      void deactivateKeepAwake(tag).catch(() => undefined);
    };
  }, [active, tag]);
}
