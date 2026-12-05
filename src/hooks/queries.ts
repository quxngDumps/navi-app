// Server data for screens (TanStack Query). Keys start with the data kind and the watch ID, so a command can
// invalidate exactly what it changed. The query cache is cleared on sign-in/sign-out, so modes never mix.
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useCallback, useEffect, useMemo } from 'react';
import { ensureWearerColors } from '@/state/profiles';

import { isSilentStatus, type Device, type DeviceDetail, type Position } from '@/api/schemas';
import { withBluetoothWrites } from '@/commands/bleOverlay';
import { isSafetyVariant } from '@/config/variant';
import { currentLang } from '@/i18n';
import { needsSetup } from '@/lib/deviceSetup';
import { waitingForWearer } from '@/lib/wearerQueue';
import { reverseGeocode, serverAddress } from '@/lib/geocode';
import { useAccount, useApi } from '@/session/session';

const FOREGROUND_REFRESH = 30_000;

export const qk = {
  devices: ['devices'] as const,
  device: (id: string) => ['device', id] as const,
  alarms: (id: string) => ['alarms', id] as const,
  zoneEvents: ['zoneEvents'] as const,
  state: (id: string) => ['state', id] as const,
  health: (id: string) => ['health', id] as const,
  positions: (id: string, day: string) => ['positions', id, day] as const,
  trail: (id: string) => ['trail', id] as const,
  zones: ['zones'] as const,
  beacons: ['beacons'] as const,
  wifiAnchors: ['wifiAnchors'] as const,
  settings: (id: string) => ['settings', id] as const,
  people: ['people'] as const,
  teams: ['teams'] as const,
  companies: ['companies'] as const,
};

/** The server reports `person_id: null` for a device nobody holds yet; AeroSense rooms are not held by a person. */
export const isUnassigned = (d: Device) => d.person_id === null && d.protocol !== 'radar';
/** Navi Safety does not use AeroSense room sensors: they are left out of every list, count and incident (the code for them stays). */
const notRoom = (d: Device) => d.protocol !== 'radar';
const heldOnly = (rows: Device[]) => rows.filter(d => notRoom(d) && !isUnassigned(d));
const unassignedOnly = (rows: Device[]) => rows.filter(isUnassigned);
const waitingOnly = (rows: Device[]) => rows.filter(d => notRoom(d) && (isUnassigned(d) || needsSetup(d)));
const toSetUpOnly = (rows: Device[]) => rows.filter(d => notRoom(d) && needsSetup(d));
/** A query that is switched off still reads what other screens put in the shared cache, so stage 1 and 2 answer nothing to anyone who may not use them. */
const noDevices = (): Device[] => [];

export function useDevices(subscribed = true) {
  const api = useApi();
  // Navi Safety: a device nobody holds is not a worker yet. It lives in the new-devices inbox, not in team lists or counts.
  const query = useQuery({ queryKey: qk.devices, queryFn: () => api.devices(), refetchInterval: FOREGROUND_REFRESH, subscribed, select: isSafetyVariant() ? heldOnly : undefined });
  useEffect(() => { if (query.data) ensureWearerColors(query.data.map(d => d.id)); }, [query.data]);
  return query;
}

/** Devices that reported in but have no holder (Navi Safety only). */
export function useUnassignedDevices() {
  const api = useApi();
  return useQuery({ queryKey: qk.devices, queryFn: () => api.devices(), refetchInterval: FOREGROUND_REFRESH, select: unassignedOnly, enabled: isSafetyVariant() });
}

/** Navi Safety, platform admin: devices the setup wizard has not been run for. */
export function useDevicesToSetup() {
  const api = useApi();
  const { canSetupDevices } = useAccount();
  return useQuery({ queryKey: qk.devices, queryFn: () => api.devices(), refetchInterval: FOREGROUND_REFRESH, select: canSetupDevices ? toSetUpOnly : noDevices, enabled: isSafetyVariant() && canSetupDevices });
}

/**
 * Stage 2: devices of the company that nobody wears yet (company admin, operator, team lead). `data` stays undefined until
 * both the devices and the people have loaded, so a half-loaded screen never shows a false queue.
 */
