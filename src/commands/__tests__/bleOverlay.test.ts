// A setting written over Bluetooth stays on screen until the server's own copy changes.
import type { DeviceSettings } from '@/api/schemas';

import { clearBluetoothOverlays, forgetWrites, rememberBluetoothWrite, rememberWrite, withBluetoothWrites } from '../bleOverlay';

const server = (ts: string, settings: Record<string, unknown> = {}): DeviceSettings =>
  ({ protocol: 'eview', ts, online: true, settings, radar: undefined, live: undefined, queue: [], queue_done: [] }) as unknown as DeviceSettings;
const shown = (d: DeviceSettings) => d.settings as unknown as Record<string, any>;

beforeEach(() => clearBluetoothOverlays());

it('shows the value the device now holds, not the old one the server still has', () => {
  const old = server('t1', { fall: { on: 1, call: 0, sens: 3 }, dnd: { on: 0, start: '22:00', end: '06:00' } });
  rememberBluetoothWrite('d1', 'set_fall', { on: true, sens: 7, call: true }, 't1');
  rememberBluetoothWrite('d1', 'set_dnd', { on: true, start: '21:30', end: '06:30' }, 't1');
  const now = shown(withBluetoothWrites('d1', old));
  expect(now.fall).toEqual({ on: 1, call: 1, sens: 7 });
  expect(now.dnd).toEqual({ on: 1, start: '21:30', end: '06:30' });
});

it('stops once the server has a newer copy, which is the device\'s own', () => {
  rememberBluetoothWrite('d1', 'set_fall', { on: true, sens: 7, call: true }, 't1');
  const fresh = server('t2', { fall: { on: 1, call: 1, sens: 9 } });
  expect(shown(withBluetoothWrites('d1', fresh)).fall.sens).toBe(9);
  // and it does not come back if the server's copy is somehow older again
  expect(shown(withBluetoothWrites('d1', server('t1', { fall: { on: 0, call: 0, sens: 1 } }))).fall.sens).toBe(1);
});

it('does not touch another device', () => {
  rememberBluetoothWrite('d1', 'set_fall', { on: true, sens: 7, call: true }, 't1');
  expect(shown(withBluetoothWrites('d2', server('t1', { fall: { on: 0, call: 0, sens: 1 } }))).fall.sens).toBe(1);
});

it('lays partial writes over the group: only the named switches and report fields change', () => {
  rememberBluetoothWrite('d1', 'set_switches', { vibration: true }, 't1');
  rememberBluetoothWrite('d1', 'set_report', { moving_s: 30 }, 't1');
  rememberBluetoothWrite('d1', 'set_mode', { mode: 6 }, 't1');
  const now = shown(withBluetoothWrites('d1', server('t1', { switches: { led: 1, vibration: 0 }, report: { moving_s: 60, still_s: 120, heartbeat_on: 1, heartbeat_s: 120, mode: 1 } })));
  expect(now.switches).toEqual({ led: 1, vibration: 1 });
  expect(now.report).toEqual({ moving_s: 30, still_s: 120, heartbeat_on: 1, heartbeat_s: 120, mode: 6 });
});

it('only changes the volumes the device has', () => {
  rememberBluetoothWrite('d1', 'set_volume', { ring: 40, speaker: 50, mic: 60 }, 't1');
  expect(shown(withBluetoothWrites('d1', server('t1', { volume: { ring: 100, speaker: 100 } }))).volume).toEqual({ ring: 40, speaker: 50 });
});

it('changes, adds and removes contacts and alarm clocks by their slot', () => {
  rememberBluetoothWrite('d1', 'set_contact', { slot: 1, number: '0911', call: true, sms: false }, 't1');
  rememberBluetoothWrite('d1', 'set_contact', { slot: 3, number: '0933', call: true, sms: true, name: 'Mẹ' }, 't1');
  rememberBluetoothWrite('d1', 'clear_contact', { slot: 2 }, 't1');
  rememberBluetoothWrite('d1', 'set_clock', { index: 2, on: true, time: '08:15', days: 31, seconds: 20, ring: 2 }, 't1');
  const now = shown(withBluetoothWrites('d1', server('t1', {
    contacts: [{ slot: 1, enabled: 1, sms: 1, call: 1, number: '0900' }, { slot: 2, enabled: 1, sms: 1, call: 1, number: '0922' }],
    clocks: [{ index: 1, on: 0, time: '07:00', days: 127, seconds: 30, ring: 3 }],
  })));
  expect(now.contacts).toEqual([
    { slot: 1, enabled: 1, sms: 0, call: 1, number: '0911' },
    { slot: 3, enabled: 1, sms: 1, call: 1, number: '0933', name: 'Mẹ' },
  ]);
  expect(now.clocks.map((c: { index: number }) => c.index)).toEqual([1, 2]);
  expect(now.clocks[1]).toMatchObject({ on: 1, time: '08:15' });
});

it('keeps a setting sent through the server on screen across refetches, and drops it if the send fails', () => {
  const old = server('t1', { report: { mode: 1, moving_s: 180, still_s: 600 } });
  const pending = [rememberWrite('d1', 'set_mode', { mode: 2 }, 't1'), rememberWrite('d1', 'set_report', { moving_s: 120, still_s: 900 }, 't1')];
  // A refetch returns the server's unchanged copy: the new values still show.
  expect(shown(withBluetoothWrites('d1', old)).report).toEqual({ mode: 2, moving_s: 120, still_s: 900 });
  forgetWrites('d1', pending);
  expect(shown(withBluetoothWrites('d1', old)).report).toEqual({ mode: 1, moving_s: 180, still_s: 600 });
});

it('works for a device whose settings have no timestamp yet', () => {
  const none = { ...server('x', { report: { mode: 1 } }), ts: null } as unknown as DeviceSettings;
  rememberWrite('d1', 'set_mode', { mode: 6 }, null);
  expect(shown(withBluetoothWrites('d1', none)).report.mode).toBe(6);
});
