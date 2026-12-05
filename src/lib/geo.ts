// Small geometry helpers for the map: accuracy circles and zones as polygons (MapLibre circle layers are sized in
// pixels, not metres), and bounds for fitting a track.

const EARTH_R = 6_371_008.8;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** A circle of `radius` metres around [lon, lat] as a closed GeoJSON polygon. */
export function circlePolygon(lon: number, lat: number, radius: number, steps = 64): GeoJSON.Polygon {
  const ring: [number, number][] = [];
  const d = radius / EARTH_R;
  const φ1 = rad(lat);
  const λ1 = rad(lon);
  for (let i = 0; i <= steps; i++) {
    const θ = (2 * Math.PI * (i % steps)) / steps;
    const φ2 = Math.asin(Math.sin(φ1) * Math.cos(d) + Math.cos(φ1) * Math.sin(d) * Math.cos(θ));
    const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(d) * Math.cos(φ1), Math.cos(d) - Math.sin(φ1) * Math.sin(φ2));
    ring.push([deg(λ2), deg(φ2)]);
  }
  return { type: 'Polygon', coordinates: [ring] };
}

/** Great-circle distance in metres. */
export function distance(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const dφ = rad(b.lat - a.lat);
  const dλ = rad(b.lon - a.lon);
  const h = Math.sin(dφ / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dλ / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** [west, south, east, north] of the points, or null for none. */
export function boundsOf(points: { lat: number; lon: number }[]): [number, number, number, number] | null {
  if (!points.length) return null;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const p of points) {
    w = Math.min(w, p.lon);
    e = Math.max(e, p.lon);
    s = Math.min(s, p.lat);
    n = Math.max(n, p.lat);
  }
  return [w, s, e, n];
}

/** Zoom that roughly fits a radius (metres) on a phone screen. */
export function zoomForRadius(radius: number): number {
  const z = 16 - Math.log2(Math.max(radius, 50) / 75);
  return Math.max(3, Math.min(18, z));
}
