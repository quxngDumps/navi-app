import { alarmsSchema, commandResultSchema, devicesSchema, settingsSchema } from '../schemas';

// Shapes from EVIEW.md §4–5 with invented values.
const settings = {
  protocol: 'eview',
  ts: '2026-10-20T02:49:24Z',
  online: true,
  settings: {
    fall: { on: 1, call: 1, sens: 5 },
    no_motion: { on: 0, call: 0, minutes: 5 },
    low_battery: { on: 1, level: 20 },
    report: { heartbeat_on: 1, heartbeat_s: 600, moving_s: 600, still_s: 3600, mode: 2 },
    volume: { ring: 100, speaker: 100 },
    dnd: { on: 0, start: '22:00', end: '6:00' },
    contacts: [
      { slot: 1, enabled: 1, sms: 1, call: 1, number: '0900000001' },
      { slot: 3, enabled: 0, sms: 0, call: 0, number: '' },
      { slot: 'x', enabled: 1 },
      'garbage',
    ],
  },
  queue: [{ key: 'set_volume', name: 'set_volume', args: { ring: 80, speaker: 100, mic: 15 }, at: '2026-10-20T02:42:04Z', expires: '2026-10-21T02:42:04Z' }],
  queue_done: [
    { key: 'set_volume', name: 'set_volume', args: {}, result: 0, at: 'a', done_at: 'b' },
    { key: 'set_fall', name: 'set_fall', args: {}, result: '22', at: 'a', done_at: 'b' },
    { key: 'set_dnd', name: 'set_dnd', args: [], result: 'timeout', at: 'a', done_at: 'b' },
    { key: 'contact:2', name: 'set_contact', result: 'cancelled', at: 'a', done_at: 'b' },
  ],
};

describe('EView API shapes', () => {
  it('protocol on devices, historical on alarms, queued on command results', () => {
    const [eview, reachfar] = devicesSchema.parse([
      { id: '860000000000001', protocol: 'eview', online: true, battery: '64' },
      { id: '1000000001', online: true },
    ]);
    expect(eview!.protocol).toBe('eview');
    expect(reachfar!.protocol).toBeNull();
    expect(alarmsSchema.parse([{ id: '1', device: 'd', ts: 't', kind: 'SOS', historical: 1 }])[0]!.historical).toBe(true);
    expect(alarmsSchema.parse([{ id: '1', device: 'd', ts: 't', kind: 'SOS' }])[0]!.historical).toBe(false);
    expect(commandResultSchema.parse({ sent: false, queued: true, content: 'set_fall', collector: 'queued', after_event: 2040 }).queued).toBe(true);
  });

  it('settings: present groups only, lenient values, valid contacts, every queue result type', () => {
    const s = settingsSchema.parse(settings);
    expect(s.ts).toBe('2026-10-20T02:49:24Z');
    expect(s.settings.fall).toEqual({ on: true, call: true, sens: 5 });
    expect(s.settings.volume).toEqual({ ring: 100, speaker: 100, mic: null }); // mic not reported → hidden
    expect(s.settings.dnd).toEqual({ on: false, start: '22:00', end: '06:00' });
    expect(s.settings.contacts!.map(c => c.slot)).toEqual([1, 3]);
    expect(s.queue[0]).toMatchObject({ key: 'set_volume', args: { ring: 80 } });
    expect(s.queue_done.map(d => d.result)).toEqual([0, 22, 'timeout', 'cancelled']);
  });

  it('a ReachFar device answers {protocol:"reachfar"} with no groups', () => {
    const s = settingsSchema.parse({ protocol: 'reachfar' });
    expect(s).toMatchObject({ protocol: 'reachfar', ts: null, queue: [], queue_done: [] });
    expect(s.settings.fall).toBeUndefined();
  });

  it('a group the model does not report stays undefined (capability hiding)', () => {
    const s = settingsSchema.parse({ ...settings, settings: { fall: settings.settings.fall } });
    expect(s.settings.volume).toBeUndefined();
    expect(s.settings.contacts).toBeUndefined();
    expect(s.settings.welfare).toBeUndefined();
  });

  it('welfare settings: parses modern group with warning/call and legacy timer-only group', () => {
    const modern = settingsSchema.parse({
      ...settings,
      settings: { welfare: { on: 1, interval_s: 3600, warning_s: 300, call: 1 } },
    });
    expect(modern.settings.welfare).toEqual({ on: true, interval_s: 3600, warning_s: 300, call: true });

    const legacy = settingsSchema.parse({
      ...settings,
      settings: { welfare: { on: 1, interval_s: 1800 } },
    });
    expect(legacy.settings.welfare).toEqual({ on: true, interval_s: 1800 });
    expect(legacy.settings.welfare?.warning_s).toBeUndefined();
    expect(legacy.settings.welfare?.call).toBeUndefined();
  });

  it('contacts: keeps the name a device holds (EV05 family) and drops an empty one', () => {
    const s = settingsSchema.parse({
      ...settings,
      settings: { contacts: [
        { slot: 1, enabled: 1, sms: 0, call: 1, number: '0900000001', name: ' Con gái ' },
        { slot: 2, enabled: 1, sms: 1, call: 1, number: '0900000002', name: '' },
        { slot: 3, enabled: 1, sms: 1, call: 1, number: '0900000003' },
      ] },
    });
    expect(s.settings.contacts!.map(c => c.name)).toEqual(['Con gái', undefined, undefined]);
  });
});

