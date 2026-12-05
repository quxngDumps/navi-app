import { freshness, POSITION_FRESH_MS } from '../freshness';

const NOW = Date.parse('2026-10-24T10:00:00Z');
const at = (age: number) => new Date(NOW - age).toISOString();

it('keeps connected positions live through one hour, then qualifies them as stale', () => {
  expect(freshness(at(POSITION_FRESH_MS), true, 'position', NOW)).toEqual({ state: 'live', ageMs: POSITION_FRESH_MS });
  expect(freshness(at(POSITION_FRESH_MS + 1), true, 'position', NOW).state).toBe('stale');
});

it('qualifies even a recent position or device value when the watch is offline', () => {
  expect(freshness(at(60_000), false, 'position', NOW)).toEqual({ state: 'stale', ageMs: 60_000 });
  expect(freshness(at(60_000), false, 'device', NOW).state).toBe('stale');
  expect(freshness(at(2 * 86400_000), true, 'device', NOW).state).toBe('live');
});

it('never describes a missing/invalid position as live and clamps clock skew to zero age', () => {
  for (const ts of [undefined, null, '', 'invalid']) expect(freshness(ts, true, 'position', NOW)).toEqual({ state: 'stale', ageMs: null });
  expect(freshness(at(-60_000), true, 'position', NOW)).toEqual({ state: 'live', ageMs: 0 });
});
