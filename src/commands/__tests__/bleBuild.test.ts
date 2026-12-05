// The bytes a setting becomes over Bluetooth must be the bytes the server builds for the same command (web/eview_settings.php,
// `ev_build_*`). The expected values below were worked out by hand from those builders.
import { BleBuildError, BLE_SETTING_COMMANDS, buildBleWrites, nameBytes, parseNamedRecord, type BleRead, type BleWrite } from '../bleBuild';

const device = (first: Record<number, number[]> = {}, all: Record<number, number[][]> = {}): BleRead => ({
  first: k => first[k] ?? null,
  all: k => all[k] ?? null,
});
const ascii = (s: string) => [...s].map(c => c.charCodeAt(0));
const only = (writes: BleWrite[]): BleWrite => {
  expect(writes).toHaveLength(1);
  return writes[0]!;
};

describe('settings as bytes', () => {
  it('fall: keeps the middle bits, sets level, call and on', () => {
    const w = only(buildBleWrites('set_fall', { on: true, sens: 5, call: true }, device({ 0x56: [0x13] })));
    expect(w).toMatchObject({ key: 0x56, value: [0x10 | 5 | 0x40 | 0x80] });
    expect(() => buildBleWrites('set_fall', { on: true, sens: 10, call: false }, device({ 0x56: [0] }))).toThrow(BleBuildError);
  });

  it('no motion: minutes become seconds, with the call and on bits', () => {
    expect(only(buildBleWrites('set_no_motion', { on: true, minutes: 15, call: true }, device({ 0x53: [0, 0, 0, 0] }))).value).toEqual([0x84, 0x03, 0x00, 0xc0]);
  });

  it('low battery: level and on, bits the app does not own are kept, power alerts are optional', () => {
    const cur = [0x14, 0x00, 0x00, 0x40];
    expect(only(buildBleWrites('set_low_battery', { on: true, level: 30 }, device({ 0x50: cur }))).value).toEqual([0x1e, 0x00, 0x00, 0x60]);
    expect(only(buildBleWrites('set_low_battery', { on: false, level: 20, sms_on: true, alert_on: false }, device({ 0x50: [0x14, 0, 0, 0x60] }))).value).toEqual([0x14, 0x00, 0x00, 0x04]);
  });

  it('report: only what is given changes, and the still interval cannot be shorter than the moving one', () => {
    const cur = [0x78, 0, 0, 0x80, 60, 0, 0, 0, 120, 0, 0, 0];
    expect(only(buildBleWrites('set_report', { moving_s: 30 }, device({ 0x44: cur }))).value).toEqual([0x78, 0, 0, 0x80, 30, 0, 0, 0, 120, 0, 0, 0]);
    expect(only(buildBleWrites('set_report', { heartbeat_on: false }, device({ 0x44: cur }))).value.slice(0, 4)).toEqual([0x78, 0, 0, 0]);
    expect(() => buildBleWrites('set_report', { moving_s: 300 }, device({ 0x44: cur }))).toThrow(BleBuildError);
  });

  it('volume: three keys, and a volume the device does not have is left alone', () => {
    const writes = buildBleWrites('set_volume', { ring: 80, speaker: 60, mic: 50 }, device({ 0x10: [100], 0x12: [100] }));
    expect(writes.map(w => [w.key, w.value])).toEqual([[0x10, [80]], [0x12, [60]]]);
    expect(() => buildBleWrites('set_volume', { ring: 80, speaker: 60, mic: 50 }, device())).toThrow(BleBuildError);
  });

  it('do not disturb: keeps the low bits of the first byte', () => {
    expect(only(buildBleWrites('set_dnd', { on: true, start: '22:00', end: '06:30' }, device({ 0x0c: [0x05] }))).value).toEqual([0x85, 22, 0, 6, 30]);
    expect(() => buildBleWrites('set_dnd', { on: true, start: '25:00', end: '06:30' }, device({ 0x0c: [0] }))).toThrow(BleBuildError);
  });

  it('time zone, working mode, overspeed, tilt and motion', () => {
    expect(only(buildBleWrites('set_timezone', { minutes: 420 }, device({ 0x0e: [0] }))).value).toEqual([28]);
    expect(only(buildBleWrites('set_timezone', { minutes: -300 }, device({ 0x0e: [0] }))).value).toEqual([0xec]);
    expect(() => buildBleWrites('set_timezone', { minutes: 10 }, device({ 0x0e: [0] }))).toThrow(BleBuildError);
    expect(only(buildBleWrites('set_mode', { mode: 6 }, device({ 0x0a: [5, 0, 0, 1] }))).value).toEqual([5, 0, 0, 6]);
    expect(() => buildBleWrites('set_mode', { mode: 4 as never }, device({ 0x0a: [0, 0, 0, 1] }))).toThrow(BleBuildError);
    expect(only(buildBleWrites('set_overspeed', { on: true, kmh: 80 }, device({ 0x54: [0, 0] }))).value).toEqual([0x50, 0x80]);
    expect(only(buildBleWrites('set_tilt', { on: true, dial: true, angle: 45, seconds: 30 }, device({ 0x55: [0, 0, 0, 0] }))).value).toEqual([0x1e, 0x00, 0x2d, 0xc0]);
    expect(only(buildBleWrites('set_motion', { on: true, dial: false, active_s: 3, cooldown_s: 120 }, device({ 0x52: [0, 0, 0, 0] }))).value).toEqual([0x78, 0x00, 0x03, 0x80]);
  });

  it('switches: only the named bits change', () => {
    expect(only(buildBleWrites('set_switches', { vibration: true }, device({ 0x0f: [0x01, 0, 0, 0] }))).value).toEqual([0x05, 0, 0, 0]);
    expect(only(buildBleWrites('set_switches', { agps: true, led: false }, device({ 0x0f: [0x01, 0, 0, 0] }))).value).toEqual([0x00, 0, 0, 0x80]);
    expect(() => buildBleWrites('set_switches', {}, device({ 0x0f: [0, 0, 0, 0] }))).toThrow(BleBuildError);
  });

  it('welfare: keeps the extension bytes, and the warning cannot be set on a device that does not report one', () => {
    const four = device({ 0x57: [0x10, 0x0e, 0, 0x80] });
    expect(only(buildBleWrites('set_welfare', { on: false, interval_s: 3600 }, four)).value).toEqual([0x10, 0x0e, 0, 0]);
    expect(() => buildBleWrites('set_welfare', { on: true, warning_s: 300 }, four)).toThrow(BleBuildError);
    const eight = device({ 0x57: [0x10, 0x0e, 0, 0x80, 0x2c, 0x01, 0, 0x80, 9] });
    expect(only(buildBleWrites('set_welfare', { on: true, call: false }, eight)).value).toEqual([0x10, 0x0e, 0, 0x80, 0x2c, 0x01, 0, 0, 9]);
    expect(() => buildBleWrites('set_welfare', { on: true, interval_s: 300 }, eight)).toThrow(BleBuildError);
  });

  it('alarm clock: keeps the medicine bit and the text of the slot', () => {
    const cur = [0x41, 7, 0, 0x7f, 30, 3, 0x41];
    const w = only(buildBleWrites('set_clock', { index: 2, on: true, time: '08:15', days: 0x1f, seconds: 20, ring: 2 }, device({}, { 0x0b: [cur] })));
    expect(w.value).toEqual([0x80 | 0x40 | 1, 8, 15, 0x1f, 20, 2, 0x41]);
    expect(w.holds!([w.value])).toBe(true);
    expect(() => buildBleWrites('set_clock', { index: 3, on: true, time: '08:15', days: 1, seconds: 0, ring: 0 }, device({}, { 0x0b: [cur] }))).toThrow(BleBuildError);
  });
});

