import { Platform } from 'react-native';

import { ready, type Ble } from '../session';

describe('ready()', () => {
  const originalOS = Platform.OS;

  afterEach(() => {
    Platform.OS = originalOS;
    jest.useRealTimers();
  });

  it('waits for CoreBluetooth state to settle on iOS when initial state is unknown', async () => {
    Platform.OS = 'ios';
    const holder: { emit: ((e: { state: string }) => void) | null } = { emit: null };
    const remove = jest.fn();
    const ble = {
      start: jest.fn(async () => undefined),
      checkState: jest.fn(async () => 'unknown'),
      onDidUpdateState: jest.fn((cb: (e: { state: string }) => void) => {
        holder.emit = cb;
        return { remove };
      }),
    } as unknown as Ble;

    const promise = ready(ble);
    await Promise.resolve();
    await Promise.resolve();
    holder.emit?.({ state: 'on' });

    await expect(promise).resolves.toBe(true);
    expect(remove).toHaveBeenCalled();
  });

  it('returns false on iOS when Bluetooth settles to off', async () => {
    Platform.OS = 'ios';
    const holder: { emit: ((e: { state: string }) => void) | null } = { emit: null };
    const ble = {
      start: jest.fn(async () => undefined),
      checkState: jest.fn(async () => 'resetting'),
      onDidUpdateState: jest.fn((cb: (e: { state: string }) => void) => {
        holder.emit = cb;
        return { remove: jest.fn() };
      }),
    } as unknown as Ble;

    const promise = ready(ble);
    await Promise.resolve();
    await Promise.resolve();
    holder.emit?.({ state: 'off' });

    await expect(promise).resolves.toBe(false);
  });
});
