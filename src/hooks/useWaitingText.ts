// Relative elapsed age ("18 phút trước") for an unaccepted incident. One shared timer drives every
// label on screen and only runs while somebody is reading it.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ago } from '@/lib/format';

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let appSub: ReturnType<typeof AppState.addEventListener> | null = null;

function notifyAll() {
  listeners.forEach(l => l());
}

function startTimer() {
  if (!timer && listeners.size && AppState.currentState === 'active') {
    timer = setInterval(notifyAll, 15_000);
  }
}

function stopTimer() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!appSub) {
    appSub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        notifyAll();
        startTimer();
      } else {
        stopTimer();
      }
    });
  }
  startTimer();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      stopTimer();
      appSub?.remove();
      appSub = null;
    }
  };
}
const idle = () => () => undefined;
const ticks = () => Math.floor(Date.now() / 15_000);

/** Null when `ts` is null (not waiting) or unreadable. */
export function useWaitingText(ts: string | null | undefined): string | null {
  const { t } = useTranslation();
  const start = ts ? Date.parse(ts) : NaN;
  const waiting = Number.isFinite(start);
  const tick = useSyncExternalStore(waiting ? subscribe : idle, ticks, ticks);
  return waiting ? ago(t, ts, tick * 15_000) : null;
}
