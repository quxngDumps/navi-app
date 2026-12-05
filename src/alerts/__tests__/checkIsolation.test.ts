import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { alarmsSchema } from '@/api/schemas';
import { memoryKV, type KV } from '@/storage/kv';
import { tFor } from '@/test/t';

import { alarmNotice, loadAlertState, runAlertCheck, type Notice } from '../check';
import { DEFAULT_PREFS, type AlertPrefs } from '../prefs';

const vi = tFor('vi');

function setup(prefs: Partial<AlertPrefs> = {}, active?: () => boolean | Promise<boolean>) {
  const now = () => Date.parse('2026-10-19T05:00:00Z');
  const api = new FakeApi({ latency: 0, now });
  const kv: KV = memoryKV();
  const posted: Notice[] = [];
  const run = () => runAlertCheck({ api, kv, prefs: { ...DEFAULT_PREFS, ...prefs }, t: vi, now, timeOf: () => '12:00', notify: async n => void posted.push(n), active });
  return { api, kv, posted, run };
}

describe('runAlertCheck isolation', () => {
  it('one failing watch does not stop the others, and a recorded SOS is not announced twice', async () => {
    const s = setup();
    await s.run();
    s.api.injectAlarm(DEMO_IDS.grandma, 'SOS');
    const alarms = FakeApi.prototype.alarms;
    const spy = jest.spyOn(FakeApi.prototype, 'alarms').mockImplementation(function (this: FakeApi, ...args: Parameters<typeof alarms>) {
      if (args[0] === DEMO_IDS.child) return Promise.reject(new Error('boom'));
      return alarms.apply(this, args);
    });
    await expect(s.run()).resolves.toBeDefined();
    expect(s.posted).toHaveLength(1);
    await s.run();
    expect(s.posted).toHaveLength(1);
    spy.mockRestore();
  });

  it('still fails loudly when every watch fails', async () => {
    const s = setup();
    jest.spyOn(FakeApi.prototype, 'alarms').mockRejectedValue(new Error('down'));
    await expect(s.run()).rejects.toThrow('down');
    jest.restoreAllMocks();
  });

  it('writes nothing once the session it started under has ended', async () => {
    const s = setup({}, () => false);
    await s.run();
    expect(loadAlertState(s.kv).devices).toEqual({});
  });

  it('does not announce an alarm whose timestamp cannot be read', () => {
    const [alarm] = alarmsSchema.parse([{ id: '1', device: 'A', kind: 'SOS', ts: 'garbage' }]);
    expect(alarmNotice(vi, { id: 'A' } as never, alarm!, DEFAULT_PREFS, () => '12:00', Date.now())).toBeNull();
  });

  it('does not notify check-ins when the welfare alert is off', async () => {
    const s = setup({ welfare: false });
    await s.run();
    s.api.injectWelfareEvent(DEMO_IDS.grandpa, 'WELFARE_CHECKIN', { name: 'KS. Minh' });
    await s.run();
    expect(s.posted).toEqual([]);
  });
});