describe('contacts', () => {
  it('a device with key 0x30 keeps a number only, and keeps the no-SIM bit of the slot', () => {
    const records = [[0x10, ...ascii('0900')]];
    const w = only(buildBleWrites('set_contact', { slot: 1, number: '0901234567', call: true, sms: false }, device({}, { 0x30: records })));
    expect(w).toMatchObject({ key: 0x30, value: [0x10 | 0x20 | 0x80, ...ascii('0901234567')] });
    expect(w.holds!([w.value])).toBe(true);
    expect(w.holds!(records)).toBe(false);
  });

  it('a device with key 0x34 keeps a name too: kept when none is given, replaced when one is', () => {
    const existing = [1 | 0x80, 4, ...ascii('0900'), 2, ...ascii('Bo'), 4, ...ascii('http')];
    const kept = only(buildBleWrites('set_contact', { slot: 2, number: '0911', call: false, sms: true }, device({}, { 0x34: [existing] })));
    expect(kept.value).toEqual([1 | 0x40 | 0x80, 4, ...ascii('0911'), 2, ...ascii('Bo'), 4, ...ascii('http')]);
    const renamed = only(buildBleWrites('set_contact', { slot: 2, number: '0911', call: true, sms: true, name: 'Mẹ' }, device({}, { 0x34: [existing] })));
    expect(renamed.value.slice(0, 1)).toEqual([1 | 0x20 | 0x40 | 0x80]);
    expect(renamed.holds!([renamed.value])).toBe(true);
    expect(renamed.value).toEqual([1 | 0x20 | 0x40 | 0x80, 4, ...ascii('0911'), 4, 0x4d, 0xe1, 0xba, 0xb9, 4, ...ascii('http')]);
  });

  it('a number longer than 19 characters is refused on a 0x34 device', () => {
    expect(() => buildBleWrites('set_contact', { slot: 1, number: '1'.repeat(20), call: true, sms: false }, device({}, { 0x34: [] }))).toThrow(BleBuildError);
  });

  it('removing a contact writes the same empty record the device reports for an unused slot', () => {
    const w30 = only(buildBleWrites('clear_contact', { slot: 2 }, device({}, { 0x30: [[0x01, ...ascii('0911')]] })));
    expect(w30.value).toEqual([1]);
    expect(w30.holds!([])).toBe(true);
    expect(w30.holds!([[0x01, ...ascii('0911')]])).toBe(false);
    const w34 = only(buildBleWrites('clear_contact', { slot: 1 }, device({}, { 0x34: [[0, 4, ...ascii('0900'), 0, 0]] })));
    expect(w34).toMatchObject({ key: 0x34, value: [0, 0, 0, 0] });
    expect(w34.holds!([[0, 0, 0, 0]])).toBe(true);
    expect(w34.holds!([[0, 4, ...ascii('0900'), 0, 0]])).toBe(false);
  });

  it('a device that has reported neither contacts key is not written to', () => {
    expect(() => buildBleWrites('set_contact', { slot: 1, number: '0901', call: true, sms: true }, device())).toThrow(BleBuildError);
  });

  it('parses and cuts names like the server', () => {
    expect(parseNamedRecord([0x80, 2, ...ascii('09'), 3, ...ascii('Ann'), 0])).toMatchObject({ flag: 0x80, number: ascii('09'), name: ascii('Ann'), url: [] });
    expect(parseNamedRecord([0x80, 9])?.number).toEqual([]);
    expect(nameBytes('  a\tb \n c ')).toEqual(ascii('a b c'));
    expect(nameBytes('é'.repeat(30)).length).toBeLessThanOrEqual(35);
    expect(nameBytes('é'.repeat(30)).length % 2).toBe(0);
  });
});

describe('what can only go through the server', () => {
  it('has no form for the radar settings', () => {
    for (const command of ['set_install_height', 'set_work_range', 'set_fall_timer', 'set_fall_mode', 'set_invade_enable', 'set_heatmap_enable', 'config_read'] as const) {
      expect(BLE_SETTING_COMMANDS.has(command)).toBe(false);
      expect(() => buildBleWrites(command as never, {} as never, device())).toThrow('unsupported');
    }
  });
});
