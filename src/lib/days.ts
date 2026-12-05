// Local calendar days for History, and trimming a day's positions into a readable list.
import type { Position } from '@/api/schemas';

import { distance } from './geo';

export type Pt = Position & { lat: number; lon: number };

export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Drops a point at the same rounded place (~10 m) as the one before, so the list stays short. */
export function collapse(points: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    const prev = out[out.length - 1];
    if (prev && prev.lat.toFixed(4) === p.lat.toFixed(4) && prev.lon.toFixed(4) === p.lon.toFixed(4)) continue;
    out.push(p);
  }
  return out;
}

/**
 * Points for the map line, oldest first. Wi-Fi/cell guesses wander tens of metres while the watch sits still, which
 * draws a scribble, so: drop guesses rougher than `maxAccuracyM`, and skip a point closer to the last kept one than
 * either point's error (at least `minStepM`).
 */
export function trailLine(points: Pt[], minStepM = 40, maxAccuracyM = 300): [number, number][] {
  const sorted = [...points].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  const out: Pt[] = [];
  for (const p of sorted) {
    if (p.accuracy !== null && p.accuracy > maxAccuracyM) continue;
    const prev = out[out.length - 1];
    if (prev && distance(prev, p) < Math.max(minStepM, prev.accuracy ?? 0, p.accuracy ?? 0)) continue;
    out.push(p);
  }
  return out.map(p => [p.lon, p.lat]);
}

export type Stop = { ts: string; lat: number; lon: number; points: number };

/**
 * "Hôm nay đã đi qua": groups consecutive positions within `radiusM` of the group's first point into one stop.
 * Groups shorter than `minStayMs` are passing through and dropped, except the latest (where the watch is now).
 * Oldest first.
 */
export function stops(points: Pt[], radiusM = 200, minStayMs = 10 * 60_000): Stop[] {
  const sorted = [...points].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  const groups: { first: Pt; last: Pt; n: number; lat: number; lon: number }[] = [];
  for (const p of sorted) {
    const g = groups[groups.length - 1];
    if (g && distance(g.first, p) <= radiusM) {
      g.last = p;
      g.lat += p.lat;
      g.lon += p.lon;
      g.n++;
    } else {
      groups.push({ first: p, last: p, n: 1, lat: p.lat, lon: p.lon });
    }
  }
  return groups
    .filter((g, i) => i === groups.length - 1 || Date.parse(g.last.ts) - Date.parse(g.first.ts) >= minStayMs)
    .map(g => ({ ts: g.first.ts, lat: g.lat / g.n, lon: g.lon / g.n, points: g.n }));
}
