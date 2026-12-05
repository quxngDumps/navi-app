// Sending settings over Bluetooth with a pretend radio: the device is found by name, proven to be the right one by its IMEI,
// written to with the same bytes the server would send, and read back. Nothing here touches a real device.
import type { ApiClient } from '@/api/client';

import { BluetoothError, closeBluetoothLinks, isBluetoothMode, lastFour, nameMatches, nudgeServerRead, sendOverBluetooth, sendStagedOverBluetooth, setBluetoothMode } from '../bluetooth';
import { clearStaged, stage, stagedFor, type StagedItem } from '../staged';

type MockDevice = { imei: string; first: Record<number, number[]>; records: Record<number, number[][]>; ignoreWrites?: boolean; refuse?: boolean };

const mockWrites: { key: number; value: number[] }[] = [];
let mockDevices: Record<string, MockDevice> = {};
let mockAdverts: { id: string; name: string; rssi: number }[] = [];
const mockOpened: string[] = [];
const mockClosed: string[] = [];
let mockPermitted = true;
let mockStop: (() => void) | null = null;
let mockDiscover: ((p: unknown) => void) | null = null;

const ascii = (s: string) => [...s].map(c => c.charCodeAt(0));

jest.mock('@/smart/ble/frame', () => {
  const actual = jest.requireActual('@/smart/ble/frame');
  return { ...actual, configWrite: (key: number, value: number[], sid: number) => { mockWrites.push({ key, value: [...value] }); return actual.configWrite(key, value, sid); } };
});

jest.mock('@/smart/ble/session', () => {
  const actual = jest.requireActual('@/smart/ble/session');
  const mockBle = {
    onDiscoverPeripheral: (cb: (p: unknown) => void) => { mockDiscover = cb; return { remove: () => undefined }; },
    onStopScan: (cb: () => void) => { mockStop = cb; return { remove: () => undefined }; },
    scan: async () => {
      setTimeout(() => {
        const frame = jest.requireActual('@/smart/ble/frame') as typeof import('@/smart/ble/frame');
        const body = [1];
        const crc = frame.crc16([0x34, 0x12, ...body]);
        const bytes = [...body, crc & 0xff, crc >> 8];
        mockAdverts.forEach(a => mockDiscover?.({ id: a.id, name: a.name, rssi: a.rssi, advertising: { manufacturerData: { '1234': { bytes } } } }));
        mockStop?.();
      }, 0);
    },
    stopScan: async () => undefined,
  };
  return {
    ...actual,
    permitted: async () => mockPermitted,
    ready: async () => true,
    loadBle: async () => mockBle,
    openSession: async (_ble: unknown, id: string) => {
      mockOpened.push(id);
      const dev = mockDevices[id]!;
      const reply = (keys: number[]) => {
        const elements = keys.flatMap(k => {
          if (k === 3) return [{ key: 3, value: ascii(dev.imei) }];
          if (dev.records[k]) return dev.records[k]!.map(value => ({ key: k, value }));
          if (dev.first[k]) return [{ key: k, value: dev.first[k]! }];
          return null as never;
        });
        // A key the device does not have is refused, like a real device does.
        return keys.some(k => k !== 3 && !dev.records[k] && !dev.first[k]) ? { sid: 1, failed: false, cmd: 127, elements: [{ key: 1, value: [] }] } : { sid: 1, failed: false, cmd: 1, elements };
      };
      return {
        read: async (keys: number[]) => reply(keys),
        send: async (build: (sid: number) => number[]) => {
          const before = mockWrites.length;
          build(1);
          const w = mockWrites[before]!;
          if (dev.refuse) return { sid: 1, failed: false, cmd: 127, elements: [{ key: 0x16, value: [] }] };
          if (!dev.ignoreWrites) {
            if (dev.records[w.key]) {
              const slot = w.value[0]! & 15;
              dev.records[w.key] = [...dev.records[w.key]!.filter(r => (r[0]! & 15) !== slot), ...(w.value.length > 1 ? [w.value] : [])];
            } else dev.first[w.key] = w.value;
          }
          return { sid: 1, failed: false, cmd: 127, elements: [{ key: 0, value: [] }] };
        },
        close: async () => { mockClosed.push(id); },
      };
    },
  };
});

