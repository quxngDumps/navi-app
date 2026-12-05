import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { sendAndConfirmEview } from '@/commands/flows';

import { FALL_PRESETS, fallPreset, LOCATION_PRESETS, locationPreset } from '../presets';

it('maps the requested sensitivity and reporting presets without rounding custom values into one', () => {
  expect(FALL_PRESETS.map(p => p.sens)).toEqual([2, 5, 8]);
  expect(fallPreset(5)).toBe('balanced');
  expect(fallPreset(6)).toBeNull();
  expect(fallPreset(null)).toBeNull();
  expect(LOCATION_PRESETS.map(p => [p.upload, p.moving_s, p.still_s])).toEqual([[3600, 1800, 21600], [600, 300, 3600], [55, 60, 600]]);
  expect(locationPreset(600)).toBe('balanced');
  expect(locationPreset({ moving_s: 300, still_s: 3600 })).toBe('balanced');
  expect(locationPreset({ moving_s: 600, still_s: 3600 })).toBeNull();
  expect(locationPreset(900)).toBeNull();
});

it('round-trips every requested sensitivity and EView reporting preset through the fake device', async () => {
  let time = Date.parse('2026-10-24T10:00:00Z');
  const api = new FakeApi({ now: () => time, latency: 0, replyAfter: 1 });
  const options = { sleep: async (ms: number) => { time += ms; } };
  for (const p of FALL_PRESETS) {
    await expect(sendAndConfirmEview(api, DEMO_IDS.grandpa, 'set_fall', { on: true, call: true, sens: p.sens }, options)).resolves.toBe('ok');
    expect((await api.settings(DEMO_IDS.grandpa)).settings.fall?.sens).toBe(p.sens);
  }
  for (const p of LOCATION_PRESETS) {
    await sendAndConfirmEview(api, DEMO_IDS.grandpa, 'set_report', { moving_s: p.moving_s, still_s: p.still_s }, options);
    expect((await api.settings(DEMO_IDS.grandpa)).settings.report).toMatchObject({ moving_s: p.moving_s, still_s: p.still_s });
  }
});
