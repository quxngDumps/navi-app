import type { EviewSettings } from '@/api/schemas';

import { tileValues } from '../protectionValues';

const t = (key: string, v?: Record<string, string | number>) => `${key}:${JSON.stringify(v ?? {})}`;

describe('the hardware switches tile', () => {
  it('counts only the switches its screen lists, not every flag the device reports', () => {
    const switches = { led: true, vibration: true, voice: false, sos_speaker: true, agps: true, cell_loc: true, wifi_loc: true, ble_loc: true, home_beacon: true, home_wifi: true, ble_stay: true, ble_always: true, activity: true, steps: true, auto_update: true } as unknown as EviewSettings['switches'];
    expect(tileValues(t, { switches })['switches']?.text).toBe('val_switches_on:{"n":11}');
  });
});
