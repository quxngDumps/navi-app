import type { DeviceDetail, Zone } from '@/api/schemas';
import type { LonLat } from '@/components/maps/contract';
import { askPhoneAndCall, dial } from '@/components/PhoneSheet';
import { kindSeverity, kindType } from '@/lib/alarms';
import { distance } from '@/lib/geo';
import { isSite } from '@/lib/safetySites';
import { signalOf } from '@/lib/status';
import type { T } from '@/lib/format';
import type { PhName } from '@/theme/phosphor';

/** Battery glyph for an incident device readout. */
export function batteryIconOf(level: number | null | undefined): PhName {
  if (level == null || level < 20) return 'batteryLow';
  if (level >= 70) return 'batteryFull';
  return 'batteryMedium';
}

/** Human-readable signal telemetry with matching Phosphor icon. */
export function signalReadout(t: T, device: Pick<DeviceDetail, 'online' | 'last_report'> | null | undefined): { icon: PhName; label: string; online: boolean } | null {
  if (!device) return null;
  if (!device.online) return { icon: 'offline', label: t('safety_offline'), online: false };
  const sig = signalOf(device);
  // Online but no signal reading yet: say so plainly, not "4G Unknown" beside a Wi-Fi symbol.
  if (sig === 'unknown') return { icon: 'wifi', label: t('signal_unknown' as 'signal_strong'), online: true };
  return { icon: 'wifi', label: `4G ${t(`signal_${sig}` as 'signal_strong')}`, online: true };
}

/** The place line of an incident: site and coordinates when both exist, whichever exists otherwise. Never assumes a fix. */
export function incidentLocationLine(site: string | null, place: string | null, lat: number | null, lon: number | null, unknown: string): string {
  const coords = place ?? (lat !== null && lon !== null ? `${lat.toFixed(5)}, ${lon.toFixed(5)}` : null);
  if (site) return coords ? `${site} - ${coords}` : site;
  return coords ?? unknown;
}

/** Matching geofence site for an incident coordinate, or the worker's assigned site fallback. */
export function resolveIncidentSite(
  lat: number | null | undefined,
  lon: number | null | undefined,
  zones: Zone[],
  fallbackSite?: string | null,
): string | null {
  if (lat != null && lon != null) {
    const match = zones
      .filter(isSite)
      .filter(z => distance({ lat: z.lat!, lon: z.lon! }, { lat, lon }) <= z.radius!)
      .sort((a, b) => a.radius! - b.radius!)[0];
    if (match?.name) return match.name;
  }
  return fallbackSite?.trim() || null;
}

/** Map circles ready for WatchMap from active site geofences. */
export function siteCirclesForMap(zones: Zone[]): { id: string; center: LonLat; radius: number; name?: string }[] {
  return zones
    .filter(isSite)
    .map(z => ({ id: z.id, center: [z.lon!, z.lat!] as LonLat, radius: z.radius!, name: z.name || undefined }));
}

/** Short local HH:mm timestamp without repeating relative text. */
export function clockTime(ts: string | null | undefined): string {
  const ms = ts ? Date.parse(ts) : NaN;
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Dial the worker immediately or prompt for a phone number first. */
export function callIncidentWorker(
  phone: string | null | undefined,
  deviceId: string | undefined,
  name: string,
  beforePrompt?: () => void,
): void {
  if (phone) {
    dial(phone);
    return;
  }
  if (deviceId) {
    beforePrompt?.();
    askPhoneAndCall(deviceId, name);
  }
}

/** One symbol per kind of alert, so a list can be scanned by shape before it is read. SOS and fall come first. */
export function kindGlyph(kinds: string[]): PhName {
  const critical = kinds.find(k => kindSeverity(k) === 'critical') ?? kinds[0] ?? 'UNKNOWN';
  switch (kindType(critical)) {
    case 'sos': return 'siren';
    case 'fall': return 'fall';
    case 'still': return 'walk';
    case 'tilt': return 'sliders';
    case 'welfare': return 'clock';
    case 'lowbat': return 'batteryLow';
    case 'zone': return 'geofence';
    case 'offline': return 'offline';
    default: return 'warning';
  }
}