const IMEI = '860000000000099';
const device = (over: Partial<MockDevice> = {}): MockDevice => ({ imei: IMEI, first: { 0x56: [0x13] }, records: {}, ...over });
const listed = (id: string, name: string) => mockAdverts.push({ id, name, rssi: -50 });

beforeEach(() => {
  mockWrites.length = 0;
  mockOpened.length = 0;
  mockClosed.length = 0;
  mockDevices = {};
  mockAdverts = [];
  mockPermitted = true;
  clearStaged();
});
afterEach(() => closeBluetoothLinks());

describe('finding the device', () => {
  it('matches EV, a model code, an underscore and the last four digits of the IMEI', () => {
    expect(lastFour(IMEI)).toBe('0099');
    expect(nameMatches('EV05_0099', IMEI)).toBe(true);
    expect(nameMatches('EV07B_0099', IMEI)).toBe(true);
    expect(nameMatches('EV07B-0099', IMEI)).toBe(true);
    // Names the phone really hears: a hyphen inside the model code.
    expect(nameMatches('EV-06A_0099', IMEI)).toBe(true);
    expect(nameMatches('EV07BA_0099', IMEI)).toBe(true);
    expect(nameMatches('EV-06A_3576', '862771076833576')).toBe(true);
    expect(nameMatches('EV-06A_3576', IMEI)).toBe(false);
    expect(nameMatches('ev05_0099', IMEI)).toBe(true);
    expect(nameMatches('EV05_0097', IMEI)).toBe(false);
    expect(nameMatches('Galaxy_0099', IMEI)).toBe(false);
    expect(nameMatches(undefined, IMEI)).toBe(false);
    expect(nameMatches('EV05_0099', '12')).toBe(false);
  });
});

describe('sending a setting over Bluetooth', () => {
  it('writes the same bytes the server would, reads them back, and keeps the connection for the next setting', async () => {
    mockDevices.AA = device({ first: { 0x56: [0x13], 0x54: [0, 0] } });
    listed('AA', 'EV05_0099');
    expect(await sendOverBluetooth(IMEI, 'set_fall', { on: true, sens: 5, call: true })).toBe('ok');
    expect(mockDevices.AA!.first[0x56]).toEqual([0xd5]);
    expect(await sendOverBluetooth(IMEI, 'set_overspeed', { on: true, kmh: 80 })).toBe('ok');
    expect(mockWrites).toEqual([{ key: 0x56, value: [0xd5] }, { key: 0x54, value: [0x50, 0x80] }]);
    expect(mockOpened).toEqual(['AA']);
    closeBluetoothLinks();
    expect(mockClosed).toEqual(['AA']);
  });

  it('writes nothing to a device that is not this one, even when the name matches', async () => {
    mockDevices.AA = device({ imei: '861111111110099' });
    mockDevices.BB = device();
    listed('AA', 'EV05_0099');
    // A neighbour's watch with the same last four digits is skipped; the right one, further away, is used.
    mockAdverts[0]!.rssi = -40;
    listed('BB', 'EV05_0099');
    expect(await sendOverBluetooth(IMEI, 'set_fall', { on: false, sens: 5, call: false })).toBe('ok');
    expect(mockOpened).toEqual(['AA', 'BB']);
    expect(mockDevices.AA!.first[0x56]).toEqual([0x13]);
    expect(mockDevices.BB!.first[0x56]).toEqual([0x15]);
    expect(mockClosed).toContain('AA');
  });

  it('says so when only another device is nearby', async () => {
    mockDevices.AA = device({ imei: '861111111110099' });
    listed('AA', 'EV05_0099');
    await expect(sendOverBluetooth(IMEI, 'set_fall', { on: true, sens: 5, call: true })).rejects.toMatchObject({ reason: 'wrong_device' });
    expect(mockWrites).toEqual([]);
  });

  it('says so when nothing with that name is nearby', async () => {
    mockDevices.AA = device();
    listed('AA', 'EV05_0097');
    await expect(sendOverBluetooth(IMEI, 'set_fall', { on: true, sens: 5, call: true })).rejects.toMatchObject({ reason: 'not_found' });
    expect(mockOpened).toEqual([]);
  });

  it('does not scan without the permission', async () => {
    mockPermitted = false;
    await expect(sendOverBluetooth(IMEI, 'set_fall', { on: true, sens: 5, call: true })).rejects.toMatchObject({ reason: 'denied' });
  });

  it('reports a refusal and a value the device did not keep as different outcomes', async () => {
    mockDevices.AA = device({ refuse: true });
    listed('AA', 'EV05_0099');
    await expect(sendOverBluetooth(IMEI, 'set_fall', { on: true, sens: 5, call: true })).rejects.toMatchObject({ reason: 'refused' });
    closeBluetoothLinks();
    mockDevices.AA = device({ ignoreWrites: true });
    await expect(sendOverBluetooth(IMEI, 'set_fall', { on: true, sens: 5, call: true })).rejects.toMatchObject({ reason: 'mismatch' });
  });

  it('does not write a setting the device never reported, and refuses ones with no Bluetooth form', async () => {
    mockDevices.AA = device({ first: {} });
    listed('AA', 'EV05_0099');
    await expect(sendOverBluetooth(IMEI, 'set_fall', { on: true, sens: 5, call: true })).rejects.toMatchObject({ reason: 'unread' });
    await expect(sendOverBluetooth(IMEI, 'set_install_height', { meters: 3 })).rejects.toBeInstanceOf(BluetoothError);
    expect(mockWrites).toEqual([]);
  });

  it('changes a contact on a device that keeps its contacts in key 0x30, and shows the removal when the slot is empty', async () => {
    mockDevices.AA = device({ first: {}, records: { 0x30: [[0x00, ...ascii('0900')], [0x01, ...ascii('0911')]] } });
    listed('AA', 'EV05_0099');
    expect(await sendOverBluetooth(IMEI, 'clear_contact', { slot: 1 })).toBe('ok');
    expect(mockDevices.AA!.records[0x30]).toEqual([[0x01, ...ascii('0911')]]);
    expect(await sendOverBluetooth(IMEI, 'set_contact', { slot: 3, number: '0933', call: true, sms: false })).toBe('ok');
    expect(mockDevices.AA!.records[0x30]).toContainEqual([0x02 | 0x20 | 0x80, ...ascii('0933')]);
  });
});

