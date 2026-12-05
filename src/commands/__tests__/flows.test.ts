import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';

import { DeviceRefusedError, eviewResult, locate, measure, sendAndConfirm, sendAndConfirmEview, WatchOfflineError } from '../flows';
import { clearJobs, getJob, jobKey, runJob } from '../jobs';

// A clock that only moves when the flow "sleeps", so the fake watch's replies arrive in simulated time.
function sim(start = Date.parse('2026-10-19T05:00:00Z')) {
  let t = start;
  return { now: () => t, sleep: async (ms: number) => void (t += ms) };
}

it('does not let an old session’s in-flight job replace a newer session’s result', async () => {
  const key = jobKey('session-watch', 'setting');
  let finish!: (result: string) => void;
  const beforeSignOut = runJob(key, () => new Promise<string>(resolve => { finish = resolve; }));
  clearJobs();
  await runJob(key, async () => 'ok');
  finish('wait');
  await beforeSignOut;
  expect(getJob(key)).toMatchObject({ state: 'done', result: 'ok' });
  clearJobs();
});

it('retains an unconfirmed setting status instead of silently clearing it after the success-badge interval', async () => {
  jest.useFakeTimers();
  try {
    const key = jobKey('pending-watch', 'setting');
    await runJob(key, async () => 'wait', { retainResults: ['wait'] });
    jest.advanceTimersByTime(10_000);
    expect(getJob(key)).toMatchObject({ state: 'done', result: 'wait' });
    clearJobs();
  } finally { jest.useRealTimers(); }
});

describe('sendAndConfirm', () => {
  it('confirms when the watch replies with the same frame name', async () => {
    const c = sim();
    const api = new FakeApi({ latency: 0, now: c.now, replyAfter: 3 });
    await expect(sendAndConfirm(api, DEMO_IDS.grandma, 'profile', { mode: 2 }, { sleep: c.sleep })).resolves.toBe('ok');
  });

  it('says "sent, not confirmed" when no reply comes in time', async () => {
    const c = sim();
    const api = new FakeApi({ latency: 0, now: c.now, replyAfter: 60 });
    await expect(sendAndConfirm(api, DEMO_IDS.grandma, 'pedo', { on: 1 }, { sleep: c.sleep })).resolves.toBe('wait');
  });

  it('throws WatchOfflineError for an offline watch', async () => {
    const api = new FakeApi({ latency: 0 });
    await expect(sendAndConfirm(api, DEMO_IDS.child, 'pedo', { on: 1 })).rejects.toBeInstanceOf(WatchOfflineError);
  });
});

describe('locate', () => {
  it('reports a fresh position', async () => {
    const c = sim();
    const api = new FakeApi({ latency: 0, now: c.now, replyAfter: 5 });
    const asked = jest.fn();
    await expect(locate(api, DEMO_IDS.grandma, { sleep: c.sleep, onAsking: asked })).resolves.toBe('fresh');
    expect(asked).toHaveBeenCalled();
  });

  it('reports no answer after ~24 s', async () => {
    const c = sim();
    const api = new FakeApi({ latency: 0, now: c.now, replyAfter: 120 });
    await expect(locate(api, DEMO_IDS.grandma, { sleep: c.sleep })).resolves.toBe('no_answer');
  });

  it('reports an unchanged position honestly', async () => {
    const c = sim();
    const api = new FakeApi({ latency: 0, now: c.now, replyAfter: 2 });
    // The watch answers, but the server's position timestamp does not move.
    const real = api.device.bind(api);
    let first: Awaited<ReturnType<typeof real>> | null = null;
    jest.spyOn(api, 'device').mockImplementation(async id => (first ??= await real(id)));
    await expect(locate(api, DEMO_IDS.grandma, { sleep: c.sleep })).resolves.toBe('unchanged');
  });
});

describe('measure', () => {
  it('waits for a new health row', async () => {
    const c = sim();
    const api = new FakeApi({ latency: 0, now: c.now, replyAfter: 2 });
    await expect(measure(api, DEMO_IDS.grandma, 'heart', { sleep: c.sleep, now: c.now })).resolves.toBe('result');
  });

  it('gives up after two minutes without a reading', async () => {
    const c = sim();
    const api = new FakeApi({ latency: 0, now: c.now });
    await expect(measure(api, DEMO_IDS.grandma, 'temp', { sleep: c.sleep, now: c.now })).resolves.toBe('none');
  });
});