export function useWearerQueue() {
  const api = useApi();
  const { canAssignWearers } = useAccount();
  const enabled = isSafetyVariant() && canAssignWearers;
  const devices = useQuery({ queryKey: qk.devices, queryFn: () => api.devices(), refetchInterval: FOREGROUND_REFRESH, enabled });
  const people = useQuery({ queryKey: qk.people, queryFn: () => api.people(), refetchInterval: FOREGROUND_REFRESH, enabled });
  const data = useMemo(
    () => (enabled && devices.data && people.data ? waitingForWearer(devices.data, people.data) : undefined),
    [enabled, devices.data, people.data],
  );
  return { data, devices, people, isLoading: enabled && (devices.isLoading || people.isLoading), isError: devices.isError || people.isError, error: devices.error ?? people.error };
}

/** Everything the "new devices" inbox lists: no holder yet, or not set up yet. */
export function useWaitingDevices() {
  const api = useApi();
  return useQuery({ queryKey: qk.devices, queryFn: () => api.devices(), refetchInterval: FOREGROUND_REFRESH, select: waitingOnly, enabled: isSafetyVariant() });
}

export function usePeople(enabled = true) {
  const api = useApi();
  return useQuery({ queryKey: qk.people, queryFn: () => api.people(), enabled });
}

export function useTeams(enabled = true) {
  const api = useApi();
  return useQuery({ queryKey: qk.teams, queryFn: () => api.teams(), enabled });
}

export function useCompanies(enabled = true) {
  const api = useApi();
  return useQuery({ queryKey: qk.companies, queryFn: () => api.companies(), enabled });
}

export function useDevice(id: string | undefined, subscribed = true) {
  const api = useApi();
  const qc = useQueryClient();
  // `/api/device` has no `status`, so a device the list calls silent must not read as connected on its own page.
  const fromList = useCallback(
    (detail: DeviceDetail) =>
      detail.online && isSilentStatus(qc.getQueryData<Device[]>(qk.devices)?.find(d => d.id === detail.id)?.status) ? { ...detail, online: false } : detail,
    [qc],
  );
  return useQuery({
    select: fromList,
    queryKey: qk.device(id ?? ''),
    queryFn: () => api.device(id!),
    enabled: !!id,
    refetchInterval: FOREGROUND_REFRESH,
    subscribed,
  });
}

export function useAlarms(id: string | undefined, subscribed = true) {
  const api = useApi();
  return useQuery({ queryKey: qk.alarms(id ?? ''), queryFn: () => api.alarms(id!), enabled: !!id, refetchInterval: FOREGROUND_REFRESH, subscribed });
}

export function useZoneEvents(device: string | undefined, subscribed = true) {
  const api = useApi();
  return useQuery({
    queryKey: [...qk.zoneEvents, device ?? ''],
    queryFn: () => api.zoneEvents({ device }),
    enabled: !!device,
    refetchInterval: FOREGROUND_REFRESH,
    subscribed,
  });
}

export function useWatchState(id: string | undefined) {
  const api = useApi();
  return useQuery({ queryKey: qk.state(id ?? ''), queryFn: () => api.state(id!), enabled: !!id });
}

/** EView: the settings the device reported (EVIEW.md §4). Re-read every 15 s while changes wait in the queue. */
export function useDeviceSettings(id: string | undefined, subscribed = true) {
  const api = useApi();
  return useQuery({
    queryKey: qk.settings(id ?? ''),
    // What was written over Bluetooth stays on screen until the server's own copy changes (the device has reported).
    queryFn: async () => withBluetoothWrites(id!, await api.settings(id!)),
    enabled: !!id,
    subscribed,
    staleTime: 30_000,
    placeholderData: prev => prev,
    refetchInterval: q => (q.state.data?.queue.length ? 15_000 : FOREGROUND_REFRESH),
  });
}

export function useHealth(id: string | undefined) {
  const api = useApi();
  return useQuery({ queryKey: qk.health(id ?? ''), queryFn: () => api.health(id!), enabled: !!id });
}

/** Positions of the last 3 hours for the trail on Home. */
export function useTrail(id: string | undefined, subscribed = true) {
  const api = useApi();
  return useQuery({
    queryKey: qk.trail(id ?? ''),
    queryFn: () => api.positions(id!, { from: new Date(Date.now() - 3 * 3600_000), to: new Date() }),
    enabled: !!id,
    refetchInterval: 60_000,
    subscribed,
  });
}

