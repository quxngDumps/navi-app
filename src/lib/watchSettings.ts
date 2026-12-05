// /api/state → the settings shown in the app (API.md "Mapping to settings"). The watch never reports its settings:
// these are the last values *sent*, or null when unknown ("Chưa rõ trạng thái hiện tại", never "off").
import type { CommandArgs } from '@/api/client';
import type { StateEntry, WatchState } from '@/api/schemas';

export type Known<V> = { value: V; ts: string | null; source: string | null } | null;

const known = <V>(e: StateEntry | undefined, value: (args: string[]) => V | null): Known<V> => {
  if (!e) return null;
  const v = value(e.args);
  return v === null ? null : { value: v, ts: e.ts, source: e.source };
};

const bit = (s: string | undefined): boolean | null => (s === '1' ? true : s === '0' ? false : null);
const int = (s: string | undefined): number | null => {
  if (s === undefined || !/^-?\d+$/.test(s.trim())) return null;
  return Number(s);
};

export type AlarmSlot = { time: string; on: boolean };
export type Alarms = { slots: [AlarmSlot, AlarmSlot, AlarmSlot]; mask: string };

export const DEFAULT_ALARMS: Alarms = {
  slots: [
    { time: '07:00', on: false },
    { time: '12:00', on: false },
    { time: '19:00', on: false },
  ],
  mask: '0111110',
};

/** "7:30" / "07:30" → "07:30"; anything else → null. */
export function normTime(s: string | undefined): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((s ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

/** REMIND args ["HH:MM-on-1", "HH:MM-on-2", "HH:MM-on-3-MASK"]: slot n always has type n (once/daily/weekdays). */
export function parseAlarms(args: string[]): Alarms | null {
  const [d1, d2, d3] = DEFAULT_ALARMS.slots;
  const out: Alarms = { slots: [{ ...d1 }, { ...d2 }, { ...d3 }], mask: DEFAULT_ALARMS.mask };
  let any = false;
  for (const a of args) {
    const [time, on, idx, mask] = a.split('-');
    const i = Number(idx) - 1;
    const t = normTime(time);
    if (!(i >= 0 && i <= 2) || !t) continue;
    out.slots[i] = { time: t, on: on === '1' };
    if (i === 2 && mask && /^[01]{7}$/.test(mask)) out.mask = mask;
    any = true;
  }
  return any ? out : null;
}

export function alarmsToArgs(a: Alarms): CommandArgs['alarms'] {
  const [s1, s2, s3] = a.slots;
  return {
    t1: s1.time, on1: s1.on ? 1 : 0,
    t2: s2.time, on2: s2.on ? 1 : 0,
    t3: s3.time, on3: s3.on ? 1 : 0,
    mask: a.mask,
  };
}

export type Profile = 1 | 2 | 3 | 4;

export function settingsFromState(s: WatchState | undefined) {
  const L = s?.latest ?? {};
  return {
    /** [on, call-on-fall]; toggling must keep `call` as it was. */
    fall: known(L.FALLDOWN, a => {
      const on = bit(a[0]);
      return on === null ? null : { on, call: bit(a[1]) ?? false };
    }),
    removed: known(L.REMOVE ?? L.REMOVESMS, a => bit(a[0])),
    safeMode: known(L.DEVREFUSEPHONESWITCH, a => bit(a[0])),
    profile: known(L.PROFILE, a => {
      const n = int(a[0]);
      return n !== null && n >= 1 && n <= 4 ? (n as Profile) : null;
    }),
    upload: known(L.UPLOAD, a => int(a[0])),
    sos: known(L.SOS, a => [a[0] ?? '', a[1] ?? '', a[2] ?? ''] as [string, string, string]),
    alarms: known(L.REMIND, parseAlarms),
    pedo: known(L.PEDO, a => bit(a[0])),
    sedentary: known(L.SEDENTARY, a => {
      const on = bit(a[0]);
      return on === null ? null : { on, minutes: int(a[1]) ?? 60 };
    }),
    phonebook: (s?.phonebook ?? [])
      .filter(p => p.slot !== null && p.slot >= 1 && p.slot <= 10)
      .map(p => ({ slot: p.slot as number, name: p.name ?? '', number: p.number ?? '', ts: p.ts }))
      .sort((a, b) => a.slot - b.slot),
  };
}

export type WatchSettings = ReturnType<typeof settingsFromState>;

/** Lowest free phone-book slot (1–10), or null when full. */
export function freeSlot(book: { slot: number }[]): number | null {
  const used = new Set(book.map(b => b.slot));
  for (let s = 1; s <= 10; s++) if (!used.has(s)) return s;
  return null;
}

/** "0900 000-001" → "0900000001" (API.md: strip spaces/dashes before sending). */
export const cleanPhone = (s: string) => s.replace(/[\s.()-]/g, '');

export const isPhone = (s: string) => /^\+?\d{1,15}$/.test(s);

/** Upload interval presets (APP_BRIEF.md §3.5): 1 min = 55 s, 10 min, 1 h, 6 h. */
export const UPLOAD_PRESETS = [55, 600, 3600, 21600] as const;

export const SEDENTARY_PRESETS = [30, 60, 90, 120] as const;
