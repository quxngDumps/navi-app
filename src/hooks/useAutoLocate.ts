import { useEffect, useRef } from 'react';

import type { Device } from '@/api/schemas';

import { useDeadlineNow } from './useIncidents';

/** A position older than this is refreshed when someone looks at the worker. */
export const AUTO_LOCATE_AFTER_MS = 10 * 60_000;
/** The same worker is asked at most this often, however many times the profile is opened. Every ask wakes the device's GPS. */
export const AUTO_LOCATE_EVERY_MS = 5 * 60_000;

const lastAsked = new Map<string, number>();
/** Forgets what was asked (sign-out, tests). */
export const resetAutoLocate = () => lastAsked.clear();

/**
 * While a worker's page is open, asks the device for a fresh position when the last one is older than 10 minutes, so the
 * page does not sit on "last update 13 hours ago" when the device could simply be asked. An offline device is not asked
 * (it cannot answer). Retries every 5 minutes while the position stays old. `ask` should fail quietly.
 */
export function useAutoLocate({ device, enabled, busy, ask }: { device: Device; enabled: boolean; busy: boolean; ask: () => void }) {
  const stamp = device.position ? Date.parse(device.position.ts) : NaN;
  const now = useDeadlineNow(Number.isFinite(stamp) ? [stamp + AUTO_LOCATE_AFTER_MS + 1] : []);
  // No position at all, or one that cannot be read, also needs a fix.
  const old = !Number.isFinite(stamp) || now - stamp > AUTO_LOCATE_AFTER_MS;
  const wanted = enabled && device.online && old && !busy;
  const askRef = useRef(ask);
  useEffect(() => { askRef.current = ask; });
  const id = device.id;
  useEffect(() => {
    if (!wanted) return;
    const tryAsk = () => {
      if (Date.now() - (lastAsked.get(id) ?? 0) < AUTO_LOCATE_EVERY_MS) return;
      lastAsked.set(id, Date.now());
      askRef.current();
    };
    tryAsk();
    const timer = setInterval(tryAsk, AUTO_LOCATE_EVERY_MS);
    return () => clearInterval(timer);
  }, [wanted, id]);
}
