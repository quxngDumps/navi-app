// Display helpers for the Smart screens. Dates are shown in the phone's time zone, like the vendor's callout.
import type { Position } from '@/api/schemas';

/** The Smart overlay adds keys the base `StringKey` union does not know, so Smart helpers take a plain translate function. */
export type ST = (key: string, vars?: Record<string, string | number>) => string;

const pad = (n: number) => String(n).padStart(2, '0');

const parse = (ts: string | null | undefined) => {
  const d = ts ? new Date(ts) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

export const fmtDate = (ts: string | null | undefined) => {
  const d = parse(ts);
  return d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : '—';
};

export const fmtTime = (ts: string | null | undefined) => {
  const d = parse(ts);
  return d ? `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` : '—';
};

/** "2026-10-14 19:59:28", as the vendor's device list shows it. */
export const fmtDateTime = (ts: string | null | undefined) => (parse(ts) ? `${fmtDate(ts)} ${fmtTime(ts)}` : '');

export const fmtLatLon = (p: Pick<Position, 'lat' | 'lon'> | null) =>
  p && p.lat !== null && p.lon !== null ? `${p.lat.toFixed(7)},${p.lon.toFixed(7)}` : '—';

/** How the position was worked out (the vendor's "Signal Type"). The server records source `gps` or `lbs` + provider. */
export function signalType(t: ST, p: Pick<Position, 'source' | 'provider'> | null): string {
  if (!p) return '—';
  if (p.source === 'gps') return t('sm_sig_gps');
  switch (p.provider) {
    case 'beacon': return t('sm_sig_beacon');
    case 'ble': return t('sm_sig_ble');
    case 'home-wifi': return t('sm_sig_home');
    case 'smart': return t('sm_sig_smart');
    default: return t('sm_sig_lbs');
  }
}

/** The server stores EView signal 0–31 as gsm = signal × 100 / 31; the vendor app shows the raw 0–31 value. */
export const signalQuality = (gsm: number | null | undefined) => (gsm === null || gsm === undefined ? '—' : String(Math.round((gsm * 31) / 100)));

export const utcLabel = (minutes: number) => {
  const a = Math.abs(minutes);
  return `UTC${minutes < 0 ? '−' : '+'}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
};

/** 24-hour "HH:MM" ↔ the 12-hour pieces the vendor's wheels show. */
export function to12h(hhmm: string): { hour: number; minute: number; pm: boolean } {
  const [h = '0', m = '0'] = hhmm.split(':');
  const hh = Number(h) % 24;
  return { hour: hh % 12 === 0 ? 12 : hh % 12, minute: Number(m) % 60, pm: hh >= 12 };
}

export function from12h(hour: number, minute: number, pm: boolean): string {
  return `${pad(((hour % 12) + (pm ? 12 : 0)) % 24)}:${pad(minute)}`;
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** Server day mask (bit 0 = Monday) → the vendor's Repeat text. */
export function repeatLabel(t: ST, mask: number): string {
  if (!mask) return t('sm_rep_never');
  if (mask === 127) return t('sm_rep_every');
  return DAYS.filter((_, i) => mask & (1 << i)).map(d => t(`sm_day_${d.toLowerCase()}`)).join(',');
}
