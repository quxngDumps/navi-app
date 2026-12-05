import { alarmsSchema, devicesSchema, zoneEventsSchema, zonesSchema } from '@/api/schemas';

import { alertItems, filterAlerts } from '../alertList';
import { stops, trailLine, type Pt } from '../days';
import { ageFrom, ringColor, signalOf, watchStatus, zoneState } from '../status';
import { incidents } from '../incidents';

const NOW = Date.parse('2026-10-19T10:00:00Z');
const min = (m: number) => new Date(NOW - m * 60_000).toISOString();

const device = (over: Record<string, unknown> = {}) =>
  devicesSchema.parse([
    {
      id: 'A', name: null, last_seen: min(1), battery: '80', steps: '0', online: true,
      position: { ts: min(2), source: 'gps', lat: '21.0289', lon: '105.8540', accuracy: null },
      ...over,
    },
  ])[0]!;

const zones = zonesSchema.parse([{ id: '1', name: 'Nhà', lat: '21.0289', lon: '105.8540', radius: '150', device: '', active: '1' }]);
const alarm = (id: string, kind: string, ago: number) => alarmsSchema.parse([{ id, device: 'A', ts: min(ago), kind }])[0]!;

describe('zoneState', () => {
  it('inside, outside, near the edge, no zones', () => {
    expect(zoneState(device(), zones)).toMatchObject({ state: 'inside', zone: { name: 'Nhà' } });
    expect(zoneState(device({ position: { ts: min(2), source: 'gps', lat: '21.0400', lon: '105.8540' } }), zones).state).toBe('outside');
    // ~140 m away with a 50 m accuracy circle crosses the 150 m edge.
    expect(zoneState(device({ position: { ts: min(2), source: 'lbs', lat: '21.03016', lon: '105.8540', accuracy: '50' } }), zones).state).toBe('uncertain');
    expect(zoneState(device(), []).state).toBe('none');
    // A zone for another watch does not apply.
    expect(zoneState(device(), zonesSchema.parse([{ ...zones[0], device: 'B' }])).state).toBe('none');
  });
});

describe('watchStatus', () => {
  it('a recent SOS wins over everything, until marked as handled', () => {
    const a = alarm('9', 'SOS', 5);
    expect(watchStatus(device({ online: false }), [a], zones, new Map(), NOW)).toMatchObject({ key: 'alert', tone: 'danger' });
    expect(watchStatus(device(), [a], zones, new Map([['9', 'handling']]), NOW).key).toBe('acknowledged');
  });

  it('unhandled serious reports remain visible after an hour, with their original timestamp', () => {
    const old = alarm('9', 'FALL_or_bit21', 61);
    expect(watchStatus(device(), [old], zones, new Map(), NOW)).toMatchObject({ key: 'alert', alarm: { ts: old.ts } });
    expect(watchStatus(device(), [old], zones, new Map([['9', 'handling']]), NOW).key).toBe('acknowledged');
    expect(watchStatus(device(), [alarm('8', 'REMOVED', 61)], zones, new Map(), NOW).key).toBe('safe');
  });

  it('does not apply another wearer’s report and selects the newest serious report', () => {
    const another = { ...alarm('other', 'SOS', 1), device: 'B' };
    expect(watchStatus(device(), [another], zones, new Map(), NOW).key).toBe('safe');
    expect(watchStatus(device(), [alarm('older', 'SOS', 80), alarm('newer', 'SOS', 10)], zones, new Map(), NOW).alarm?.id).toBe('newer');
  });

  it('offline, removed, low battery, outside, safe — in that order', () => {
    expect(watchStatus(device({ online: false }), [], zones, new Map(), NOW).key).toBe('offline');
    expect(watchStatus(device(), [alarm('5', 'REMOVED', 10)], zones, new Map(), NOW).key).toBe('removed');
    expect(watchStatus(device({ battery: '12' }), [], zones, new Map(), NOW).key).toBe('lowbat');
    expect(watchStatus(device({ position: { ts: min(2), source: 'gps', lat: '21.05', lon: '105.85' } }), [], zones, new Map(), NOW).key).toBe('outside');
    expect(watchStatus(device(), [], zones, new Map(), NOW)).toEqual({ key: 'safe', tone: 'safe' });
  });
});

