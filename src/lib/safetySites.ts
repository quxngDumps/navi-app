// Navi Safety sites: a site is a zone that applies to every worker (a zone set for one worker is that worker's own geofence).
// "Inside" is worked out on the phone from the last reported position, so it is only ever "reported inside", never live.
import type { Device, Zone } from '@/api/schemas';

import { POSITION_FRESH_MS } from './freshness';
import { distance } from './geo';

export type SiteGroup = { zone: Zone; people: Device[] };
export type Placement = {
  sites: SiteGroup[];
  /** A recent position outside every configured site. */
  roaming: Device[];
  /** A position exists, but it is too old to classify site membership. */
  outdated: Device[];
  /** No position reported at all. */
  unknown: Device[];
};

/** The last position is older than an hour (a position, not the device connection: a connected device can have no recent fix). */
export const hasOldPosition = (d: Device, now: number) => {
  if (!d.position) return false;
  const age = now - Date.parse(d.position.ts);
  // A timestamp that cannot be read is not evidence of a fresh position.
  return !Number.isFinite(age) || age > POSITION_FRESH_MS;
};

/** Whether any shown position is a rough estimate (over 100 m), the only time the list needs to warn about accuracy. */
export const hasRoughPosition = (devices: Device[]) => devices.some(d => (d.position?.accuracy ?? 0) > 100);

export const isSite = (z: Zone) => z.device === '' && z.active !== false && z.lat !== null && z.lon !== null && z.radius !== null && z.radius > 0;

/** The most specific site (smallest radius) whose circle holds the position, or undefined. */
export function siteOf(d: Device, zones: Zone[], now: number): Zone | undefined {
  const p = d.position;
  if (!p || p.lat === null || p.lon === null) return undefined;
  const age = now - Date.parse(p.ts);
  if (!Number.isFinite(age) || age > POSITION_FRESH_MS) return undefined;
  return zones.filter(isSite)
    .filter(z => distance({ lat: z.lat!, lon: z.lon! }, { lat: p.lat!, lon: p.lon! }) <= z.radius!)
    .sort((a, b) => a.radius! - b.radius!)[0];
}

export function placeWorkers(devices: Device[], zones: Zone[], now: number): Placement {
  const sites = zones.filter(isSite).map((zone): SiteGroup => ({ zone, people: [] }));
  const roaming: Device[] = [];
  const outdated: Device[] = [];
  const unknown: Device[] = [];
  for (const d of devices) {
    if (!d.position || d.position.lat === null || d.position.lon === null) { unknown.push(d); continue; }
    if (!Number.isFinite(Date.parse(d.position.ts))) { unknown.push(d); continue; }
    if (hasOldPosition(d, now)) { outdated.push(d); continue; }
    const zone = siteOf(d, zones, now);
    const group = zone ? sites.find(s => s.zone.id === zone.id) : undefined;
    if (group) group.people.push(d);
    else roaming.push(d);
  }
  return { sites, roaming, outdated, unknown };
}
