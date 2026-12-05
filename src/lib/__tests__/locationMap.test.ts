import { deviceSchema } from '@/api/schemas';

import { coLocatedIds, everyoneFrame, locationLayout, locationPoints, positionCoordinate, swipeCaptures, swipeTarget, type MapPoint } from '../locationMap';

const point = (id: string, longitude: number, latitude = 21): MapPoint => ({ id, name: id, coordinate: [longitude, latitude], stale: false });

it('keeps missing and invalid locations off the map without inventing a pin at zero', () => {
  const devices = [
    deviceSchema.parse({ id: 'none' }),
    deviceSchema.parse({ id: 'invalid', position: { ts: 'bad', lon: 200, lat: 21 } }),
    deviceSchema.parse({ id: 'zero', online: true, position: { ts: '2026-10-21T00:00:00Z', lon: 0, lat: 0 } }),
    deviceSchema.parse({ id: 'old', position: { ts: '2026-10-19T00:00:00Z', lon: 105, lat: 21 } }),
  ];
  const points = locationPoints(devices, d => d.id, Date.parse('2026-10-21T00:01:00Z'));
  expect(points.map(p => [p.id, p.stale])).toEqual([['zero', false], ['old', true]]);
  expect(positionCoordinate(null)).toBeNull();
  expect(devices).toHaveLength(4); // The People list retains devices without pins.
});

it('fits everyone once with sensible framing for empty, identical and date-line positions', () => {
  expect(everyoneFrame([])).toBeNull();
  expect(everyoneFrame([point('a', 105), point('b', 105)])).toEqual({ center: [105, 21], zoom: 15 });
  expect(everyoneFrame([point('a', 179, 20), point('b', -179, 22)])).toEqual({ bounds: [179, 20, 181, 22] });
  expect(everyoneFrame([point('a', 105, 20), point('b', 106, 22)])).toEqual({ bounds: [105, 20, 106, 22] });
});

it('marks an offline watch stale even with a recent position, retaining independent identity and ring roles', () => {
  const device = deviceSchema.parse({ id: 'offline', online: false, position: { ts: '2026-10-24T10:00:00Z', lat: 21, lon: 105 } });
  expect(locationPoints([device], () => 'Mum', Date.parse('2026-10-24T10:01:00Z'), () => ({ color: 'link', detail: 'Lan Nguyen', ring: 'sos' }))[0]).toMatchObject({ stale: true, name: 'Mum', detail: 'Lan Nguyen', color: 'link', ring: 'sos' });
});

it('offers all names at an identical location, without choosing a wearer', () => {
  const points = [point('a', 105), point('b', 105), point('c', 106)];
  expect(coLocatedIds(points, [105, 21])).toEqual(['a', 'b']);
  expect(points[0]!.id).toBe('a');
});

it('uses usable scene width and text size, caps the sheet and reserves the exposed map', () => {
  expect(locationLayout(380, 740, 1, 260, 'compact', false).wide).toBe(false);
  const wide = locationLayout(900, 650, 1, 260, 'compact', false);
  expect(wide.wide).toBe(true);
  expect(wide.padding.left).toBeGreaterThan(wide.paneWidth);
  expect(locationLayout(750, 650, 1.5, 480, 'compact', false).wide).toBe(false);
  expect(locationLayout(380, 650, 2, 800, 'compact', false).sheetHeight).toBeLessThan(650);
  expect(locationLayout(900, 650, 1, 260, 'compact', true).padding.left).toBe(28);
});


it('budgets measured peek freshness and leaves exposed map below an urgent notice', () => {
  const metrics = { header: 62, peek: 102, toolbar: 48, notice: 72 };
  const peek = locationLayout(437, 637, 1, 240, 'peek', false, metrics);
  expect(peek.sheetHeight).toBe(188);
  const expanded = locationLayout(437, 637, 1, 240, 'expanded', false, metrics);
  expect(637 - metrics.toolbar - metrics.notice - expanded.sheetHeight).toBeGreaterThanOrEqual(176);
  expect(expanded.padding.bottom).toBe(expanded.sheetHeight + 28);
});

describe('swiping the worker card', () => {
  it('moves the sheet for a mostly vertical drag while only the summary shows, and ignores sideways or tiny drags', () => {
    expect(swipeCaptures('peek', { dx: 5, dy: -40 }, true)).toBe(true);
    expect(swipeCaptures('peek', { dx: 5, dy: 40 }, false)).toBe(true);
    expect(swipeCaptures('peek', { dx: 60, dy: -40 }, true)).toBe(false);
    expect(swipeCaptures('peek', { dx: 0, dy: -8 }, true)).toBe(false);
  });

  it('once the details are open only a downward pull from the very top closes them; everything else scrolls', () => {
    expect(swipeCaptures('expanded', { dx: 0, dy: 40 }, true)).toBe(true);
    expect(swipeCaptures('expanded', { dx: 0, dy: 40 }, false)).toBe(false);
    expect(swipeCaptures('expanded', { dx: 0, dy: -40 }, true)).toBe(false);
  });

  it('a short, slow drag leaves the sheet where it is', () => {
    expect(swipeTarget('peek', { dy: -10, vy: -0.1 })).toBeNull();
    expect(swipeTarget('expanded', { dy: 12, vy: 0.1 })).toBeNull();
  });

  it('goes straight between the summary and the open details when the card skips the middle stop', () => {
    expect(swipeTarget('peek', { dy: -60, vy: -0.2 }, true)).toBe('expanded');
    expect(swipeTarget('expanded', { dy: 60, vy: 0.2 }, true)).toBe('peek');
    // a quick flick counts even over a short distance
    expect(swipeTarget('peek', { dy: -12, vy: -0.9 }, true)).toBe('expanded');
  });

  it('keeps the middle stop for the other sheets', () => {
    expect(swipeTarget('peek', { dy: -60, vy: -0.2 })).toBe('compact');
    expect(swipeTarget('compact', { dy: -60, vy: -0.2 })).toBe('expanded');
    expect(swipeTarget('expanded', { dy: 60, vy: 0.2 })).toBe('compact');
    expect(swipeTarget('compact', { dy: 60, vy: 0.2 })).toBe('peek');
  });

  it('can leave extra room under the resting summary so action captions are not clipped', () => {
    const base = { header: 0, peek: 400, toolbar: 0, notice: 0 };
    expect(locationLayout(392, 800, 1, 400, 'peek', false, base).sheetHeight).toBe(424);
    expect(locationLayout(392, 800, 1, 400, 'peek', false, { ...base, slack: 52 }).sheetHeight).toBe(452);
  });
});
