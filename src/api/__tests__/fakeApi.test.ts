import { FakeApi } from '../fake/fakeApi';
import { DEMO_IDS } from '../fake/fixtures';

function clock(start = Date.parse('2026-10-19T05:00:00Z')) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe('FakeApi', () => {
  it('serves both demo watches, most recently seen first, through the lenient schemas', async () => {
    const api = new FakeApi({ latency: 0 });
    const devices = await api.devices();
    expect(devices.map(d => d.id)).toEqual([DEMO_IDS.room, DEMO_IDS.grandma, DEMO_IDS.grandpa, DEMO_IDS.child, DEMO_IDS.nana]);
    expect(devices[0]).toMatchObject({ protocol: 'radar', position: null, battery: null, online: true });
    expect(devices[1]).toMatchObject({ name: 'Bà nội', online: true, battery: 81 });
    expect(devices[3]).toMatchObject({ name: null, online: false });
    expect(devices[2]).toMatchObject({ name: 'Ông nội', protocol: 'eview', position: { provider: 'beacon', accuracy: 10 } });
  });

  it('refuses commands to an offline watch, like the server', async () => {
    const api = new FakeApi({ latency: 0 });
    const r = await api.command(DEMO_IDS.child, 'find', {});
    expect(r).toMatchObject({ sent: false, collector: `device ${DEMO_IDS.child} not connected` });
  });

  it('answers a settings command after a few seconds and updates /api/state', async () => {
    const c = clock();
    const api = new FakeApi({ latency: 0, now: c.now, replyAfter: 3 });
    const r = await api.command(DEMO_IDS.grandma, 'profile', { mode: 4 });
    expect(r).toMatchObject({ sent: true, content: 'profile,4' });

    expect(await api.events(DEMO_IDS.grandma, { since: r.after_event!.toString(), hideLk: true })).toEqual([]);
    c.advance(3000);
    const evs = await api.events(DEMO_IDS.grandma, { since: r.after_event!.toString(), hideLk: true });
    expect(evs).toHaveLength(1);
    expect(evs[0]!.cmd).toBe('PROFILE');

    const state = await api.state(DEMO_IDS.grandma);
    expect(state.latest.PROFILE!.args).toEqual(['4']);
  });

  it('locate produces a location event and a newer position', async () => {
    const c = clock();
    const api = new FakeApi({ latency: 0, now: c.now, replyAfter: 2 });
    const before = (await api.device(DEMO_IDS.grandma)).position!.ts;
    const r = await api.command(DEMO_IDS.grandma, 'locate', {});
    c.advance(2000);
    const evs = await api.events(DEMO_IDS.grandma, { since: String(r.after_event) });
    expect(evs.some(e => e.type.startsWith('UD') || e.type === 'POSITION')).toBe(true);
    const after = (await api.device(DEMO_IDS.grandma)).position!.ts;
    expect(Date.parse(after)).toBeGreaterThan(Date.parse(before));
  });

  it('keeps the phone book in slots', async () => {
    const api = new FakeApi({ latency: 0 });
    await api.command(DEMO_IDS.grandma, 'phonebook_set', { slot: 3, name: 'Hàng xóm', number: '0900000003' });
    await api.command(DEMO_IDS.grandma, 'phonebook_del', { slot: 1 });
    const { phonebook } = await api.state(DEMO_IDS.grandma);
    expect(phonebook.map(p => [p.slot, p.name])).toEqual([
      [2, 'Con gái'],
      [3, 'Hàng xóm'],
    ]);
  });

  it('filters zone events per device and supports injected alarms', async () => {
    const api = new FakeApi({ latency: 0 });
    const zev = await api.zoneEvents({ device: DEMO_IDS.child });
    expect(zev.every(e => e.device === DEMO_IDS.child)).toBe(true);
    const id = api.injectAlarm(DEMO_IDS.grandma, 'SOS');
    const alarms = await api.alarms(DEMO_IDS.grandma);
    expect(alarms[0]!.id).toBe(id);
  });

  it('rejects unknown devices with the server message', async () => {
    const api = new FakeApi({ latency: 0 });
    await expect(api.device('42')).rejects.toMatchObject({ kind: 'http', status: 404, message: 'unknown device' });
  });
});
