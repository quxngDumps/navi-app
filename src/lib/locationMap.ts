import type { Device, Position } from '@/api/schemas';
import { freshness } from './freshness';
import type { WearerColor } from './wearerIdentity';

export type MapPoint = { id: string; name: string; initials?: string; coordinate: [number, number]; stale: boolean; detail?: string; color?: WearerColor; ring?: 'sos' | 'safe' | 'text2';
  /** Navi Safety: status colours the pin and decides who gets a label; the identity colour is not used. */
  status?: 'incident' | 'handled' | 'problem' | 'offline' | 'ok'; statusText?: string };
export type MapFrame = { center: [number, number]; zoom: number; preserveCloserZoom?: boolean } | { bounds: [number, number, number, number] };

/** Short 1-2 character initials for compact circular map markers (e.g. "BV. Hùng" -> "BH"). */
export function workerInitials(name: string): string {
  const parts = name.trim().replace(/[.,]+/g, ' ').split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]![0]!.toLocaleUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toLocaleUpperCase();
}
export type MapIntent = { frame: MapFrame; revision: number };
export type MapPadding = { top: number; right: number; bottom: number; left: number };
export type LocationDetent = 'peek' | 'compact' | 'expanded';

/** How far and how fast a finger moved while dragging the sheet (a PanResponder gesture state, reduced to what the sheet needs). */
export type SwipeMove = { dx: number; dy: number; vy: number };

/**
 * Whether a drag that starts on the person card itself (not on the handle) should move the sheet instead of scrolling its content.
 * Only mostly vertical drags count. While only the summary shows there is nothing to scroll, so every such drag moves the sheet;
 * once the details are open, only a downward pull from the very top closes it again and everything else scrolls.
 */
export function swipeCaptures(detent: LocationDetent, g: Pick<SwipeMove, 'dx' | 'dy'>, atTop: boolean): boolean {
  if (Math.abs(g.dy) <= 10 || Math.abs(g.dy) <= Math.abs(g.dx)) return false;
  if (detent !== 'expanded') return true;
  return g.dy > 0 && atTop;
}

/**
 * Where a released drag leaves the sheet, or null when it was too short to count. `skipCompact` goes straight between the summary
 * (peek) and the open details (expanded), for a card whose summary already fits the peek height.
 */
export function swipeTarget(detent: LocationDetent, g: Pick<SwipeMove, 'dy' | 'vy'>, skipCompact = false): LocationDetent | null {
  if (g.dy < -24 || g.vy < -0.4) return detent === 'peek' ? (skipCompact ? 'expanded' : 'compact') : 'expanded';
  if (g.dy > 24 || g.vy > 0.4) return detent === 'expanded' ? (skipCompact ? 'peek' : 'compact') : 'peek';
  return null;
}

export function positionCoordinate(p: Position | null | undefined): [number, number] | null {
  if (!p || p.lon === null || p.lat === null || !Number.isFinite(p.lon) || !Number.isFinite(p.lat) || Math.abs(p.lon) > 180 || Math.abs(p.lat) > 90) return null;
  return [p.lon, p.lat];
}

export function locationPoints(devices: Device[], name: (d: Device) => string, now = Date.now(), identity?: (d: Device) => Pick<MapPoint, 'color' | 'detail' | 'ring' | 'status' | 'statusText'>): MapPoint[] {
  return devices.flatMap(d => {
    const coordinate = positionCoordinate(d.position);
    return coordinate ? [{ id: d.id, name: name(d), coordinate, stale: freshness(d.position!.ts, d.online, 'position', now).state === 'stale', ...identity?.(d) }] : [];
  });
}

/** Shortest longitude arc keeps families either side of the date line in one useful viewport. */
export function everyoneFrame(points: MapPoint[]): MapFrame | null {
  if (!points.length) return null;
  if (points.length === 1 || points.every(p => p.coordinate[0] === points[0]!.coordinate[0] && p.coordinate[1] === points[0]!.coordinate[1])) return { center: points[0]!.coordinate, zoom: 15 };
  const longitudes = points.map(p => (p.coordinate[0] + 360) % 360).sort((a, b) => a - b);
  let gap = -1;
  let start = 0;
  for (let i = 0; i < longitudes.length; i++) {
    const next = longitudes[(i + 1) % longitudes.length]! + (i === longitudes.length - 1 ? 360 : 0);
    if (next - longitudes[i]! > gap) { gap = next - longitudes[i]!; start = (i + 1) % longitudes.length; }
  }
  let west = longitudes[start]!;
  if (west > 180) west -= 360;
  const east = west + 360 - gap;
  const latitudes = points.map(p => p.coordinate[1]);
  const south = Math.min(...latitudes);
  const north = Math.max(...latitudes);
  // Co-located or nearby wearers (within ~200 m): center at street zoom instead of microscopic bounds that hit max zoom.
  if (east - west < 0.002 && north - south < 0.002) {
    const centerLon = ((((west + east) / 2) + 540) % 360) - 180;
    return { center: [centerLon, (south + north) / 2], zoom: 16 };
  }
  return { bounds: [west, south, east, north] };
}

/** Exact co-location has a named list alternative even after the source stops clustering. */
export function coLocatedIds(points: MapPoint[], coordinate: [number, number]): string[] {
  return points.filter(p => Math.abs(p.coordinate[0] - coordinate[0]) < 0.000001 && Math.abs(p.coordinate[1] - coordinate[1]) < 0.000001).map(p => p.id);
}

export function locationLayout(width: number, height: number, fontScale: number, summaryHeight: number, detent: LocationDetent, paneHidden: boolean, metrics: { header: number; peek: number; toolbar: number; notice: number; /** Room under the measured summary for the grab handle and padding; the resting sheet clipped its action captions without enough. */ slack?: number } = { header: 64, peek: 110, toolbar: 64, notice: 0 }) {
  const paneWidth = Math.min(380, Math.max(340, 340 * Math.min(fontScale, 1.12)));
  const wide = width >= paneWidth + 400 && height >= 360;
  // Leave room for a complete marker and legal controls below the toolbar/notices.
  const maximum = Math.max(112, height - metrics.toolbar - metrics.notice - 176);
  const sheetHeight = detent === 'peek' ? Math.min(maximum, metrics.header + metrics.peek + (metrics.slack ?? 24)) : detent === 'expanded' ? maximum : Math.min(maximum, Math.max(260, summaryHeight + metrics.header + 24));
  return { wide, paneWidth, sheetHeight, padding: {
    top: 80, right: 28,
    bottom: wide ? 32 : Math.min(sheetHeight + 28, Math.max(32, height - 120)),
    left: wide && !paneHidden ? paneWidth + 32 : 28,
  } satisfies MapPadding };
}
