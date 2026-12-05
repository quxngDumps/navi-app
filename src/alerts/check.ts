// The alert check (APP_BRIEF.md §3.3 phase 1): compare what the server has now with what was seen before and post a
// notification for each new thing. A plain function over an ApiClient and a KV store, so the background task (no UI,
// separate JS context), the foreground loop and the tests all run the same code.
//
// Rules:
// - First sync per watch seeds and never notifies (no burst of old history after install or sign-in).
// - /api/alarms is ordered by time, not ID, so seen IDs are kept as a bounded *set* per watch, not a high-water mark.
// - "Not heard from": once per outage when last_seen is older than the threshold, and once when it comes back.
// - Notification identifiers are stable (alarm-<device>-<id>), so a repeat replaces instead of duplicating. An
//   emergency (SOS, fall) uses emergency-<device>, so the EView end/cancel row that follows ("SOS call ended")
//   replaces it instead of adding a second alert.
// - Rows the device stored while offline (EView `historical`) or older than LIVE_MS are history: recorded, never
//   announced.
import type { ApiClient } from '@/api/client';
import type { Alarm, Device, ZoneEvent } from '@/api/schemas';
import { currentLang } from '@/i18n';
import { isEndRow, kindText, kindType, rowSeverity, splitKinds } from '@/lib/alarms';
import { watchName, type T } from '@/lib/format';
import { reverseGeocode, serverAddress } from '@/lib/geocode';
import { getJSON, setJSON, type KV } from '@/storage/kv';

import type { AlertPrefs } from './prefs';

export type Channel = 'urgent' | 'info';
/** Which emergency sound a notice makes: SOS button, fall, or low battery. Other notices use their channel's default. */
export type NoticeSound = 'sos' | 'fall' | 'lowbat';

export type Notice = {
  id: string;
  channel: Channel;
  title: string;
  body: string;
  device: string;
  /** Alarm row ID, so tapping an urgent notification can open the emergency screen. */
  alarm?: string;
  sound?: NoticeSound;
};

type DeviceState = {
  seededAt: string;
  alarms: string[]; // seen alarm IDs, newest last
  zones: string[]; // seen zone-event IDs
  offlineNotified: boolean;
};

export type AlertState = {
  devices: Record<string, DeviceState>;
  welfareCursor?: number;
  seenWelfare?: string[];
};

export const STATE_KEY = 'alerts.state';
export const LAST_CHECK_KEY = 'alerts.lastCheck';
export const LAST_ERROR_KEY = 'alerts.lastError';

export function resetAlertState(kv: KV) {
  kv.remove(STATE_KEY);
  kv.remove(LAST_CHECK_KEY);
  kv.remove(LAST_ERROR_KEY);
}

const MAX_SEEN = 500;
const MAX_WELFARE_PAGES = 10;
/** Alarms older than this are history, not an emergency (EVIEW.md §3.5): recorded but not announced. */
export const LIVE_MS = 2 * 3600_000;
/** Zone events older than this are recorded but not announced (e.g. the server back-filled old data). */
const STALE_MS = 24 * 3600_000;

export type CheckDeps = {
  api: ApiClient;
  kv: KV;
  prefs: AlertPrefs;
  t: T;
  notify: (n: Notice) => Promise<void>;
  now?: () => number;
  /** Local clock formatter for the notification body ("14:05"). */
  timeOf?: (ts: string) => string;
  /**
   * Server push (S2) is delivering alerts: record what is new but post nothing, so nothing arrives twice. The check
   * keeps running so it can take over again as soon as push stops working.
   */
  quiet?: boolean;
  /** False once the session this check started under has ended; the state is then not written. */
  active?: () => boolean | Promise<boolean>;
};

export type CheckResult = { posted: number; seeded: string[] };

const maxNumericId = (ids: string[]) => {
  let m = -1;
  for (const id of ids) {
    const n = Number(id);
    if (Number.isFinite(n) && n > m) m = n;
  }
  return m >= 0 ? String(m) : undefined;
};