describe('the Bluetooth switch', () => {
  it('is kept per device', () => {
    expect(isBluetoothMode('d1')).toBe(false);
    setBluetoothMode('d1', true);
    expect(isBluetoothMode('d1')).toBe(true);
    expect(isBluetoothMode('d2')).toBe(false);
    setBluetoothMode('d1', false);
    expect(isBluetoothMode('d1')).toBe(false);
  });
});

describe('sending what the server could not confirm', () => {
  const asked = (key: string, command: string, args: unknown): StagedItem => ({ key, device: IMEI, value: 1, original: 0, command, args, run: async () => 'queued' });
  const api = (online: boolean) => {
    const command = jest.fn(async () => ({ sent: true, queued: false, after_event: null }));
    return { api: { devices: async () => [{ id: IMEI, online }], settings: async () => ({ ts: 't1' }), command } as unknown as ApiClient, command };
  };

  it('sends each one, clears the ones that went, and asks an online device to report its settings', async () => {
    mockDevices.AA = device({ first: { 0x56: [0x13], 0x54: [0, 0] } });
    listed('AA', 'EV05_0099');
    const a = asked(`${IMEI}:set_fall`, 'set_fall', { on: true, sens: 5, call: true });
    stage(a);
    const { api: client, command } = api(true);
    const r = await sendStagedOverBluetooth(client, IMEI, [a, asked(`${IMEI}:set_overspeed`, 'set_overspeed', { on: true, kmh: 80 })]);
    expect(r).toEqual({ sent: 2, failed: 0, reason: null });
    expect(stagedFor(IMEI)).toHaveLength(0);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(command).toHaveBeenCalledWith(IMEI, 'config_read', {});
  });

  it('stops at once when the device cannot be reached, instead of scanning again for each setting', async () => {
    const items = [asked('a', 'set_fall', { on: true, sens: 5, call: true }), asked('b', 'set_overspeed', { on: true, kmh: 80 })];
    const { api: client } = api(true);
    const r = await sendStagedOverBluetooth(client, IMEI, items);
    expect(r).toEqual({ sent: 0, failed: 2, reason: 'not_found' });
  });

  it('does not queue a read request for an offline device', async () => {
    const { api: client, command } = api(false);
    await nudgeServerRead(client, 'offline-device', 1_000_000);
    expect(command).not.toHaveBeenCalled();
  });
});
