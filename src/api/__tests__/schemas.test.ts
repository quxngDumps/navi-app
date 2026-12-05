import {
  alarmsSchema,
  commandResultSchema,
  deviceDetailSchema,
  devicesSchema,
  healthListSchema,
  num,
  positionsSchema,
  stateSchema,
  zoneEventsSchema,
} from '../schemas';

describe('num (lenient numbers)', () => {
  it.each([
    [81, 81],
    ['81', 81],
    ['21.0427', 21.0427],
    ['16.0', 16],
    [' 5 ', 5],
    ['', null],
    [null, null],
    [undefined, null],
    ['abc', null],
    [Number.NaN, null],
  ])('%p → %p', (input, out) => {
    expect(num.parse(input)).toBe(out);
  });
});

// Shapes as the PHP/SQLite server sends them: numbers as strings, nulls, real booleans only where PHP computes them.
const device = {
  id: '1000000001', name: null, first_seen: '2026-09-01T00:00:00Z', last_seen: '2026-10-19T04:51:48Z',
  battery: '81', steps: '0', imei: '860000000000001', iccid: '8984000000000000001', imsi: '452000000000001',
  model: 'g601x', firmware: 'FAKE',
  position: { ts: '2026-10-19T04:50:00Z', source: 'lbs', provider: 'here', lat: '21.0427', lon: '105.8145', accuracy: '16.0' },
  online: true,
};

describe('devices', () => {
  it('parses string numbers and nulls', () => {
    const [d] = devicesSchema.parse([device]);
    expect(d).toMatchObject({ id: '1000000001', name: null, battery: 81, steps: 0, online: true });
    expect(d!.position).toMatchObject({ lat: 21.0427, lon: 105.8145, accuracy: 16, source: 'lbs' });
  });

  it('accepts numeric IDs and real numbers too', () => {
    const [d] = devicesSchema.parse([{ ...device, id: 1000000001, battery: 50, online: 1 }]);
    expect(d).toMatchObject({ id: '1000000001', battery: 50, online: true });
  });

  it('treats a missing or coordinate-less position as no position', () => {
    const [a, b] = devicesSchema.parse([
      { ...device, position: null },
      { ...device, id: '2', position: { ...device.position, lat: null } },
    ]);
    expect(a!.position).toBeNull();
    expect(b!.position).toBeNull();
  });

  it('drops a malformed row instead of failing the list', () => {
    const rows = devicesSchema.parse([device, { name: 'no id' }, 'garbage', { ...device, id: '2' }]);
    expect(rows.map(r => r.id)).toEqual(['1000000001', '2']);
  });

  it('keeps an unknown position source and the S3 address when present', () => {
    const [d] = devicesSchema.parse([{ ...device, position: { ...device.position, source: 'wifi', address: 'Phố X' } }]);
    expect(d!.position).toMatchObject({ source: 'wifi', address: 'Phố X' });
  });
});

describe('device detail', () => {
  it('survives odd config/features/last_report', () => {
    const d = deviceDetailSchema.parse({ ...device, config: { TY: 'g601x', UL: '600' }, features: 'nope', last_report: 5 });
    expect(d.features).toBeNull();
    expect(d.last_report).toBeNull();
    expect(d.config).toEqual({ TY: 'g601x', UL: '600' });
  });
});

describe('positions', () => {
  it('drops points without coordinates', () => {
    const rows = positionsSchema.parse([
      { ts: 'a', source: 'gps', provider: null, lat: '1', lon: '2', accuracy: null },
      { ts: 'b', source: 'lbs', provider: 'here', lat: null, lon: '2', accuracy: '30' },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ lat: 1, lon: 2, accuracy: null });
  });
});

describe('alarms', () => {
  it('stringifies IDs and keeps combined kinds', () => {
    const [a] = alarmsSchema.parse([{ id: 41, device: '1', ts: '2026-10-19T00:00:00Z', kind: 'SOS,LOW_BATTERY', lat: null, lon: null, status: '1' }]);
    expect(a).toMatchObject({ id: '41', kind: 'SOS,LOW_BATTERY', lat: null });
  });
});

describe('health', () => {
  it('parses readings', () => {
    const [h] = healthListSchema.parse([{ id: '7', device: '1', ts: 'x', kind: 'bphrt', v1: '128', v2: '82', v3: '74' }]);
    expect(h).toMatchObject({ v1: 128, v2: 82, v3: 74 });
  });
});

describe('state', () => {
  it('upper-cases keys, stringifies args and skips broken entries', () => {
    const s = stateSchema.parse({
      latest: {
        profile: { args: [4], ts: 'x', source: 'dashboard' },
        FALLDOWN: { args: ['0', '1'], ts: 'y', source: 'vendor app' },
        BROKEN: 'nope',
      },
      phonebook: [{ slot: '1', name: 'ff', number: '53', ts: 'z' }],
    });
    expect(Object.keys(s.latest).sort()).toEqual(['FALLDOWN', 'PROFILE']);
    expect(s.latest.PROFILE!.args).toEqual(['4']);
    expect(s.phonebook[0]).toMatchObject({ slot: 1, name: 'ff', number: '53' });
  });

  it('handles an empty or missing state', () => {
    expect(stateSchema.parse({})).toEqual({ latest: {}, phonebook: [] });
    expect(stateSchema.parse({ latest: [], phonebook: null })).toEqual({ latest: {}, phonebook: [] });
  });
});

describe('zone events', () => {
  it('parses enter/exit', () => {
    const [e] = zoneEventsSchema.parse([{ id: '3', zone_id: '1', zone_name: 'Nhà', device: '1', ts: 't', kind: 'enter', lat: null, lon: null, accuracy: null }]);
    expect(e).toMatchObject({ id: '3', kind: 'enter', zone_name: 'Nhà' });
  });
});

describe('command result', () => {
  it('parses sent and offline answers', () => {
    expect(commandResultSchema.parse({ sent: true, content: 'profile,4', collector: 'sent', after_event: 1234 })).toMatchObject({
      sent: true,
      after_event: 1234,
    });
    expect(
      commandResultSchema.parse({ sent: false, content: 'FIND', collector: 'device 1 not connected', after_event: null }),
    ).toMatchObject({ sent: false, after_event: null });
  });
});
