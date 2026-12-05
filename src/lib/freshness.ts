export const POSITION_FRESH_MS = 60 * 60_000;
export type Freshness = { state: 'live' | 'stale'; ageMs: number | null };

/** Device values only depend on contact; positions also have a one-hour age limit. */
export function freshness(ts: string | null | undefined, online: boolean, kind: 'position' | 'device' = 'position', now = Date.now()): Freshness {
  const time = ts ? Date.parse(ts) : NaN;
  const ageMs = Number.isFinite(time) ? Math.max(0, now - time) : null;
  return { state: !online || kind === 'position' && (ageMs === null || ageMs > POSITION_FRESH_MS) ? 'stale' : 'live', ageMs };
}
