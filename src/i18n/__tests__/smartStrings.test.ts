import { FORMS } from '@/smart/forms';
import { TILES } from '@/smart/tiles';

import { SMART_STRINGS_EN, SMART_STRINGS_VI } from '../smartStrings';

const sorted = (o: object) => Object.keys(o).sort();
const has = (key: string) => key in SMART_STRINGS_VI && key in SMART_STRINGS_EN;

it('Vietnamese and English define the same Smart keys', () => {
  expect(sorted(SMART_STRINGS_VI)).toEqual(sorted(SMART_STRINGS_EN));
});

it('has no empty Smart string', () => {
  for (const o of [SMART_STRINGS_VI, SMART_STRINGS_EN]) for (const [k, v] of Object.entries(o)) expect([k, v.trim()]).not.toEqual([k, '']);
});

it('has a title for every settings tile', () => {
  for (const tile of TILES) expect([tile.key, has(`sm_tile_${tile.key}`)]).toEqual([tile.key, true]);
});

it('has every label and note the forms refer to, in every working mode', () => {
  const keys = new Set<string>();
  const all = {
    fall: {}, no_motion: {}, motion: {}, power: {}, report: {}, volume: {}, dnd: {}, timezone: {}, switches: { led: true },
    welfare: { warning_s: 300, call: true }, low_battery: {}, overspeed: {},
  } as never;
  for (const spec of Object.values(FORMS)) {
    for (const mode of [1, 2, 3, 4, 5, 6]) for (const f of spec.fields(all, { mode })) keys.add(f.label);
  }
  expect([...keys].filter(k => !has(k))).toEqual([]);
});

it('has the messages, roles and days the screens build', () => {
  for (const k of ['sm_wf_invalid', 'sm_wm_invalid', 'sm_wm_unsupported', 'sm_nothing', 'sm_role_admin', 'sm_role_operator', 'sm_role_manager', 'sm_role_observer', 'sm_zone_empty', 'sm_zone_save', 'sm_health', 'sm_health_empty', 'sm_profile', 'sm_profile_note', 'sm_history', 'sm_geofence', 'sm_alerts', 'sm_day_mon', 'sm_day_tue', 'sm_day_wed', 'sm_day_thu', 'sm_day_fri', 'sm_day_sat', 'sm_day_sun']) expect([k, has(k)]).toEqual([k, true]);
});

it('uses the agreed English wording on the hub, grid and forms', () => {
  expect(SMART_STRINGS_EN.sm_settings_help).toBe('Settings & Help');
  expect(SMART_STRINGS_EN.sm_f_sens).toBe('Sensitivity');
  expect(SMART_STRINGS_EN.sm_sw_ble_long).toBe('Enable BLE Long Connection');
  expect(SMART_STRINGS_EN.sm_tile_motion).toBe('Motion alarm');
  expect(SMART_STRINGS_EN.sm_lb_pon).toBe('Alarm While Device Power on');
});
