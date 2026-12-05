// Plain-words formatting, ported from web/simple.js (ago, precision) plus the app's error wording.
import { isApiError } from '@/api/errors';
import type { Position } from '@/api/schemas';
import type { StringKey } from '@/i18n';
import { tr } from '@/i18n';

export type T = (key: StringKey, vars?: Record<string, string | number>) => string;

/** Relative within a day; otherwise a local calendar date and minute, consistently without seconds. */
export function formatTime(ts: string | null | undefined, now = Date.now(), t: T = tr): string {
  const value = ts ? Date.parse(ts) : NaN;
  if (!Number.isFinite(value)) return t('never');
  if (now - value < 86400_000) return ago(t, ts, now);
  const d = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "vừa xong" / "5 phút trước" / "2 giờ trước" / "3 ngày trước". */
export function ago(t: T, ts: string | null | undefined, now = Date.now()): string {
  if (!ts) return t('never');
  const ms = Date.parse(ts);
  if (Number.isNaN(ms)) return t('never');
  const s = Math.max(0, (now - ms) / 1000);
  if (s < 60) return t('just_now');
  if (s < 3600) return t('min_ago', { n: Math.round(s / 60) });
  if (s < 86400) return t('h_ago', { n: Math.round(s / 3600) });
  return t('d_ago', { n: Math.round(s / 86400) });
}

/** How long something has been waiting: "3:12" under an hour, then hours and minutes, then days. */
export function elapsed(t: T, ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if (s < 86400) return t('elapsed_hm', { h: Math.floor(s / 3600), m: String(Math.floor((s % 3600) / 60)).padStart(2, '0') });
  return t('elapsed_d', { d: Math.floor(s / 86400) });
}

/**
 * GPS → exact; cell/WiFi ≤ 50 m → "within about N m" (to 10 m); ≤ 400 m → "a few hundred metres"; else km.
 * EView positions name their source (EVIEW.md §3.4): "Navi Beacon, khoảng 10 m", "BLE (đế sạc)…", "Wi-Fi nhà…", and a
 * cell/Wi-Fi lookup is prefixed "Sóng/Wi-Fi, " when `showSource` is set. Beacon/BLE are never called GPS.
 */
export function precision(
  t: T,
  p: Pick<Position, 'source' | 'accuracy'> & { provider?: string | null; anchor?: string | null },
  { showSource = false }: { showSource?: boolean } = {},
): string {
  const m = (fallback: number) => Math.max(10, Math.round((p.accuracy ?? fallback) / 10) * 10);
  const withAnchor = (base: string) => (p.anchor?.trim() ? `${p.anchor.trim()} (${base})` : base);
  if (p.provider === 'beacon') return withAnchor(t('prec_beacon', { m: m(20) }));
  if (p.provider === 'ble') return withAnchor(t('prec_ble', { m: m(25) }));
  if (p.provider === 'wifi-anchor') return withAnchor(t('prec_home_wifi', { m: m(25) }));
  if (p.provider === 'home-wifi') return withAnchor(t('prec_home_wifi', { m: m(30) }));
  if (p.source !== 'lbs') return t('gps');
  const a = p.accuracy ?? 0;
  const text = a <= 50 ? t('within_m', { m: Math.max(10, Math.round(a / 10) * 10) }) : a <= 400 ? t('within_few') : t('rough', { km: (a / 1000).toFixed(1) });
  return showSource ? `${t('src_any_lbs')}, ${text}` : text;
}

/** User-chosen name, else "Đồng hồ 1234" (last 4 digits); an EView device is "Thiết bị 0001", a radar "Phòng C3D4". */
export function watchName(t: T, d: { id: string; name: string | null; protocol?: string | null }): string {
  const n = d.name?.trim();
  if (n) return n;
  return t(d.protocol === 'eview' ? 'device_n' : d.protocol === 'radar' ? 'room_n' : 'watch_n', { n: d.id.slice(-4) });
}

/** Localized message for anything thrown by the API client. */
export function errorMessage(t: T, e: unknown): string {
  if (isApiError(e)) {
    switch (e.kind) {
      case 'auth': return t('err_auth');
      case 'network': return t('err_network');
      case 'timeout': return t('err_timeout');
      case 'parse': return t('err_parse');
      case 'http':
        if (e.message === 'unknown device') return t('err_unknown_device');
        if (e.message === 'read_only') return t('err_read_only');
        if (e.message === 'company_mismatch') return t('err_company_mismatch');
        if (e.message === 'team_not_allowed') return t('err_team_not_allowed');
        if (e.message === 'company_required') return t('err_company_required');
        if (e.message.startsWith('name required')) return t('err_name_required');
        if (e.message === 'admins_only' || e.message === 'team_not_allowed' || e.status === 403 && e.message !== 'bad_origin') return t('err_scope');
        if (e.message === 'bad_origin') return t('err_bad_origin');
        if (e.status === 404 && /^unknown /.test(e.message)) return t('err_scope');
        if (e.status === 429 || e.message === 'too_many_attempts') return t('err_too_many', { s: e.retryAfter ?? 60 });
        if (e.status === 503) return t('err_busy');
        return t('err_server', { e: e.message });
    }
  }
  return t('err_server', { e: e instanceof Error ? e.message : String(e) });
}

export type ServerCheck = { ok: true; url: string } | { ok: false; error: 'https_only' | 'bad_server' };

/** Server address typed by the user: https only (Basic auth is the only protection, APP_BRIEF.md §5.14). */
export function checkServer(input: string): ServerCheck {
  let s = input.trim().replace(/\/+$/, '');
  if (/^http:\/\//i.test(s)) return { ok: false, error: 'https_only' };
  if (!/^https:\/\//i.test(s)) s = 'https://' + s;
  const host = s.slice('https://'.length).split('/')[0] ?? '';
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host) || !host.includes('.')) return { ok: false, error: 'bad_server' };
  return { ok: true, url: s };
}

/** "150 m" / "1.5 km". */
export const radiusText = (t: T, r: number) =>
  r >= 1000 ? t('km', { n: (r / 1000).toFixed(r % 1000 ? 1 : 0) }) : t('meters', { n: Math.round(r) });
