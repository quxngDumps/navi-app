import type { Device, Zone } from '@/api/schemas';

import { hasOldPosition, hasRoughPosition, isSite, placeWorkers, siteOf } from '../safetySites';

const NOW = Date.parse('2026-11-16T12:00:00Z');
const zone = (o: Partial<Zone> & { id: string }): Zone => ({ name: 'Z' + o.id, lat: 21.0, lon: 105.8, radius: 200, device: '', active: true, ...o } as Zone);
const worker = (id: string, lat: number | null, lon: number | null, minAgo = 5): Device => ({
  id, position: lat === null ? null : { ts: new Date(NOW - minAgo * 60_000).toISOString(), lat, lon, source: 'gps', provider: null, accuracy: 20 },
} as unknown as Device);

// About 111 m per 0.001 degree of latitude.
describe('safety sites', () => {
  it('treats only zones for every worker as sites', () => {
    expect(isSite(zone({ id: '1' }))).toBe(true);
    expect(isSite(zone({ id: '2', device: 'd1' }))).toBe(false);
    expect(isSite(zone({ id: '3', active: false }))).toBe(false);
    expect(isSite(zone({ id: '4', radius: null }))).toBe(false);
  });

  it('puts a worker inside the site that holds the last position', () => {
    expect(siteOf(worker('a', 21.001, 105.8), [zone({ id: '1' })], NOW)?.id).toBe('1'); // about 111 m from the centre
    expect(siteOf(worker('a', 21.003, 105.8), [zone({ id: '1' })], NOW)).toBeUndefined(); // about 333 m
  });

  it('prefers the most specific site when circles overlap', () => {
    const big = zone({ id: 'big', radius: 1000 });
    const small = zone({ id: 'small', radius: 150 });
    expect(siteOf(worker('a', 21.0005, 105.8), [big, small], NOW)?.id).toBe('small');
  });

  it('never says inside from an old position', () => {
    expect(siteOf(worker('a', 21.0, 105.8, 61), [zone({ id: '1' })], NOW)).toBeUndefined();
  });

  it("ignores a zone set for one worker when placing everyone", () => {
    expect(siteOf(worker('a', 21.0, 105.8), [zone({ id: '1', device: 'a' })], NOW)).toBeUndefined();
  });

  it('keeps outdated positions separate from workers reported outside a site', () => {
    const p = placeWorkers(
      [worker('in', 21.0, 105.8), worker('out', 22.0, 105.8), worker('old', 21.0, 105.8, 120), worker('none', null, null)],
      [zone({ id: '1' }), zone({ id: '2', lat: 10, lon: 10 })],
      NOW,
    );
    expect(p.sites.map(s => [s.zone.id, s.people.map(d => d.id)])).toEqual([['1', ['in']], ['2', []]]);
    expect(p.roaming.map(d => d.id)).toEqual(['out']);
    expect(p.outdated.map(d => d.id)).toEqual(['old']);
    expect(p.unknown.map(d => d.id)).toEqual(['none']);
  });

  it('does not classify an invalid timestamp as a recent outside position', () => {
    const invalid = worker('invalid', 22, 105.8);
    invalid.position!.ts = 'invalid';
    const p = placeWorkers([invalid], [zone({ id: '1' })], NOW);
    expect(p.roaming).toEqual([]);
    expect(p.unknown.map(d => d.id)).toEqual(['invalid']);
  });

  it('knows an old position from a recent one, and a rough position from a normal one', () => {
    expect(hasOldPosition(worker('a', 21, 105.8, 59), NOW)).toBe(false);
    expect(hasOldPosition(worker('a', 21, 105.8, 61), NOW)).toBe(true);
    expect(hasOldPosition(worker('a', null, null), NOW)).toBe(false);
    const rough = worker('a', 21, 105.8);
    (rough.position as { accuracy: number | null }).accuracy = 250;
    expect(hasRoughPosition([worker('b', 21, 105.8), rough])).toBe(true);
    expect(hasRoughPosition([worker('b', 21, 105.8)])).toBe(false);
  });
});

it('treats a position whose timestamp cannot be read as old, not fresh', () => {
  const d = { id: 'x', position: { ts: 'garbage', lat: 1, lon: 1, source: 'gps', provider: null, accuracy: 5 } } as unknown as Device;
  expect(hasOldPosition(d, NOW)).toBe(true);
});
