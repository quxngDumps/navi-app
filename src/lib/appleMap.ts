import type { MapFrame, MapPadding, MapPoint } from './locationMap';

export type AppleCoordinate = { latitude: number; longitude: number };
export type AppleRegion = AppleCoordinate & { latitudeDelta: number; longitudeDelta: number };
export const toAppleCoordinate = ([longitude, latitude]: [number, number]): AppleCoordinate => ({ latitude, longitude });
export const fromAppleCoordinate = ({ latitude, longitude }: AppleCoordinate): [number, number] => [longitude, latitude];
export const wrapLongitude = (lon: number) => ((lon + 180) % 360 + 360) % 360 - 180;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const mercatorY = (latitude: number) => {
  const sin = Math.sin(clamp(latitude, -85, 85) * Math.PI / 180);
  return 180 - 180 / Math.PI * Math.log((1 + sin) / (1 - sin)) / 2;
};
const mercatorLatitude = (y: number) => Math.atan(Math.sinh((180 - y) * Math.PI / 180)) * 180 / Math.PI;
export const DEFAULT_MAP_PADDING: MapPadding = { top: 48, right: 48, bottom: 48, left: 48 };

/** Convert explicit framing to a MapKit span, including the exposed viewport and shortest date-line arc.
 * Zoom is translated through world-pixel resolution, not passed to MapKit as an equivalent camera zoom. */
export function appleRegion(frame: MapFrame, size: { width: number; height: number }, padding: MapPadding = DEFAULT_MAP_PADDING): AppleRegion {
  const width = Math.max(1, size.width), height = Math.max(1, size.height);
  const visibleWidth = Math.max(48, width - padding.left - padding.right);
  const visibleHeight = Math.max(48, height - padding.top - padding.bottom);
  let x: number, y: number, units: number;
  if ('center' in frame) {
    x = frame.center[0]; y = mercatorY(frame.center[1]);
    units = 360 / (256 * 2 ** clamp(frame.zoom, 0, 22));
  } else {
    const [west, south, east, north] = frame.bounds;
    const arc = east >= west ? east - west : east + 360 - west;
    x = west + arc / 2;
    const top = mercatorY(north), bottom = mercatorY(south);
    y = (top + bottom) / 2;
    units = Math.max(Math.max(0.000005, arc) / visibleWidth, Math.max(0.000005, bottom - top) / visibleHeight) * 1.12;
  }
  // Put the requested focal point at the center of the exposed rectangle, not beneath its overlay.
  x -= (padding.left - padding.right) / 2 * units;
  y -= (padding.top - padding.bottom) / 2 * units;
  const north = mercatorLatitude(y - height * units / 2), south = mercatorLatitude(y + height * units / 2);
  return { longitude: wrapLongitude(x), latitude: clamp((north + south) / 2, -85, 85), longitudeDelta: clamp(width * units, 0.00001, 359.9), latitudeDelta: clamp(north - south, 0.00001, 170) };
}

export type WearerCluster = { key: string; coordinate: [number, number]; points: MapPoint[] };
/** A bounded grid pass, independent of MapLibre, using world pixels at the current native span.
 * Unwrap around the current viewport so nearby points across the date line remain neighbors. */
export function clusterWearers(points: MapPoint[], region: AppleRegion, width: number, radius = 48): WearerCluster[] {
  const scale = Math.max(1, width) / Math.max(0.00001, region.longitudeDelta);
  const cells = new Map<string, WearerCluster[]>();
  const result: WearerCluster[] = [];
  for (const point of [...points].sort((a, b) => a.id.localeCompare(b.id))) {
    const x = wrapLongitude(point.coordinate[0] - region.longitude) * scale;
    const y = mercatorY(point.coordinate[1]) * scale;
    const col = Math.floor(x / radius), row = Math.floor(y / radius);
    let match: WearerCluster | undefined;
    for (let dx = -1; dx <= 1 && !match; dx++) for (let dy = -1; dy <= 1 && !match; dy++) {
      match = cells.get(`${col + dx}:${row + dy}`)?.find(group => {
        const gx = wrapLongitude(group.coordinate[0] - region.longitude) * scale;
        return Math.hypot(x - gx, y - mercatorY(group.coordinate[1]) * scale) <= radius;
      });
    }
    if (match) { match.points.push(point); match.key += `:${point.id}`; }
    else {
      const group = { key: point.id, coordinate: point.coordinate, points: [point] };
      result.push(group);
      const key = `${col}:${row}`;
      const bucket = cells.get(key) ?? []; bucket.push(group); cells.set(key, bucket);
    }
  }
  return result;
}
