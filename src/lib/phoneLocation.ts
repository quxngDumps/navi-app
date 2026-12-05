import type { RefObject } from 'react';

export type PhoneFix = {
  coordinate: [number, number];
  accuracy: number | null;
  timestamp: number;
  approximate: boolean;
  simulated: boolean;
};
export type PhoneLocationStatus = 'idle' | 'locating' | 'ready' | 'denied' | 'settings' | 'disabled' | 'timeout' | 'unavailable';
export type PhoneLocation = {
  supported: boolean;
  status: PhoneLocationStatus;
  fix: PhoneFix | null;
  locate: () => void;
  cancel: () => void;
  openSettings: () => void;
};
export type PhoneLocationHook = (focused: boolean, onFix: (fix: PhoneFix) => void, cameraAction: RefObject<number>, cameraRevision: number) => PhoneLocation;

export const isPhoneFixStale = (fix: PhoneFix, now = Date.now()) => now - fix.timestamp > 60_000;
