import { alarmsSchema, devicesSchema } from '@/api/schemas';
import { tFor } from '@/test/t';

import { isEndKind, isEndRow, kindSeverity, kindText, kindType } from '../alarms';
import { alertItems, isCritical } from '../alertList';
import { isEview } from '../family';
import { precision, watchName } from '../format';
import { endOf, watchStatus } from '../status';

const vi = tFor('vi');
const en = tFor('en');
const NOW = Date.parse('2026-10-20T10:00:00Z');
const min = (m: number) => new Date(NOW - m * 60_000).toISOString();
const alarm = (id: string, kind: string, ago: number, extra: Record<string, unknown> = {}) =>
  alarmsSchema.parse([{ id, device: 'E', ts: min(ago), kind, ...extra }])[0]!;
const device = devicesSchema.parse([{ id: '860000000000001', protocol: 'eview', online: true, battery: '64', last_seen: min(1) }])[0]!;

describe('EView alarm kinds', () => {
  it('severity, alert type and wording from EVIEW.md §3.5', () => {
    expect(['SOS', 'FALL', 'SPO2_DANGER'].map(kindSeverity)).toEqual(['critical', 'critical', 'critical']);
    expect(['SOS_END', 'FALL_CANCEL', 'POWER_ON', 'AT_HOME'].map(kindSeverity)).toEqual(['info', 'info', 'info', 'info']);
    expect(['NO_MOTION', 'POWER_OFF', 'GEO_OUT'].map(kindSeverity)).toEqual(['warning', 'warning', 'warning']);
    // End kinds follow their parent's switch.
    expect([kindType('SOS_END'), kindType('FALL_END'), kindType('FALL')]).toEqual(['sos', 'fall', 'fall']);
    expect(kindText(vi, 'SOS_END')).toBe('Cuộc gọi SOS đã kết thúc');
    expect(kindText(en, 'NO_MOTION_END')).toBe('Moving again');
    expect(kindText(en, 'NEW_THING')).toBe('Alarm: NEW_THING');
    expect(isEndKind('SOS_CANCEL')).toBe(true);
    expect(isEndRow(['SOS_END'])).toBe(true);
    expect(isEndRow(['SOS_END', 'LOW_BATTERY'])).toBe(false);
  });

  it('an SOS followed by SOS_END is over; historical rows are never live', () => {
    const sos = alarm('2', 'SOS', 10);
    const end = alarm('3', 'SOS_END', 7);
    expect(endOf(sos, [end, sos])?.id).toBe('3');
    expect(endOf(alarm('4', 'FALL', 10), [alarm('5', 'FALL_CANCEL', 5)])?.id).toBe('5');
    expect(endOf(alarm('6', 'FALL', 10), [alarm('7', 'SOS_END', 5)])).toBeUndefined();
    const watch = { ...device, id: 'E' };
    expect(watchStatus(watch, [sos], [], new Map(), NOW).key).toBe('alert');
    expect(watchStatus(watch, [end, sos], [], new Map(), NOW).key).toBe('safe');
    expect(watchStatus(watch, [alarm('8', 'SOS', 10, { historical: 1 })], [], new Map(), NOW).key).toBe('safe');
  });

  it('end rows are green list items in the SOS filter, not emergencies', () => {
    const [end, sos] = alertItems([alarm('3', 'SOS_END', 7), alarm('2', 'SOS', 10)], [], 'E');
    expect(end).toMatchObject({ category: 'sos', severity: 'info' });
    expect(isCritical(end!)).toBe(false);
    expect(isCritical(sos!)).toBe(true);
  });
});

describe('EView wording', () => {
  it('names an unnamed EView device "Thiết bị 0001", never "Đồng hồ"', () => {
    expect(isEview(device)).toBe(true);
    expect(watchName(vi, device)).toBe('Thiết bị 0001');
    expect(watchName(en, { id: '1000000001', name: null })).toBe('Watch 0001');
  });

  it('beacon and charging-base positions are never called GPS', () => {
    expect(precision(vi, { source: 'lbs', provider: 'beacon', accuracy: 10 })).toBe('Navi Beacon, khoảng 10 m');
    expect(precision(en, { source: 'lbs', provider: 'ble', accuracy: null })).toBe('BLE (charging base), about 30 m');
    expect(precision(vi, { source: 'lbs', provider: 'home-wifi', accuracy: 40 })).toBe('Wi-Fi nhà, khoảng 40 m');
    // EView cell/Wi-Fi lookups say where the position came from; ReachFar keeps the short form.
    expect(precision(vi, { source: 'lbs', provider: 'here', accuracy: 120 }, { showSource: true })).toBe('Trạm/Wi-Fi, Trong phạm vi vài trăm mét');
    expect(precision(vi, { source: 'lbs', provider: 'here', accuracy: 120 })).toBe('Trong phạm vi vài trăm mét');
    expect(precision(en, { source: 'gps', accuracy: null })).toBe(en('gps'));
  });
});
