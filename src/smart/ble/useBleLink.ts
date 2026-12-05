// A live Bluetooth connection to one chosen device. It connects when opened, reads the settings that can be changed
// over Bluetooth, and sends changes through the same connection, reading each one back before it reports success.
import { useCallback, useEffect, useRef, useState } from 'react';

import { BLE_KEYS, MULTI_SLOT_KEYS, sameBytes } from './codecs';
import {
  configWrite, decodeFall, decodeServer, describeValue, encodeServer, FALL_KEY, fallAlarmWrite, INFO_KEYS, isAccepted,
  RINGTONE_KEY, ringtoneWrite, sameServer, SERVER_KEY, serverWrite, validServer,
  type FallAlarm, type ServerAddress,
} from './frame';
import { backupFor, forgetBackup, keepBackup } from './setup';
import { answered, answeredAll, loadBle, message, openSession, permitted, ready, type Session } from './session';

const REPLY_MS = 1_500;
const WRITE_REPLY_MS = 5_000;

/** Top most-used keys trickled in the background after connect so first-time tile opens are instant. */
const TRICKLE_KEYS: readonly number[] = [
  FALL_KEY,
  RINGTONE_KEY,
  BLE_KEYS.contacts,
  BLE_KEYS.sosOption,
  BLE_KEYS.workingMode,
  BLE_KEYS.powerAlert,
  BLE_KEYS.beaconList,
  BLE_KEYS.homeWifi,
];

export type LinkState = 'connecting' | 'connected' | 'denied' | 'off' | 'failed';
export type Outcome = 'saved' | 'refused' | 'mismatch' | 'failed' | 'invalid';
export type CommandOutcome = 'ok' | 'sent' | 'refused' | 'failed';