const remember = (seen: string[], ids: string[]) => {
  const set = new Set(seen);
  for (const id of ids) set.add(id);
  // Keep the most recent MAX_SEEN by numeric ID (IDs grow over time even though rows are sorted by ts).
  return [...set].sort((a, b) => Number(a) - Number(b)).slice(-MAX_SEEN);
};

const defaultTime = (ts: string) => {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function loadAlertState(kv: KV): AlertState {
  return getJSON<AlertState>(kv, STATE_KEY, { devices: {} });
}

export async function runAlertCheck(deps: CheckDeps): Promise<CheckResult> {
  const { api, kv, prefs, t, notify } = deps;
  const now = deps.now ?? Date.now;
  const timeOf = deps.timeOf ?? defaultTime;
  const state = loadAlertState(kv);
  const result: CheckResult = { posted: 0, seeded: [] };

  const devices = await api.devices();
  const post = async (n: Notice) => {
    if (deps.quiet) return;
    await notify(n);
    result.posted++;
  };

  // A session that ended while this check was running must not get its state written back (it would seed the next account).
  const save = async () => {
    if (deps.active && !(await deps.active())) return false;
    setJSON(kv, STATE_KEY, state);
    return true;
  };

  // One failing watch must not stop the others, and what was learned about each watch is stored as soon as it is
  // known: a failure late in the run then never makes the next check announce an SOS a second time.
  let failure: unknown;
  let succeeded = 0;
  for (const d of devices) {
    try {
      await checkDevice(d);
      succeeded++;
      if (!(await save())) return result;
    } catch (e) {
      failure ??= e;
    }
  }
  if (devices.length && !succeeded) throw failure;

  async function checkDevice(d: Device) {
    const prev = state.devices[d.id];
    const sinceAlarm = prev ? maxNumericId(prev.alarms) : undefined;
    const sinceZone = prev ? maxNumericId(prev.zones) : undefined;
    // since_id is S1 (SERVER_REQUESTS.md); a server without it returns everything and the seen set filters.
    const [alarms, zoneEvents] = await Promise.all([api.alarms(d.id, sinceAlarm), api.zoneEvents({ device: d.id, sinceId: sinceZone })]);
    const offlineNow = isOffline(d, prefs.offlineMinutes, now());

    if (!prev) {
      state.devices[d.id] = {
        seededAt: new Date(now()).toISOString(),
        alarms: remember([], alarms.map(a => a.id)),
        zones: remember([], zoneEvents.map(e => e.id)),
        // An outage that is already going on at install time is not announced.
        offlineNotified: offlineNow,
      };
      result.seeded.push(d.id);
      return;
    }

    const seenA = new Set(prev.alarms);
    const newAlarms = alarms.filter(a => !seenA.has(a.id)).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
    const seenZ = new Set(prev.zones);
    const newZones = zoneEvents.filter(e => !seenZ.has(e.id) && e.device === d.id).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));

    const resolvePlace = async (lat: number | null | undefined, lon: number | null | undefined, dev: Device): Promise<string | null> => {
      const srvAddr = dev.position ? serverAddress(dev.position, currentLang()) : null;
      const useLat = lat ?? dev.position?.lat ?? null;
      const useLon = lon ?? dev.position?.lon ?? null;
      if (lat == null && lon == null && srvAddr) return srvAddr;
      if (useLat == null || useLon == null) return srvAddr;
      try {
        const addr = await Promise.race([
          reverseGeocode(useLat, useLon, currentLang()),
          new Promise<null>(res => setTimeout(() => res(null), 2000)),
        ]);
        if (addr) return addr;
      } catch {
        // Fallback to coordinates below.
      }
      return `${useLat.toFixed(5)}, ${useLon.toFixed(5)}`;
    };

    for (const a of newAlarms) {
      const place = await resolvePlace(a.lat, a.lon, d);
      const n = alarmNotice(t, d, a, prefs, timeOf, now(), place);
      if (n) await post(n);
    }
    for (const e of newZones) {
      const place = await resolvePlace(e.lat, e.lon, d);
      const n = zoneNotice(t, d, e, prefs, timeOf, now(), place);
      if (n) await post(n);
    }

    // The flag means "this outage was announced"; with the alert off nothing was, so turning it on later still can.
    let offlineNotified = prev.offlineNotified;
    if (offlineNow && !offlineNotified) {
      if (prefs.offline) {
        const place = await resolvePlace(null, null, d);
        const isVi = currentLang() === 'vi';
        const parts = [t('n_offline', { ago: agoMinutes(t, d.last_seen, now()) }), place].filter(Boolean);
        await post({
          id: `offline-${d.id}`,
          channel: 'info',
          title: `${watchName(t, d)} - ${isVi ? 'Mất kết nối' : 'Offline'}`,
          body: parts.join(', '),
          device: d.id,
        });
        offlineNotified = true;
      }
    } else if (!offlineNow && offlineNotified) {
      // Only announce the return if the outage was announced.
      if (prefs.offline) {
        const isVi = currentLang() === 'vi';
        await post({
          id: `offline-${d.id}`,
          channel: 'info',
          title: `${watchName(t, d)} - ${isVi ? 'Đã kết nối lại' : 'Back online'}`,
          body: t('n_back'),
          device: d.id,
        });
      }
      offlineNotified = false;
    }

    state.devices[d.id] = {
      ...prev,
      alarms: remember(prev.alarms, newAlarms.map(a => a.id)),
      zones: remember(prev.zones, newZones.map(e => e.id)),
      offlineNotified,
    };
  }

  // Welfare live event feed (§Live welfare event feed update — 2026-11-06)
  try {
    if (state.welfareCursor === undefined) {
      // First sync starts a silent baseline without notifying
      const baseline = await api.welfareEvents();
      state.welfareCursor = baseline.cursor;
      state.seenWelfare = [];
      if (!(await save())) return result;
    } else {
      let cursor = state.welfareCursor;
      let hasMore = true;
      let pages = 0;
      const seenWelfare = new Set(state.seenWelfare ?? []);
      while (hasMore && pages++ < MAX_WELFARE_PAGES) {
        const page = await api.welfareEvents(cursor, 50);
        for (const ev of page.events) {
          const key = `${ev.id}:${ev.kind}`;
          if (seenWelfare.has(key)) continue;
          seenWelfare.add(key);

          // Deduplicate by (id, kind), skip stale timestamps (> LIVE_MS)
          const age = now() - Date.parse(ev.ts);
          if (prefs.welfare && Number.isFinite(age) && age <= LIVE_MS && ev.device && (ev.kind === 'WELFARE_CHECKIN' || ev.kind === 'WELFARE_CHECKOUT')) {
            const device = ev.device;
            const title = ev.name || device;
            const textKey = ev.kind === 'WELFARE_CHECKIN' ? 'a_WELFARE_CHECKIN' : 'a_WELFARE_CHECKOUT';
            const body = `${t(textKey)}, ${timeOf(ev.ts)}`;
            // Native FCM push defaults to falls only; app triggers push/local notification directly
            await notify({
              id: `welfare-${device}-${ev.id}-${ev.kind}`,
              channel: 'info',
              title,
              body,
              device,
            });
            result.posted++;
          }
        }
        // Stop when the server stops advancing: a cursor that stays put with "more" set would loop forever.
        hasMore = page.has_more && page.events.length > 0 && page.cursor > cursor;
        cursor = Math.max(cursor, page.cursor);
        state.welfareCursor = cursor;
        state.seenWelfare = [...seenWelfare].slice(-MAX_SEEN);
        if (!(await save())) return result;
      }
    }
  } catch {
    // Gracefully ignore if server does not have /api/welfare_events
  }

  if (!(await save())) return result;
  kv.set(LAST_CHECK_KEY, new Date(now()).toISOString());
  kv.remove(LAST_ERROR_KEY);
  return result;
}

