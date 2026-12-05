import { alarmsSchema, devicesSchema, settingsSchema } from '../schemas';
import { sendAndConfirmEview } from '@/commands/flows';
import { familyOf, isRadar } from '@/lib/family';
import { incidents } from '@/lib/incidents';
import { kindSeverity } from '@/lib/alarms';

import { FakeApi } from '../fake/fakeApi';
import { DEMO_IDS } from '../fake/fixtures';

const fast = { sleep: async () => {}, interval: 0 };

describe('AeroSense radar (RADAR.md)', () => {
  it('is its own family and never confused with a watch', () => {
    expect(familyOf({ protocol: 'radar' })).toBe('radar');
    expect(isRadar({ protocol: 'radar' })).toBe(true);
    expect(familyOf({ protocol: null })).toBe('reachfar');
    expect(familyOf({ protocol: 'eview' })).toBe('eview');
  });

  it('parses a radar device with a hex id, no position and no battery', () => {
    const [d] = devicesSchema.parse([{ id: 'A1B2C3D4E5F6', name: null, protocol: 'radar', online: 1, battery: null, position: null, model: 'AeroSense radar' }]);
    expect(d).toMatchObject({ id: 'A1B2C3D4E5F6', protocol: 'radar', position: null, battery: null, online: true });
  });

  it('parses radar settings and live data, keeping the EView groups empty', () => {
    const s = settingsSchema.parse({
      protocol: 'radar', ts: '2026-10-26T01:00:00Z', online: true,
      settings: { install_height: '1.8', work_range: 5, fall_timer: 60, fall_mode: 0, invade_enable: 1, heatmap_enable: 0 },
      live: { info: { version: '01.02.03.04' }, presence: { present: true, time: '2026-10-26T01:00:00Z' }, headcount: 2, wifi_dbm: -58 },
    });
    expect(s.radar).toEqual({ install_height: 1.8, work_range: 5, fall_timer: 60, fall_mode: 0, invade_enable: true, heatmap_enable: false });
    expect(s.live).toMatchObject({ presence: { present: true }, headcount: 2, wifi_dbm: -58 });
    expect(s.settings.fall).toBeUndefined();
    expect(s.queue).toEqual([]);
  });

  it('lets FALL_CANCEL close a radar fall', () => {
    expect(kindSeverity('FALL')).toBe('critical');
    const now = Date.parse('2026-10-26T01:00:00Z');
    const rows = alarmsSchema.parse([
      { id: '3', device: 'A1B2C3D4E5F6', ts: '2026-10-26T00:50:00Z', kind: 'FALL' },
      { id: '2', device: 'A1B2C3D4E5F6', ts: '2026-10-26T00:41:00Z', kind: 'FALL_CANCEL' },
      { id: '1', device: 'A1B2C3D4E5F6', ts: '2026-10-26T00:40:00Z', kind: 'FALL' },
    ]);
    const byId = Object.fromEntries(incidents(rows, new Map(), now).map(i => [i.id, i.state]));
    expect(byId).toEqual({ '3': 'open', '1': 'closed' });
  });

  describe('fake radar', () => {
    it('serves its own settings', async () => {
      const api = new FakeApi({ latency: 0 });
      const s = await api.settings(DEMO_IDS.room);
      expect(s.protocol).toBe('radar');
      expect(s.radar).toMatchObject({ fall_mode: 0, fall_timer: 60, invade_enable: true });
      expect(s.live?.presence?.present).toBe(true);
    });

    it('accepts a setter, then reads the new value back', async () => {
      let now = Date.parse('2026-10-26T01:00:00Z');
      const api = new FakeApi({ latency: 0, now: () => now, replyAfter: 3 });
      const outcome = sendAndConfirmEview(api, DEMO_IDS.room, 'set_fall_timer', { value: 120 }, { sleep: async () => { now += 2000; }, interval: 0 });
      await expect(outcome).resolves.toBe('ok');
      expect((await api.settings(DEMO_IDS.room)).radar?.fall_timer).toBe(120);
    });

    it('refuses commands while offline and never queues them', async () => {
      const api = new FakeApi({ latency: 0 });
      (api as unknown as { data: { devices: { id: string; online: boolean }[] } }).data.devices.find(d => d.id === DEMO_IDS.room)!.online = false;
      const r = await api.command(DEMO_IDS.room, 'set_invade_enable', { on: false });
      expect(r).toMatchObject({ sent: false, queued: false });
      await expect(sendAndConfirmEview(api, DEMO_IDS.room, 'set_invade_enable', { on: false }, fast)).rejects.toThrow();
    });
  });
});