export function useBleLink(peripheral: string | undefined) {
  const [state, setState] = useState<LinkState>('connecting');
  const [problem, setProblem] = useState('');
  const [fall, setFall] = useState<FallAlarm | null>(null);
  const [ringtone, setRingtone] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [values, setValues] = useState<Record<number, number[]>>({});
  const [lists, setLists] = useState<Record<number, number[][]>>({});
  const [loadedVersion, setLoadedVersion] = useState(0);
  const session = useRef<Session | null>(null);
  const loadedKeys = useRef<Set<number>>(new Set());
  const priorityPending = useRef(0);
  const opQueue = useRef<Promise<unknown>>(Promise.resolve());

  const enqueue = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const run = opQueue.current.then(fn, fn);
    opQueue.current = run.then(() => undefined, () => undefined);
    return run;
  }, []);

  const readSingleKey = useCallback(async (link: Session, key: number) => {
    const frame = await link.read([key], REPLY_MS).catch(() => null);
    loadedKeys.current.add(key);
    if (MULTI_SLOT_KEYS.has(key)) {
      const all = answeredAll(frame, key) ?? [];
      setLists(prev => ({ ...prev, [key]: all }));
      if (all[0]) setValues(prev => ({ ...prev, [key]: all[0]! }));
    } else {
      const v = answered(frame, key);
      if (v) {
        setValues(prev => ({ ...prev, [key]: v }));
        if (key === FALL_KEY) setFall(decodeFall(v));
        if (key === RINGTONE_KEY && v.length === 1) setRingtone(v[0]!);
      }
    }
    setLoadedVersion(n => n + 1);
  }, []);

  useEffect(() => {
    if (!peripheral) return;
    let alive = true;
    let opened: Session | null = null;
    loadedKeys.current = new Set();
    priorityPending.current = 0;
    void (async () => {
      setState('connecting');
      setProblem('');
      setReading(false);
      setValues({});
      setLists({});
      setFall(null);
      setRingtone(null);
      setLoadedVersion(0);
      try {
        if (!(await permitted())) return alive && setState('denied');
        const ble = await loadBle();
        if (!(await ready(ble))) return alive && setState('off');
        // A connection right after another one often drops once, so connecting gets a second try.
        for (let n = 0; n < 2 && !opened; n++) {
          try {
            opened = await openSession(ble, peripheral);
          } catch (e) {
            if (n === 1) throw e;
          }
        }
        if (!opened) return;
        if (!alive) return void (await opened.close());
        session.current = opened;
        // Mark connected immediately so the user never waits on a 40-key preload loop;
        // then quietly trickle the top keys while yielding immediately to any tile open.
        setState('connected');
        const activeLink = opened;
        void (async () => {
          for (const key of TRICKLE_KEYS) {
            if (!alive || session.current !== activeLink) return;
            if (loadedKeys.current.has(key)) continue;
            // Pause trickle if the user opened a tile or is saving.
            while (priorityPending.current > 0 && alive && session.current === activeLink) {
              await new Promise(res => setTimeout(res, 120));
            }
            if (!alive || session.current !== activeLink) return;
            if (loadedKeys.current.has(key)) continue;
            await enqueue(async () => {
              if (!alive || session.current !== activeLink || loadedKeys.current.has(key)) return;
              await readSingleKey(activeLink, key);
            });
          }
        })();
      } catch (e) {
        if (!alive) return;
        setProblem(message(e));
        setState('failed');
      }
    })();
    return () => {
      alive = false;
      session.current = null;
      void opened?.close();
    };
  }, [peripheral, attempt, enqueue, readSingleKey]);

  /** Lazily reads only the keys needed by the currently opened tile, skipping already-cached keys. */
  const readKeys = useCallback((keys: readonly number[], force = false) => {
    const unique = [...new Set(keys)].filter(k => force || !loadedKeys.current.has(k));
    if (!unique.length || !session.current) return Promise.resolve();
    priorityPending.current += 1;
    return enqueue(async () => {
      const link = session.current;
      if (!link) return;
      const missing = unique.filter(k => force || !loadedKeys.current.has(k));
      if (!missing.length) return;
      setReading(true);
      try {
        for (const key of missing) {
          if (session.current !== link) return;
          await readSingleKey(link, key);
        }
      } finally {
        setReading(false);
      }
    }).finally(() => {
      priorityPending.current = Math.max(0, priorityPending.current - 1);
    });
  }, [enqueue, readSingleKey]);

  const isLoaded = useCallback(
    (keys: readonly number[]) => {
      void loadedVersion;
      return keys.every(k => loadedKeys.current.has(k));
    },
    [loadedVersion],
  );

  /** Sends one change, reads it back, and only reports "saved" when the device shows what was sent. */
  const change = async (build: (sid: number) => number[], key: number, matches: (value: number[]) => boolean): Promise<Outcome> => {
    const link = session.current;
    if (!link || busy || reading) return 'failed';
    setBusy(true);
    try {
      const reply = await link.send(build, WRITE_REPLY_MS);
      if (!reply || !isAccepted(reply)) return 'refused';
      const now = answered(await link.read([key], WRITE_REPLY_MS), key);
      return now && matches(now) ? 'saved' : 'mismatch';
    } catch (e) {
      setProblem(message(e));
      setState('failed');
      return 'failed';
    } finally {
      setBusy(false);
    }
  };

  const saveFall = async (next: FallAlarm) => {
    const outcome = await change(sid => fallAlarmWrite(next, sid), FALL_KEY, v => {
      const now = decodeFall(v);
      return !!now && now.on === next.on && now.call === next.call && now.level === next.level;
    });
    if (outcome === 'saved') setFall(next);
    return outcome;
  };

  const saveRingtone = async (percent: number) => {
    const outcome = await change(sid => ringtoneWrite(percent, sid), RINGTONE_KEY, v => v.length === 1 && v[0] === percent);
    if (outcome === 'saved') {
      setRingtone(percent);
      setValues(v => ({ ...v, [RINGTONE_KEY]: [percent] }));
    }
    return outcome;
  };

  /** The device's server address. The old one is kept on this phone before the first change, so it can be put back. */
  const saveServer = async (next: ServerAddress): Promise<Outcome> => {
    if (!validServer(next)) return 'invalid';
    const imei = values[INFO_KEYS.imei] ? describeValue(values[INFO_KEYS.imei]!) : null;
    const before = decodeServer(values[SERVER_KEY]);
    if (imei && before) keepBackup(imei, before);
    const outcome = await change(sid => serverWrite(next, sid), SERVER_KEY, v => sameServer(decodeServer(v), next));
    if (outcome === 'saved') setValues(v => ({ ...v, [SERVER_KEY]: encodeServer(next) }));
    return outcome;
  };

  /** Puts back the address saved before the first change. */
  const restoreServer = async (): Promise<Outcome> => {
    const imei = values[INFO_KEYS.imei] ? describeValue(values[INFO_KEYS.imei]!) : null;
    const old = imei ? backupFor(imei) : null;
    if (!imei || !old) return 'invalid';
    const outcome = await saveServer(old);
    if (outcome === 'saved') forgetBackup(imei);
    return outcome;
  };

  /** Generic single-key write with readback verification. Updates `values[key]` on success. */
  const writeValue = async (key: number, bytes: number[], matches?: (now: number[]) => boolean): Promise<Outcome> => {
    const link = session.current;
    if (!link || busy || reading) return 'failed';
    setBusy(true);
    try {
      const reply = await link.send(sid => configWrite(key, bytes, sid), WRITE_REPLY_MS);
      if (!reply || !isAccepted(reply)) return 'refused';
      const now = answered(await link.read([key], WRITE_REPLY_MS), key);
      if (!now || !(matches ? matches(now) : sameBytes(now, bytes))) return 'mismatch';
      setValues(v => ({ ...v, [key]: now }));
      if (key === RINGTONE_KEY && now.length === 1) setRingtone(now[0]!);
      if (key === FALL_KEY) setFall(decodeFall(now));
      return 'saved';
    } catch (e) {
      setProblem(message(e));
      setState('failed');
      return 'failed';
    } finally {
      setBusy(false);
    }
  };

  /** Multi-slot key write (contacts, alarm clocks, Wi-Fi/beacon lists) with full-list readback. */
  const writeListItem = async (key: number, bytes: number[], matches: (items: number[][]) => boolean): Promise<Outcome> => {
    const link = session.current;
    if (!link || busy || reading) return 'failed';
    setBusy(true);
    try {
      const reply = await link.send(sid => configWrite(key, bytes, sid), WRITE_REPLY_MS);
      if (!reply || !isAccepted(reply)) return 'refused';
      const frame = await link.read([key], WRITE_REPLY_MS);
      const all = answeredAll(frame, key);
      if (all === null || !matches(all)) return 'mismatch';
      setLists(prev => ({ ...prev, [key]: all }));
      if (all[0]) setValues(v => ({ ...v, [key]: all[0]! }));
      return 'saved';
    } catch (e) {
      setProblem(message(e));
      setState('failed');
      return 'failed';
    } finally {
      setBusy(false);
    }
  };

  /** Writes several config keys sequentially (e.g. volume channels, working mode + intervals, APN trio). */
  const writeMany = async (writes: { key: number; bytes: number[]; matches?: (now: number[]) => boolean }[]): Promise<Outcome> => {
    const link = session.current;
    if (!link || busy || reading) return 'failed';
    if (!writes.length) return 'saved';
    setBusy(true);
    try {
      const updates: Record<number, number[]> = {};
      for (const w of writes) {
        const reply = await link.send(sid => configWrite(w.key, w.bytes, sid), WRITE_REPLY_MS);
        if (!reply || !isAccepted(reply)) return 'refused';
        const now = answered(await link.read([w.key], WRITE_REPLY_MS), w.key);
        if (!now || !(w.matches ? w.matches(now) : sameBytes(now, w.bytes))) return 'mismatch';
        updates[w.key] = now;
      }
      setValues(v => ({ ...v, ...updates }));
      if (updates[RINGTONE_KEY]?.length === 1) setRingtone(updates[RINGTONE_KEY]![0]!);
      if (updates[FALL_KEY]) setFall(decodeFall(updates[FALL_KEY]!));
      return 'saved';
    } catch (e) {
      setProblem(message(e));
      setState('failed');
      return 'failed';
    } finally {
      setBusy(false);
    }
  };

  /** Sends a system or data command (Find Me, Clear GPS, Reboot, Shutdown, Start Continuous Locate). */
  const sendCommand = async (build: (sid: number) => number[]): Promise<CommandOutcome> => {
    const link = session.current;
    if (!link || busy || reading) return 'failed';
    setBusy(true);
    try {
      const reply = await link.send(build, REPLY_MS);
      return !reply ? 'sent' : isAccepted(reply) ? 'ok' : 'refused';
    } catch (e) {
      setProblem(message(e));
      setState('failed');
      return 'failed';
    } finally {
      setBusy(false);
    }
  };

  return {
    state, problem, fall, ringtone, busy: busy || reading, reading, values, lists, readKeys, isLoaded,
    saveFall, saveRingtone, saveServer, restoreServer, writeValue, writeListItem, writeMany, sendCommand,
    retry: () => setAttempt(n => n + 1),
  };
}