export function isOffline(d: Pick<Device, 'last_seen'>, minutes: number, now: number): boolean {
  if (!d.last_seen) return false; // never seen: nothing to compare against
  const t = Date.parse(d.last_seen);
  return Number.isFinite(t) && now - t > minutes * 60_000;
}

function agoMinutes(t: T, ts: string | null, now: number) {
  const ms = ts ? now - Date.parse(ts) : 0;
  const min = Math.max(1, Math.round(ms / 60_000));
  return min < 120 ? t('min_ago', { n: min }) : t('h_ago', { n: Math.round(min / 60) });
}

export function alarmNotice(
  t: T,
  d: Device,
  a: Alarm,
  prefs: AlertPrefs,
  timeOf: (ts: string) => string,
  now: number,
  place?: string | null,
): Notice | null {
  const age = now - Date.parse(a.ts);
  if (a.historical || !Number.isFinite(age) || age > LIVE_MS) return null;
  const kinds = splitKinds(a.kind);
  const wanted = kinds.filter(k => prefs[kindType(k)]);
  if (!wanted.length) return null;
  const severity = rowSeverity(wanted);
  // An end/cancel row takes over the emergency notification (same identifier) as a calm "info" notice.
  const emergency = severity === 'critical' || isEndRow(wanted);
  const name = watchName(t, d);
  const isVi = currentLang() === 'vi';
  const kindLabel = wanted.map(k => kindText(t, k)).join(', ');
  const time = timeOf(a.ts);
  const batText = d.battery != null ? `${isVi ? 'Pin' : 'Battery'} ${d.battery}%` : null;
  const isLowBat = severity !== 'critical' && wanted.some(k => kindType(k) === 'lowbat');

  let title: string;
  let bodyParts: (string | null | undefined)[];

  if (severity === 'critical') {
    title = `${isVi ? 'Khẩn cấp' : 'Emergency'}: ${kindLabel} - ${name}`;
    bodyParts = [place, batText, time];
  } else if (isLowBat) {
    const pct = d.battery != null ? ` (${d.battery}%)` : '';
    title = `${name} - ${isVi ? 'Pin yếu' : 'Low battery'}${pct}`;
    bodyParts = [place, isVi ? 'Vui lòng sạc thiết bị' : 'Please charge the device', time];
  } else {
    title = `${name} - ${kindLabel}`;
    bodyParts = [place, time];
  }

  return {
    id: emergency ? `emergency-${d.id}` : `alarm-${d.id}-${a.id}`,
    channel: severity === 'critical' ? 'urgent' : 'info',
    title,
    body: bodyParts.filter(Boolean).join(', '),
    device: d.id,
    alarm: a.id,
  };
}

function zoneNotice(
  t: T,
  d: Device,
  e: ZoneEvent,
  prefs: AlertPrefs,
  timeOf: (ts: string) => string,
  now: number,
  place?: string | null,
): Notice | null {
  const age = now - Date.parse(e.ts);
  if (!prefs.zone || !Number.isFinite(age) || age > STALE_MS) return null;
  const isVi = currentLang() === 'vi';
  const zone = e.zone_name?.trim() || (isVi ? 'vùng an toàn' : 'safe zone');
  const action = e.kind === 'enter' ? (isVi ? 'Vào' : 'Entered') : isVi ? 'Ra khỏi' : 'Left';
  return {
    id: `zone-${d.id}-${e.id}`,
    channel: 'info',
    title: `${watchName(t, d)} - ${action} ${zone}`,
    body: [place, timeOf(e.ts)].filter(Boolean).join(', '),
    device: d.id,
  };
}
