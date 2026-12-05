import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { memoryKV, type KV } from '@/storage/kv';
import { tFor } from '@/test/t';

import { LAST_CHECK_KEY, loadAlertState, runAlertCheck, type Notice } from '../check';
import { DEFAULT_PREFS, type AlertPrefs } from '../prefs';

const vi = tFor('vi');

function setup(prefs: Partial<AlertPrefs> = {}, quiet = false) {
  let t = Date.parse('2026-10-19T05:00:00Z');
  const now = () => t;
  const api = new FakeApi({ latency: 0, now });
  const kv: KV = memoryKV();
  const posted: Notice[] = [];
  const run = () =>
    runAlertCheck({
      api,
      kv,
      prefs: { ...DEFAULT_PREFS, ...prefs },
      t: vi,
      now,
      timeOf: () => '12:00',
      notify: async n => void posted.push(n),
      quiet,
    });
  return { api, kv, posted, run, advance: (ms: number) => (t += ms) };
}

describe('runAlertCheck', () => {
  it('first sync seeds every watch and notifies nothing', async () => {
    const s = setup({ offline: true });
    const r = await s.run();
    expect(r.seeded.sort()).toEqual(Object.values(DEMO_IDS).sort());
    expect(s.posted).toEqual([]);
    expect(s.kv.getString(LAST_CHECK_KEY)).toBe('2026-10-19T05:00:00.000Z');
    // The offline watch's ongoing outage counts as already known.
    expect(loadAlertState(s.kv).devices[DEMO_IDS.child]!.offlineNotified).toBe(true);
  });

  it('notifies a new SOS on the urgent channel, once', async () => {
    const s = setup();
    await s.run();
    s.api.injectAlarm(DEMO_IDS.grandma, 'SOS');
    await s.run();
    expect(s.posted).toHaveLength(1);
    expect(s.posted[0]).toMatchObject({ channel: 'urgent', title: 'SOS: Bà nội', body: 'Bà nội vừa bấm nút SOS lúc 12:00. Chạm để xem vị trí và gọi ngay.', device: DEMO_IDS.grandma });
    expect(s.posted[0]!.id).toBe('emergency-1000000001'); // an EView SOS_END would replace it
    await s.run();
    expect(s.posted).toHaveLength(1); // no duplicate on the next check (or after a reboot: state is persisted)
  });

  it('gives each emergency notice its own sound: SOS siren, fall hi-lo, low-battery pager', async () => {
    const s = setup();
    await s.run();
    s.api.injectAlarm(DEMO_IDS.grandma, 'SOS');
    await s.run();
    s.api.injectAlarm(DEMO_IDS.grandma, 'FALL');
    await s.run();
    s.api.injectAlarm(DEMO_IDS.child, 'LOW_BATTERY');
    await s.run();
    // SOS and fall share one identifier per watch, so the fall replaces the SOS notification: all three are posted.
    expect(s.posted.map(p => [p.channel, p.sound])).toEqual([['urgent', 'sos'], ['urgent', 'fall'], ['info', 'lowbat']]);
  });

  it('prefers the siren when SOS and low battery arrive together, and gives other notices no custom sound', async () => {
    const s = setup();
    await s.run();
    s.api.injectAlarm(DEMO_IDS.grandma, 'SOS,LOW_BATTERY');
    s.api.injectAlarm(DEMO_IDS.child, 'REMOVED');
    await s.run();
    expect(s.posted.map(p => p.sound)).toEqual(['sos', undefined]);
  });

  it('respects per-type preferences and combined kinds', async () => {
    const s = setup({ lowbat: false });
    await s.run();
    s.api.injectAlarm(DEMO_IDS.grandma, 'LOW_BATTERY');
    s.api.injectAlarm(DEMO_IDS.grandma, 'REMOVED,LOW_BATTERY');
    await s.run();
    expect(s.posted.map(p => [p.channel, p.body])).toEqual([['info', 'Đồng hồ đã bị tháo, 12:00']]);
  });

  it('uses neutral wording for the fall-or-heart-rate alarm', async () => {
    const s = setup();
    await s.run();
    s.api.injectAlarm(DEMO_IDS.grandma, 'FALL_or_HR_bit22');
    await s.run();
    expect(s.posted[0]).toMatchObject({ channel: 'urgent', body: 'Có thể té ngã hoặc nhịp tim bất thường, 12:00' });
  });

  it('zone events only when switched on, and only for that watch', async () => {
    const off = setup();
    await off.run();
    off.api.injectZoneEvent(DEMO_IDS.grandma, 'exit');
    await off.run();
    expect(off.posted).toEqual([]);

    const on = setup({ zone: true });
    await on.run();
    on.api.injectZoneEvent(DEMO_IDS.grandma, 'exit', 'Nhà');
    await on.run();
    expect(on.posted).toHaveLength(1);
    expect(on.posted[0]).toMatchObject({ channel: 'info', title: 'Bà nội', body: 'Đã rời Nhà, 12:00' });
  });

  it('"not heard from": once per outage, and again when the watch is back', async () => {
    const s = setup({ offline: true, offlineMinutes: 60 });
    await s.run();
    s.api.setOnline(DEMO_IDS.grandma, false, 61 * 60_000);
    await s.run();
    await s.run();
    expect(s.posted.map(p => p.id)).toEqual([`offline-${DEMO_IDS.grandma}`]);
    expect(s.posted[0]!.body).toMatch(/^Đồng hồ mất kết nối \(lần cuối 61 phút trước\)/);

    s.api.setOnline(DEMO_IDS.grandma, true, 0);
    await s.run();
    expect(s.posted.map(p => p.body).at(-1)).toBe('Đồng hồ đã kết nối lại.');
  });

  it('stays quiet about outages when the alert is off (the default)', async () => {
    const s = setup();
    await s.run();
    s.api.setOnline(DEMO_IDS.grandma, false, 3 * 3600_000);
    await s.run();
    s.api.setOnline(DEMO_IDS.grandma, true, 0);
    await s.run();
    expect(s.posted).toEqual([]);
  });

  it('records but does not announce alarms older than a day', async () => {
    const s = setup();
    await s.run();
    s.api.injectAlarm(DEMO_IDS.grandma, 'SOS');
    s.advance(25 * 3600_000);
    await s.run();
    expect(s.posted).toEqual([]);
  });

  it('keeps the seen set bounded', async () => {
    const s = setup();
    await s.run();
    for (let i = 0; i < 520; i++) s.api.injectAlarm(DEMO_IDS.grandma, 'VIBRATION');
    await s.run();
    expect(loadAlertState(s.kv).devices[DEMO_IDS.grandma]!.alarms.length).toBeLessThanOrEqual(500);
  });

  it('quiet mode (push active) records new alarms without posting, so nothing arrives twice', async () => {
    const s = setup({}, true);
    await s.run();
    const id = s.api.injectAlarm(DEMO_IDS.grandma, 'SOS');
    await s.run();
    expect(s.posted).toEqual([]);
    expect(loadAlertState(s.kv).devices[DEMO_IDS.grandma]!.alarms).toContain(id);
  });

  it('does not touch state when the server rejects the login', async () => {
    const s = setup();
    jest.spyOn(s.api, 'devices').mockRejectedValue(Object.assign(new Error('unauthorized'), { kind: 'auth' }));
    await expect(s.run()).rejects.toThrow('unauthorized');
    expect(s.kv.getString(LAST_CHECK_KEY)).toBeUndefined();
  });

  describe('EView', () => {
    it('an SOS and the SOS_END after it share one notification; the end is calm', async () => {
      const s = setup();
      await s.run();
      s.api.injectAlarm(DEMO_IDS.grandpa, 'SOS');
      await s.run();
      s.advance(60_000);
      s.api.injectAlarm(DEMO_IDS.grandpa, 'SOS_END');
      await s.run();
      expect(s.posted.map(p => [p.id, p.channel, p.body])).toEqual([
        [`emergency-${DEMO_IDS.grandpa}`, 'urgent', 'Ông nội vừa bấm nút SOS lúc 12:00. Chạm để xem vị trí và gọi ngay.'],
        [`emergency-${DEMO_IDS.grandpa}`, 'info', 'Cuộc gọi SOS đã kết thúc, 12:00'],
      ]);
      expect(s.posted.map(p => p.title)).toEqual(['SOS: Ông nội', 'Ông nội']);
    });

    it('never announces a record the device stored offline, or an alarm older than 2 hours', async () => {
      const s = setup();
      await s.run();
      const late = s.api.injectAlarm(DEMO_IDS.grandpa, 'FALL', { historical: true });
      const old = s.api.injectAlarm(DEMO_IDS.grandpa, 'SOS', { msAgo: 2 * 3600_000 + 60_000 });
      await s.run();
      expect(s.posted).toEqual([]);
      // Recorded, so it stays quiet later too.
      expect(loadAlertState(s.kv).devices[DEMO_IDS.grandpa]!.alarms).toEqual(expect.arrayContaining([late, old]));
    });

    it('end rows follow the SOS switch', async () => {
      const s = setup({ sos: false });
      await s.run();
      s.api.injectAlarm(DEMO_IDS.grandpa, 'SOS_CANCEL');
      await s.run();
      expect(s.posted).toEqual([]);
    });

    it('welfare feed: silent baseline on initial sync, then notifies checkin and checkout', async () => {
      const s = setup();
      s.api.injectWelfareEvent(DEMO_IDS.grandpa, 'WELFARE_CHECKIN', { name: 'KS. Minh' });
      await s.run();
      expect(s.posted).toEqual([]); // silent baseline

      // New checkin
      s.api.injectWelfareEvent(DEMO_IDS.grandpa, 'WELFARE_CHECKIN', { name: 'KS. Minh' });
      await s.run();
      expect(s.posted).toHaveLength(1);
      expect(s.posted[0]).toMatchObject({
        channel: 'info',
        title: 'KS. Minh',
        body: 'Đã điểm danh an toàn, 12:00',
        device: DEMO_IDS.grandpa,
      });

      // Checkout notification
      s.api.injectWelfareEvent(DEMO_IDS.grandpa, 'WELFARE_CHECKOUT', { name: 'KS. Minh' });
      await s.run();
      expect(s.posted).toHaveLength(2);
      expect(s.posted[1]).toMatchObject({
        channel: 'info',
        title: 'KS. Minh',
        body: 'Đã kết thúc điểm danh, 12:00',
        device: DEMO_IDS.grandpa,
      });

      // Duplicate check: repeat check does not re-notify
      await s.run();
      expect(s.posted).toHaveLength(2);
    });

    it('welfare feed: delivers even when quiet=true and ignores stale events', async () => {
      const s = setup({}, true); // quiet=true (server FCM is on)
      await s.run();
      // Stale event older than 2 hours
      s.api.injectWelfareEvent(DEMO_IDS.grandpa, 'WELFARE_CHECKIN', { msAgo: 3 * 3600_000, name: 'KS. Minh' });
      await s.run();
      expect(s.posted).toEqual([]);

      // Fresh checkin delivers despite quiet=true
      s.api.injectWelfareEvent(DEMO_IDS.grandpa, 'WELFARE_CHECKIN', { name: 'KS. Minh' });
      await s.run();
      expect(s.posted).toHaveLength(1);
      expect(s.posted[0]!.body).toContain('Đã điểm danh an toàn');
    });
  });
});