describe('sendAndConfirmEview', () => {
  const fall = { on: true, sens: 7, call: true };

  it('"Saved" only after the device accepts (result 0) and the server read the new value back', async () => {
    const c = sim();
    const api = new FakeApi({ latency: 0, now: c.now, replyAfter: 3 });
    await expect(sendAndConfirmEview(api, DEMO_IDS.grandpa, 'set_fall', fall, { sleep: c.sleep })).resolves.toBe('ok');
    expect((await api.settings(DEMO_IDS.grandpa)).settings.fall).toEqual({ on: true, sens: 7, call: true });
  });

  it('a refusal (22: not supported on this model) is an error carrying the code', async () => {
    const c = sim();
    const api = new FakeApi({ latency: 0, now: c.now });
    const p = sendAndConfirmEview(api, DEMO_IDS.grandpa, 'set_no_motion', { on: true, minutes: 30, call: false }, { sleep: c.sleep });
    await expect(p).rejects.toBeInstanceOf(DeviceRefusedError);
    await expect(p).rejects.toMatchObject({ code: 22 });
  });

  it('"timeout" from the device means sent but not confirmed', async () => {
    const c = sim();
    const api = new FakeApi({ latency: 0, now: c.now });
    await expect(sendAndConfirmEview(api, DEMO_IDS.grandpa, 'set_dnd', { on: true, start: '22:00', end: '06:00' }, { sleep: c.sleep })).resolves.toBe('wait');
  });

  it('an offline device queues settings changes (latest wins) but not locate or read', async () => {
    const c = sim();
    const api = new FakeApi({ latency: 0, now: c.now });
    await expect(sendAndConfirmEview(api, DEMO_IDS.nana, 'set_fall', fall, { sleep: c.sleep })).resolves.toBe('queued');
    await expect(sendAndConfirmEview(api, DEMO_IDS.nana, 'set_fall', { ...fall, sens: 2 }, { sleep: c.sleep })).resolves.toBe('queued');
    const q = (await api.settings(DEMO_IDS.nana)).queue.filter(e => e.key === 'set_fall');
    expect(q).toHaveLength(1);
    expect(q[0]!.args).toMatchObject({ sens: 2 });
    await expect(sendAndConfirmEview(api, DEMO_IDS.nana, 'config_read', {}, { sleep: c.sleep })).rejects.toBeInstanceOf(WatchOfflineError);
    // Reconnecting applies the waiting changes.
    api.setOnline(DEMO_IDS.nana, true);
    const after = await api.settings(DEMO_IDS.nana);
    expect(after.queue).toEqual([]);
    expect(after.settings.fall).toMatchObject({ sens: 2 });
    expect(after.queue_done[0]).toMatchObject({ key: expect.any(String), result: 0 });
  });

  it('cancelling a waiting change', async () => {
    const api = new FakeApi({ latency: 0 });
    await expect(api.queueCancel(DEMO_IDS.nana, 'set_low_battery')).resolves.toBe(true);
    await expect(api.queueCancel(DEMO_IDS.nana, 'set_low_battery')).resolves.toBe(false);
    expect((await api.settings(DEMO_IDS.nana)).queue_done[0]).toMatchObject({ key: 'set_low_battery', result: 'cancelled' });
  });

  it('"Read again" waits for the device to report its settings', async () => {
    const c = sim();
    const api = new FakeApi({ latency: 0, now: c.now });
    const before = (await api.settings(DEMO_IDS.grandpa)).ts;
    await expect(sendAndConfirmEview(api, DEMO_IDS.grandpa, 'config_read', {}, { sleep: c.sleep })).resolves.toBe('ok');
    expect((await api.settings(DEMO_IDS.grandpa)).ts).not.toBe(before);
  });

  it('a settings change before the first read is refused by the server (409)', async () => {
    const c = sim();
    const api = new FakeApi({ latency: 0, now: c.now });
    api.forgetSettings(DEMO_IDS.grandpa);
    await expect(sendAndConfirmEview(api, DEMO_IDS.grandpa, 'set_fall', fall, { sleep: c.sleep })).rejects.toMatchObject({ status: 409 });
  });

  it('set_welfare: sends, confirms readback matches intended values, and rejects legacy timer writes', async () => {
    const c = sim();
    const api = new FakeApi({ latency: 0, now: c.now, replyAfter: 3 });
    const welfare = { on: true, interval_s: 7200, warning_s: 300, call: false };
    await expect(sendAndConfirmEview(api, DEMO_IDS.grandpa, 'set_welfare', welfare, { sleep: c.sleep })).resolves.toBe('ok');
    expect((await api.settings(DEMO_IDS.grandpa)).settings.welfare).toEqual(welfare);

    // Legacy timer device (eview[DEMO_IDS.nana] has welfare with no warning/call) rejects warning/call
    api.setOnline(DEMO_IDS.nana, true);
    await expect(sendAndConfirmEview(api, DEMO_IDS.nana, 'set_welfare', { on: true, interval_s: 3600, warning_s: 300 }, { sleep: c.sleep })).rejects.toMatchObject({ code: 22 });
    await expect(api.command(DEMO_IDS.grandpa, 'set_welfare', { on: true, interval_s: 300 })).rejects.toMatchObject({ status: 400 }); // interval < 600
    await expect(api.command(DEMO_IDS.grandpa, 'set_welfare', { on: true, interval_s: 600, warning_s: 500 })).rejects.toMatchObject({ status: 400 }); // interval - warning < 120
  });

  it('reads the result code from the event raw JSON', () => {
    expect(eviewResult('{"result":0}')).toBe(0);
    expect(eviewResult('{"result":"22"}')).toBe(22);
    expect(eviewResult('{"result":"timeout"}')).toBe('timeout');
    expect(eviewResult('"fake"')).toBeUndefined();
    expect(eviewResult(null)).toBeUndefined();
  });
});

describe('jobs', () => {
  it('keeps the outcome after the job ends and refuses a second run while busy', async () => {
    const key = jobKey('A', 'x');
    let finish!: (v: string) => void;
    const p = runJob(key, () => new Promise<string>(r => (finish = r)), { keepMs: 10 });
    expect(getJob(key)).toEqual({ state: 'running' });
    await expect(runJob(key, async () => 'second')).rejects.toThrow('busy');
    finish('ok');
    await expect(p).resolves.toBe('ok');
    expect(getJob(key)).toMatchObject({ state: 'done', result: 'ok' });
    await new Promise(r => setTimeout(r, 20));
    expect(getJob(key)).toBeUndefined();
  });
});

describe('confirmation edge cases', () => {
  it('does not treat an unnamed command as confirmed by any event without a name', async () => {
    const api = { command: async () => ({ sent: true, queued: false, content: '', collector: null, after_event: 5 }), events: async () => [{ type: 'OTHER', cmd: null }] } as unknown as FakeApi;
    await expect(sendAndConfirm(api, 'd', 'locate', {}, { sleep: async () => undefined })).resolves.toBe('wait');
  });
});
