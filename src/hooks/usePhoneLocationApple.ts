import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';

import type { PhoneFix, PhoneLocationHook, PhoneLocationStatus } from '@/lib/phoneLocation';

export const PHONE_FIX_TIMEOUT = 15_000;

/** Ephemeral one-shot phone positioning. Never enters the watch API, cache, profile or selection stores. */
export const usePhoneLocation: PhoneLocationHook = (focused, onFix, cameraAction, cameraRevision) => {
  const [state, setState] = useState<{ status: PhoneLocationStatus; fix: PhoneFix | null }>({ status: 'idle', fix: null });
  const mounted = useRef(false);
  const generation = useRef(0);
  const pending = useRef<{ generation: number; action: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const attempted = useRef(false);
  const clearTimer = useCallback(() => { clearTimeout(timer.current); timer.current = undefined; }, []);
  const cancel = useCallback(() => {
    generation.current++; pending.current = null; clearTimer();
    if (mounted.current) setState(previous => previous.status === 'locating' ? { ...previous, status: 'idle' } : previous);
  }, [clearTimer]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; cancel(); };
  }, [cancel]);
  useEffect(() => {
    // A screen/camera change cancels publication immediately via the token as well as clearing feedback here.
    if (!focused || (pending.current && pending.current.action !== cameraAction.current)) cancel();
  }, [focused, cameraRevision, cameraAction, cancel]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', status => {
      // The system permission sheet itself can make iOS temporarily inactive; backgrounding is a departure.
      if (status === 'background') { cancel(); return; }
      if (status !== 'active' || !attempted.current || pending.current) return;
      const token = generation.current;
      void Promise.all([Location.getForegroundPermissionsAsync(), Location.hasServicesEnabledAsync()]).then(([permission, enabled]) => {
        if (!mounted.current || token !== generation.current || pending.current) return;
        if (!enabled || !permission.granted) setState({ fix: null, status: !enabled ? 'disabled' : permission.canAskAgain ? 'denied' : 'settings' });
        else setState(previous => previous.status === 'settings' || previous.status === 'denied' || previous.status === 'disabled' ? { ...previous, status: 'idle' } : previous);
      }).catch(() => undefined);
    });
    return () => subscription.remove();
  }, [cancel]);
  const locate = useCallback(() => {
    if (!focused || AppState.currentState !== 'active' || pending.current) return;
    attempted.current = true;
    const token = ++generation.current, action = cameraAction.current;
    pending.current = { generation: token, action };
    setState(previous => ({ ...previous, status: 'locating' }));
    const current = () => mounted.current && generation.current === token && cameraAction.current === action;
    // The camera moved on while this attempt was pending: nothing will ever finish it, so release the lock now or
    // `locate` stays blocked behind a permanent 'locating'.
    const dropIfDiverged = () => { if (mounted.current && generation.current === token) cancel(); };
    const finish = (status: PhoneLocationStatus) => {
      if (!current()) { dropIfDiverged(); return; }
      pending.current = null; clearTimer();
      setState(previous => ({ ...previous, status }));
    };
    void (async () => {
      try {
        if (!await Location.hasServicesEnabledAsync()) { finish('disabled'); return; }
        if (!current()) { dropIfDiverged(); return; }
        let permission = await Location.getForegroundPermissionsAsync();
        if (!current()) { dropIfDiverged(); return; }
        if (!permission.granted && permission.canAskAgain) permission = await Location.requestForegroundPermissionsAsync();
        if (!current()) { dropIfDiverged(); return; }
        if (!permission.granted) { finish(permission.canAskAgain ? 'denied' : 'settings'); return; }
        timer.current = setTimeout(() => {
          if (!current()) { dropIfDiverged(); return; }
          generation.current++; pending.current = null;
          setState(previous => ({ ...previous, status: 'timeout' }));
        }, PHONE_FIX_TIMEOUT);
        const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!current()) { dropIfDiverged(); return; }
        if (AppState.currentState !== 'active') { cancel(); return; }
        const { latitude, longitude, accuracy } = position.coords;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || !Number.isFinite(position.timestamp)) { finish('unavailable'); return; }
        const radius = accuracy !== null && Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null;
        const fix: PhoneFix = { coordinate: [longitude, latitude], timestamp: position.timestamp, accuracy: radius,
          approximate: permission.ios?.accuracy === 'reduced' || radius === null || radius > 100, simulated: position.mocked === true };
        pending.current = null; clearTimer();
        setState({ status: 'ready', fix });
        onFix(fix);
      } catch { finish('unavailable'); }
    })();
  }, [focused, cameraAction, clearTimer, cancel, onFix]);
  const openSettings = useCallback(() => {
    cancel();
    void Linking.openSettings().catch(() => { if (mounted.current) setState(previous => ({ ...previous, status: 'unavailable' })); });
  }, [cancel]);
  return { supported: true, ...state, locate, cancel, openSettings };
};