describe('small helpers', () => {
  it('uses one ring meaning: connected, offline, or open incident, independent of warnings/handling', () => {
    expect(ringColor(device({ battery: 10 }))).toBe('safe');
    expect(ringColor(device({ online: false }))).toBe('text2');
    const sos = alarm('ring', 'SOS', 1);
    expect(ringColor(device({ online: false }), incidents([sos], new Map(), NOW))).toBe('sos');
    expect(ringColor(device(), incidents([sos], new Map([['ring', 'handling']]), NOW))).toBe('safe');
    expect(ringColor(device(), incidents([sos], new Map([['ring', 'false_alarm']]), NOW))).toBe('safe');
    expect(ringColor(device(), incidents([alarm('old', 'SOS', 121)], new Map(), NOW))).toBe('safe');
  });
  it('signal strength from the last report', () => {
    expect(signalOf({ last_report: { gsm: 80 } as never })).toBe('strong');
    expect(signalOf({ last_report: { gsm: 40 } as never })).toBe('medium');
    expect(signalOf({ last_report: { gsm: 10 } as never })).toBe('weak');
    expect(signalOf({ last_report: null })).toBe('unknown');
  });

  it('age from birth year', () => {
    expect(ageFrom(1954, new Date('2026-10-19'))).toBe(72);
    expect(ageFrom(undefined)).toBeNull();
    expect(ageFrom(3000)).toBeNull();
  });
});

describe('alert list', () => {
  const items = alertItems(
    [alarm('1', 'LOW_BATTERY', 30), alarm('2', 'LOW_BATTERY,SOS', 10)],
    zoneEventsSchema.parse([
      { id: '7', zone_id: '1', zone_name: 'Nhà', device: 'A', ts: min(20), kind: 'exit' },
      { id: '8', zone_id: '1', zone_name: 'Nhà', device: 'B', ts: min(5), kind: 'exit' },
    ]),
    'A',
  );

  it('one item per row, newest first, most severe kind first, other watches excluded', () => {
    expect(items.map(i => i.key)).toEqual(['a2', 'z7', 'a1']);
    expect(items[0]).toMatchObject({ category: 'sos', severity: 'critical', kinds: ['SOS', 'LOW_BATTERY'] });
  });

  it('filters by category', () => {
    expect(filterAlerts(items, 'battery').map(i => i.key)).toEqual(['a1']);
    expect(filterAlerts(items, 'zone').map(i => i.key)).toEqual(['z7']);
    expect(filterAlerts(items, 'all')).toHaveLength(3);
  });
});

describe('stops ("Hôm nay đã đi qua")', () => {
  const at = (m: number, lat: number, lon: number): Pt => ({ ts: min(m), source: 'gps', provider: null, lat, lon, accuracy: null, address: null });

  it('keeps places where the watch stayed, drops passing through, keeps the current place', () => {
    const r = stops([
      at(300, 21.0289, 105.854), at(280, 21.02892, 105.85402), at(240, 21.0289, 105.8541), // home, 60 min
      at(230, 21.035, 105.86), // passing through
      at(200, 21.04, 105.87), at(150, 21.04001, 105.87002), // temple, 50 min
      at(5, 21.0289, 105.854), // back home now
    ]);
    expect(r.map(s => s.ts)).toEqual([min(300), min(200), min(5)]);
    expect(r[0]!.points).toBe(3);
  });
});

describe('trailLine', () => {
  const at = (m: number, lat: number, lon: number, accuracy: number | null = null): Pt => ({ ts: min(m), source: 'gps', provider: null, lat, lon, accuracy, address: null });

  it('a watch sitting still draws one point, not a scribble; real moves are kept in time order', () => {
    expect(trailLine([at(30, 21.0289, 105.854), at(20, 21.02905, 105.8542, 50), at(10, 21.02875, 105.85385, 50)])).toHaveLength(1);
    expect(trailLine([at(5, 21.04, 105.87), at(60, 21.0289, 105.854), at(1, 21.04, 105.87, 5000)])).toEqual([
      [105.854, 21.0289],
      [105.87, 21.04],
    ]);
  });
});

describe('zoneState ignores zones that do not apply', () => {
  it('a switched-off or zero-radius zone neither contains nor "nearly contains" a position', () => {
    const off = zonesSchema.parse([{ id: '1', name: 'Off', lat: '21.0289', lon: '105.8540', radius: '150', device: '', active: '0' }]);
    const empty = zonesSchema.parse([{ id: '2', name: 'Empty', lat: '21.0289', lon: '105.8540', radius: '0', device: '', active: '1' }]);
    expect(zoneState(device(), off)).toEqual({ state: 'none' });
    expect(zoneState(device(), empty)).toEqual({ state: 'none' });
  });
});
