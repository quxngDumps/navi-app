import type { EviewSettings } from '@/api/schemas';

import type { T } from './format';
import { fallPreset } from './presets';

/** What a supervisor wants to see without opening a form: the current fall, inactivity and contact settings. */
export function protectionValues(t: T, s: Partial<EviewSettings> | undefined) {
  if (!s) return null;
  const contacts = s.contacts ? s.contacts.filter(x => x.number).length : null;
  return {
    fall: s.fall ? (s.fall.on ? t('safety_val_fall_on', { n: s.fall.sens ?? '?' }) : t('safety_val_fall_off')) : null,
    still: s.no_motion ? (s.no_motion.on ? t('safety_val_still_on', { n: s.no_motion.minutes ?? '?' }) : t('safety_val_still_off')) : null,
    contacts: contacts === null ? null : contacts ? t('safety_val_contacts', { n: contacts }) : t('safety_val_contacts_none'),
  };
}

export type TileValue = { text: string; warn?: boolean };

/** "nhạy trung bình", not a level number: the preset's own name, or "tùy chỉnh" when the sensitivity is not one of them. */
const fallLevel = (t: T, sens: number | null | undefined) => {
  const preset = fallPreset(sens ?? null);
  return (preset ? t(`fall_preset_${preset}`) : t('setting_custom', { n: sens ?? '?' })).toLocaleLowerCase();
};

const SHOWN_SWITCHES = [
  'wifi_loc',
  'home_wifi',
  'home_beacon',
  'cell_loc',
  'ble_loc',
  'ble_stay',
  'led',
  'voice',
  'vibration',
  'sos_speaker',
  'side_speaker',
  'agps',
  'ble_always',
] as const;

/** One short current value per settings tile, so a supervisor can audit a worker without opening each form. */
export function tileValues(t: T, s: Partial<EviewSettings> | undefined): Record<string, TileValue | undefined> {
  if (!s) return {};
  const on = t('dev_on');
  const off = t('dev_off');
  const min = (sec: number | null | undefined) => (sec == null ? '?' : String(Math.round(sec / 60)));
  const v = protectionValues(t, s);
  // A switch that is off is just off, in the plain colour like every other setting. Only missing contacts (nobody to call) is flagged.
  return {
    fall: s.fall ? (s.fall.on ? { text: `${on}, ${fallLevel(t, s.fall.sens)}` } : { text: off }) : undefined,
    contacts: v?.contacts == null ? undefined : { text: v.contacts, warn: !s.contacts?.some(x => x.number) },
    no_motion: s.no_motion ? (s.no_motion.on ? { text: `${on}, ${s.no_motion.minutes ?? '?'} ${t('unit_min')}` } : { text: off }) : undefined,
    tilt: s.tilt ? (s.tilt.on ? { text: `${on}, ${s.tilt.angle ?? '?'}°` } : { text: off }) : undefined,
    welfare: s.welfare ? (s.welfare.on ? { text: `${on}, ${min(s.welfare.interval_s)} ${t('unit_min')}` } : { text: off }) : undefined,
    power: s.low_battery ? (s.low_battery.on ? { text: `${on}, ${s.low_battery.level ?? '?'}%` } : { text: off }) : undefined,
    report: s.report ? { text: `${min(s.report.moving_s)} ${t('unit_min')}` } : undefined,
    overspeed: s.overspeed ? (s.overspeed.on ? { text: `${on}, ${s.overspeed.kmh ?? '?'} km/h` } : { text: off }) : undefined,
    volume: s.volume?.ring != null ? { text: t('val_volume', { n: s.volume.ring }) } : undefined,
    // Only the switches its screen lists (the device reports more flags than the screen shows).
    switches: s.switches ? { text: t('val_switches_on', { n: SHOWN_SWITCHES.filter(key => s.switches?.[key] === true).length }) } : undefined,
    dnd: s.dnd ? (s.dnd.on ? { text: `${s.dnd.start ?? '?'} - ${s.dnd.end ?? '?'}` } : { text: off }) : undefined,
  };
}
