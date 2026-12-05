import { alarmsSchema, stateSchema, zoneEventsSchema } from '@/api/schemas';
import { tFor } from '@/test/t';

import { kindText, kindType, rowSeverity, splitKinds } from '../alarms';
import { boundsOf, circlePolygon, distance } from '../geo';
import { buildTimeline } from '../timeline';
import { alarmsToArgs, cleanPhone, freeSlot, isPhone, normTime, parseAlarms, settingsFromState } from '../watchSettings';

const vi = tFor('vi');
const en = tFor('en');

describe('alarm kinds', () => {
  it('splits combined kinds and falls back to UNKNOWN', () => {
    expect(splitKinds('SOS,LOW_BATTERY')).toEqual(['SOS', 'LOW_BATTERY']);
    expect(splitKinds(' SOS , SOS ')).toEqual(['SOS']);
    expect(splitKinds('')).toEqual(['UNKNOWN']);
    expect(splitKinds(null)).toEqual(['UNKNOWN']);
  });

  it('uses neutral wording for the ambiguous fall/heart-rate bit', () => {
    expect(kindText(vi, 'FALL_or_HR_bit22')).toBe('Có thể té ngã hoặc nhịp tim bất thường');
    expect(kindText(en, 'FALL_or_HR_bit22')).toBe('Possible fall or unusual heart rate');
    expect(kindText(vi, 'FALL_or_HR_bit22')).not.toMatch(/Đã bị ngã/);
  });

  it('maps kinds to types and severities', () => {
    expect(kindType('SOS')).toBe('sos');
    expect(kindType('FALL_or_bit21')).toBe('fall');
    expect(kindType('LOW_BATTERY')).toBe('lowbat');
    expect(kindType('NEW_THING')).toBe('other');
    expect(kindText(en, 'NEW_THING')).toBe('Alarm: NEW_THING');
    expect(rowSeverity(['LOW_BATTERY', 'SOS'])).toBe('critical');
    expect(rowSeverity(['ENTER_FENCE'])).toBe('info');
  });
});

describe('timeline', () => {
  const alarms = alarmsSchema.parse([
    { id: '2', device: 'A', ts: '2026-10-19T10:00:00Z', kind: 'SOS,LOW_BATTERY' },
    { id: '1', device: 'A', ts: '2026-10-19T08:00:00Z', kind: 'REMOVED' },
  ]);
  const zones = zoneEventsSchema.parse([
    { id: '5', zone_id: '1', zone_name: 'Nhà', device: 'A', ts: '2026-10-19T09:00:00Z', kind: 'enter' },
    { id: '4', zone_id: '1', zone_name: 'Nhà', device: 'B', ts: '2026-10-19T11:00:00Z', kind: 'exit' },
  ]);

  it('merges, filters zone events to the watch and sorts newest first', () => {
    const items = buildTimeline(vi, alarms, zones, 'A');
    expect(items.map(i => [i.text, i.tone])).toEqual([
      ['Đã bấm nút SOS', 'bad'],
      ['Pin yếu', 'warn'],
      ['Đã đến Nhà', 'ok'],
      ['Đồng hồ đã bị tháo', 'warn'],
    ]);
  });

  it('limits the list', () => {
    expect(buildTimeline(vi, alarms, zones, 'A', 2)).toHaveLength(2);
  });
});

describe('geo', () => {
  it('builds a closed circle whose points are at the radius', () => {
    const poly = circlePolygon(105.85, 21.03, 150, 32);
    const ring = poly.coordinates[0]!;
    expect(ring).toHaveLength(33);
    expect(ring[0]).toEqual(ring[32]);
    for (const [lon, lat] of ring) expect(distance({ lat: 21.03, lon: 105.85 }, { lat: lat!, lon: lon! })).toBeCloseTo(150, 0);
  });

  it('computes bounds', () => {
    expect(boundsOf([])).toBeNull();
    expect(boundsOf([{ lat: 1, lon: 2 }, { lat: -1, lon: 5 }])).toEqual([2, -1, 5, 1]);
  });
});

describe('watch settings from /api/state', () => {
  const ts = '2026-10-19T00:00:00Z';
  const state = stateSchema.parse({
    latest: {
      FALLDOWN: { args: ['0', '1'], ts, source: 'dashboard' },
      REMOVESMS: { args: ['1'], ts, source: 'vendor app' },
      PROFILE: { args: ['4'], ts, source: 'dashboard' },
      UPLOAD: { args: ['600'], ts, source: 'vendor app' },
      SOS: { args: ['131', '', '288'], ts, source: 'vendor app' },
      REMIND: { args: ['7:30-1-1', '12:00-0-2', '20:00-1-3-0111110'], ts, source: 'vendor app' },
      SEDENTARY: { args: ['1', '45'], ts, source: 'dashboard' },
    },
    phonebook: [
      { slot: 3, name: 'C', number: '3', ts },
      { slot: 1, name: 'A', number: '1', ts },
    ],
  });
  const s = settingsFromState(state);

  it('maps known values with their age', () => {
    expect(s.fall).toEqual({ value: { on: false, call: true }, ts, source: 'dashboard' });
    expect(s.removed?.value).toBe(true); // older key REMOVESMS
    expect(s.profile?.value).toBe(4);
    expect(s.upload?.value).toBe(600);
    expect(s.sos?.value).toEqual(['131', '', '288']);
    expect(s.sedentary?.value).toEqual({ on: true, minutes: 45 });
    expect(s.phonebook.map(p => p.slot)).toEqual([1, 3]);
  });

  it('reports unknown as null, never as off', () => {
    expect(s.safeMode).toBeNull();
    expect(s.pedo).toBeNull();
    expect(settingsFromState(undefined).fall).toBeNull();
    expect(settingsFromState(stateSchema.parse({ latest: { PROFILE: { args: ['9'] } } })).profile).toBeNull();
  });

  it('parses and rebuilds the three clock alarms in one command', () => {
    const a = s.alarms!.value;
    expect(a.slots).toEqual([
      { time: '07:30', on: true },
      { time: '12:00', on: false },
      { time: '20:00', on: true },
    ]);
    expect(a.mask).toBe('0111110');
    expect(alarmsToArgs(a)).toEqual({ t1: '07:30', on1: 1, t2: '12:00', on2: 0, t3: '20:00', on3: 1, mask: '0111110' });
    expect(parseAlarms(['garbage'])).toBeNull();
  });

  it('helps with phone numbers, slots and times', () => {
    expect(cleanPhone('0900 000-001')).toBe('0900000001');
    expect(isPhone('+84900000001')).toBe(true);
    expect(isPhone('09a')).toBe(false);
    expect(freeSlot([{ slot: 1 }, { slot: 2 }, { slot: 4 }])).toBe(3);
    expect(freeSlot(Array.from({ length: 10 }, (_, i) => ({ slot: i + 1 })))).toBeNull();
    expect(normTime('7:05')).toBe('07:05');
    expect(normTime('24:00')).toBeNull();
  });
});