/** One local calendar day (YYYY-MM-DD in the phone's time zone). */
export function usePositionsForDay(id: string | undefined, day: string, subscribed = true) {
  const api = useApi();
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(day);
  return useQuery({
    queryKey: qk.positions(id ?? '', day),
    queryFn: () => {
      const [y, m, d] = day.split('-').map(Number) as [number, number, number];
      const from = new Date(y, m - 1, d, 0, 0, 0, 0);
      // The last millisecond of the day: a report stamped 23:59:59.500 belongs to it.
      const to = new Date(y, m - 1, d, 23, 59, 59, 999);
      return api.positions(id!, { from, to });
    },
    enabled: !!id && valid,
    subscribed,
  });
}

/**
 * Where a worker was when an alarm was raised, for an alarm that carried no fix of its own: the recorded position
 * closest in time (30 minutes before to 10 minutes after). `offsetMin` is negative when the position is older than the alarm.
 */
export function usePositionAround(id: string | undefined, ts: string | undefined, enabled = true) {
  const api = useApi();
  const at = Date.parse(ts ?? '');
  return useQuery({
    queryKey: ['fixAround', id ?? '', ts ?? ''],
    queryFn: async () => {
      const rows = await api.positions(id!, { from: new Date(at - 30 * 60_000), to: new Date(at + 10 * 60_000) });
      const best = rows
        .filter(p => Number.isFinite(Date.parse(p.ts)))
        .sort((a, b) => Math.abs(Date.parse(a.ts) - at) - Math.abs(Date.parse(b.ts) - at))[0];
      return best ? { lat: best.lat, lon: best.lon, offsetMin: Math.round((Date.parse(best.ts) - at) / 60_000) } : null;
    },
    enabled: enabled && !!id && Number.isFinite(at),
    staleTime: Infinity,
  });
}

/** Highest step count per local day, oldest first (phone's UTC offset). */
export function useStepsDaily(id: string | undefined, days: number) {
  const api = useApi();
  const tz = -new Date().getTimezoneOffset();
  return useQuery({ queryKey: ['steps', id ?? '', days, tz], queryFn: () => api.stepsDaily(id!, tz, days), enabled: !!id });
}

export function useZones(subscribed = true) {
  const api = useApi();
  return useQuery({ queryKey: qk.zones, queryFn: () => api.zones(), subscribed });
}

export function useBeacons(subscribed = true) {
  const api = useApi();
  return useQuery({ queryKey: qk.beacons, queryFn: () => api.beacons(), subscribed });
}

export function useWifiAnchors(subscribed = true) {
  const api = useApi();
  return useQuery({ queryKey: qk.wifiAnchors, queryFn: () => api.wifiAnchors(), subscribed });
}

/** "Gần …" for a position: the server's address (S3) if present, else a cached MapTiler lookup. */
export function usePlaceName(p: Pick<Position, 'lat' | 'lon' | 'address'> | null | undefined) {
  useTranslation(); // re-render on language change
  const lang = currentLang();
  const fromServer = p ? serverAddress(p, lang) : null;
  const lat = p?.lat ?? null;
  const lon = p?.lon ?? null;
  const q = useQuery({
    queryKey: ['place', lang, lat?.toFixed(4), lon?.toFixed(4)],
    queryFn: () => reverseGeocode(lat!, lon!, lang),
    enabled: !fromServer && lat !== null && lon !== null,
    // A found address never changes; a miss may be a dropped request, so it is asked again after a minute, not never.
    staleTime: query => (query.state.data ? Infinity : 60_000),
    gcTime: 24 * 3600_000,
  });
  return fromServer ?? q.data ?? null;
}

/** After a command changed something on a watch, re-read what it affects. */
export function invalidateWatch(qc: QueryClient, id: string) {
  return Promise.allSettled([
    qc.invalidateQueries({ queryKey: qk.device(id) }),
    qc.invalidateQueries({ queryKey: qk.devices }),
    qc.invalidateQueries({ queryKey: qk.state(id) }),
    qc.invalidateQueries({ queryKey: qk.settings(id) }),
    qc.invalidateQueries({ queryKey: qk.trail(id) }),
  ]);
}
