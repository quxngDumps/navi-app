// NaviCare Smart without rendering: variant, the MD3 palette's accessibility, formatting, the forms' commands, the settings
// registry and the synthetic fleet.
import { devicesSchema, positionsSchema, settingsSchema, type EviewSettings } from '@/api/schemas';
import { initialSmartData, SMART_IDS } from '@/api/fake/smartFixtures';
import { getFeaturePolicy } from '@/config/featurePolicy';
import { getProductVariant, isSafetyVariant, isSmartVariant, setTestProductVariant } from '@/config/variant';
import { from12h, fmtDate, fmtLatLon, fmtTime, repeatLabel, signalQuality, signalType, to12h, utcLabel, type ST } from '@/smart/format';
import { FORMS, type Values } from '@/smart/forms';
import { isSmartDevice } from '@/smart/hooks';
import { M3_DARK, M3_LIGHT, SHAPE, TYPE } from '@/smart/m3';
import { TILES, tileByKey, tilesFor, tilesIn } from '@/smart/tiles';

afterEach(() => setTestProductVariant(null));

describe('variant', () => {
  it('is its own product, not care and not safety', () => {
    setTestProductVariant('smart');
    expect(getProductVariant()).toBe('smart');
    expect(isSmartVariant()).toBe(true);
    expect(isSafetyVariant()).toBe(false);
    setTestProductVariant(null);
    expect(isSmartVariant()).toBe(false);
  });
  it('shows the alarms the vendor app has as standard and none of the care reminders', () => {
    setTestProductVariant('smart');
    expect(getFeaturePolicy()).toMatchObject({ showOverspeedAlert: true, showTiltManDown: true, promoteNoMotionManDown: true, showReminders: false, showVitalsMeasurements: false });
  });
});

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe.each([['light', M3_LIGHT], ['dark', M3_DARK]] as const)('MD3 colour roles (%s)', (_n, c) => {
  it('pairs every container with a readable on-colour (AA 4.5:1)', () => {
    for (const [fg, bg] of [
      [c.onPrimary, c.primary], [c.onPrimaryContainer, c.primaryContainer], [c.onSecondary, c.secondary], [c.onSecondaryContainer, c.secondaryContainer],
      [c.onError, c.error], [c.onErrorContainer, c.errorContainer], [c.onSurface, c.surface], [c.onSurface, c.surfaceContainerLow],
      [c.onSurfaceVariant, c.surfaceContainerLow], [c.onSurfaceVariant, c.surface], [c.primary, c.surface], [c.primary, c.surfaceContainerLow], [c.error, c.surfaceContainerLow], [c.positive, c.surface],
      [c.inverseOnSurface, c.inverseSurface],
    ] as const) expect([fg, bg, contrast(fg, bg) >= 4.5]).toEqual([fg, bg, true]);
  });
});

it('uses NaviCare\'s type and shape scales', () => {
  expect(TYPE.bodyLarge).toMatchObject({ fontSize: 16, lineHeight: 24 });
  expect(TYPE.labelLarge).toMatchObject({ fontSize: 14, lineHeight: 20 });
  expect(TYPE.titleLarge).toMatchObject({ fontSize: 20, lineHeight: 28 });
  expect([SHAPE.sm, SHAPE.md, SHAPE.lg, SHAPE.xl]).toEqual([8, 14, 20, 28]);
});

describe('formatting', () => {
  const t: ST = (key, vars) => (vars ? `${key}${JSON.stringify(vars)}` : key);
  it('names how a position was worked out', () => {
    expect(signalType(t, { source: 'gps', provider: null })).toBe('sm_sig_gps');
    expect(signalType(t, { source: 'lbs', provider: 'here' })).toBe('sm_sig_lbs');
    expect(signalType(t, { source: 'lbs', provider: 'beacon' })).toBe('sm_sig_beacon');
    expect(signalType(t, { source: 'lbs', provider: 'home-wifi' })).toBe('sm_sig_home');
    expect(signalType(t, null)).toBe('—');
  });
  it('turns the server\'s 0–100 signal back into the vendor\'s 0–31', () => {
    expect(signalQuality(87)).toBe('27');
    expect(signalQuality(100)).toBe('31');
    expect(signalQuality(null)).toBe('—');
  });
  it('writes UTC offsets in 15-minute steps', () => {
    expect(utcLabel(420)).toBe('UTC+07:00');
    expect(utcLabel(-210)).toBe('UTC−03:30');
    expect(utcLabel(345)).toBe('UTC+05:45');
  });
  it('converts between 24-hour times and the 12-hour wheels', () => {
    expect(to12h('00:00')).toEqual({ hour: 12, minute: 0, pm: false });
    expect(to12h('12:30')).toEqual({ hour: 12, minute: 30, pm: true });
    expect(to12h('22:05')).toEqual({ hour: 10, minute: 5, pm: true });
    for (const hhmm of ['00:00', '06:15', '12:00', '13:45', '23:59']) {
      const p = to12h(hhmm);
      expect(from12h(p.hour, p.minute, p.pm)).toBe(hhmm);
    }
  });
  it('writes the repeat mask like the vendor: Never, Everyday or the days', () => {
    expect(repeatLabel(t, 0)).toBe('sm_rep_never');
    expect(repeatLabel(t, 127)).toBe('sm_rep_every');
    expect(repeatLabel(t, 0b0000101)).toBe('sm_day_mon,sm_day_wed');
  });
  it('shows device time in the phone\'s zone and the vendor\'s 7-decimal coordinates', () => {
    const ts = new Date(2026, 9, 14, 19, 59, 28).toISOString();
    expect(fmtDate(ts)).toBe('2026-10-14');
    expect(fmtTime(ts)).toBe('19:59:28');
    expect(fmtLatLon({ lat: 21.0577386, lon: 105.9003306 })).toBe('21.0577386,105.9003306');
    expect(fmtDate(null)).toBe('—');
  });
});

describe('fleet fixtures', () => {
  const data = initialSmartData(Date.UTC(2026, 10, 7));
  it('lists seven EView devices, a ReachFar watch and a room sensor, each with unique ID and name', () => {
    const devices = devicesSchema.parse(data.devices);
    expect(devices).toHaveLength(9);
    expect(devices.every(isSmartDevice)).toBe(true);
    expect(new Set(devices.map(d => d.id)).size).toBe(9);
    expect(devices.map(d => d.protocol).filter(p => p === 'eview')).toHaveLength(7);
    expect(Object.keys(data.eview).sort()).toEqual(Object.values(SMART_IDS).filter(id => id !== SMART_IDS.mai && id !== SMART_IDS.room).sort());
  });
  it('a ReachFar watch and a room sensor get their own tile sets', () => {
    expect(tilesFor('general', 'reachfar').map(x => x.key)).toEqual(['contacts', 'fall', 'find']);
    expect(tilesFor('more', 'reachfar')).toEqual([]);
    expect(tilesFor('general', 'radar')).toEqual([]);
    expect(tilesFor('more', 'eview').length).toBeGreaterThan(5);
  });
  it('covers online, offline, low battery, no position and never-read devices', () => {
    const by = (id: string) => devicesSchema.parse(data.devices).find(d => d.id === id)!;
    expect(by(SMART_IDS.kim)).toMatchObject({ online: true, battery: 90 });
    expect(by(SMART_IDS.tay).online).toBe(false);
    expect(by(SMART_IDS.long).battery).toBeLessThanOrEqual(20);
    expect(by(SMART_IDS.thanh).position).toBeNull();
    expect(data.eview[SMART_IDS.thanh]!.ts).toBeNull();
    expect(data.eview[SMART_IDS.ba]!.queue).toHaveLength(1);
  });
  it('has a parseable trail and only placeholder phone numbers', () => {
    expect(positionsSchema.parse(data.positions.filter(p => p.device === SMART_IDS.kim)).length).toBeGreaterThan(100);
    for (const ev of Object.values(data.eview)) for (const c of (ev.settings.contacts as { number: string }[] | undefined) ?? []) expect(c.number).toMatch(/^$|^09000000\d\d$/);
  });
});

describe('settings registry', () => {
  it('has the 30 vendor tiles in three sections, with Internet Settings dimmed on purpose', () => {
    expect(TILES).toHaveLength(30);
    expect(new Set(TILES.map(x => x.key)).size).toBe(30);
    expect([tilesIn('general').length, tilesIn('more').length, tilesIn('advanced').length]).toEqual([15, 9, 6]);
    expect(tileByKey('internet')!.state).toBe('soon');
  });
  it('gives every working tile a screen, and dimmed tiles none', () => {
    const special = new Set(['contacts', 'find', 'deviceInfo', 'motion', 'alarmClock', 'dnd']);
    for (const tile of TILES) {
      const works = tile.state !== 'soon';
      expect([tile.key, works === (special.has(tile.key) || tile.key in FORMS)]).toEqual([tile.key, true]);
    }
  });
  it('dims what the server cannot do (no command for it today)', () => {
    for (const key of ['continueLocate', 'phoneSwitches', 'sos', 'beacon', 'homeWifi', 'spo2', 'heartRate', 'nameInSms', 'buttons', 'smsPassword', 'medicalId', 'internet', 'clearGps', 'reboot', 'shutdown']) expect(tileByKey(key)!.state).toBe('soon');
  });
});

describe('forms turn edits into the server commands', () => {
  const data = initialSmartData(Date.UTC(2026, 10, 7));
  const settingsOf = (id: string): EviewSettings =>
    settingsSchema.parse({ protocol: 'eview', ts: data.eview[id]!.ts, online: true, settings: data.eview[id]!.settings, queue: [], queue_done: [] }).settings;
  const kim = settingsOf(SMART_IDS.kim);
  const tay = settingsOf(SMART_IDS.tay);
  const read = (k: string, s = kim): Values => FORMS[k]!.read(s);
  const cmds = (k: string, edit: Values, s = kim) => {
    const spec = FORMS[k]!;
    const initial = spec.read(s);
    return spec.commands({ ...initial, ...edit }, initial, s);
  };

  it('fall: sensitivity, dial and alarm go in one set_fall', () => {
    expect(read('fall')).toEqual({ sens: 5, call: true, on: true });
    expect(cmds('fall', { sens: 7, on: false })).toEqual([['set_fall', { on: false, sens: 7, call: true }]]);
  });
  it('low battery: power on/off and voice bits only for a device that reports them; the voice threshold row is drawn disabled', () => {
    expect(cmds('lowBattery', { level: 30 })).toEqual([['set_low_battery', { on: true, level: 30, alert_on: true, alert_off: true, voice: true }]]);
    expect(cmds('lowBattery', { level: 30 }, tay)).toEqual([['set_low_battery', { on: true, level: 30 }]]);
    const fields = FORMS.lowBattery!.fields(tay, read('lowBattery', tay));
    expect(fields.filter(f => 'disabled' in f && f.disabled).map(f => f.id)).toEqual(['alert_on', 'alert_off', 'voice_thr', 'voice']);
  });
  it('motion and no-motion are separate forms; no-motion shows seconds and sends minutes', () => {
    expect(cmds('motionAlarm', { cooldown: 120, active: 3 })).toEqual([['set_motion', { on: false, dial: false, active_s: 3, cooldown_s: 120 }]]);
    expect(read('noMotionAlarm')).toEqual({ seconds: 1800, call: false, on: false });
    expect(cmds('noMotionAlarm', { seconds: 600, on: true })).toEqual([['set_no_motion', { on: true, minutes: 10, call: false }]]);
  });
  it('time zone, volume, overspeed and heartbeat', () => {
    expect(cmds('timezone', { minutes: 480 })).toEqual([['set_timezone', { minutes: 480 }]]);
    expect(cmds('volume', { ring: 50 })).toEqual([['set_volume', { ring: 50, speaker: 80, mic: 12 }]]);
    expect(FORMS.volume!.fields(kim, read('volume')).filter(f => 'disabled' in f && f.disabled).map(f => f.id)).toEqual(['voice']);
    expect(cmds('overspeed', { on: true, kmh: 100 })).toEqual([['set_overspeed', { on: true, kmh: 100 }]]);
    expect(cmds('heartbeat', { seconds: 1800 })).toEqual([['set_report', { heartbeat_on: true, heartbeat_s: 1800 }]]);
  });
  it('welfare: minutes in the form, seconds on the wire; off sends only the switch; the warning must end 2 minutes before the check', () => {
    expect(read('welfare')).toMatchObject({ on: true, minutes: 60, warning: 300, call: true });
    expect(cmds('welfare', { on: false })).toEqual([['set_welfare', { on: false }]]);
    expect(cmds('welfare', { minutes: 120 })).toEqual([['set_welfare', { on: true, interval_s: 7200, warning_s: 300, call: true }]]);
    expect(FORMS.welfare!.validate!({ on: true, minutes: 10, warning: 600, call: true }, kim)).toBe('sm_wf_invalid');
    expect(FORMS.welfare!.validate!({ on: true, minutes: 60, warning: 300, call: true }, kim)).toBeNull();
  });
  it('more function switch: the vendor\'s 14 rows, one without a server flag, and only changed flags are sent', () => {
    const fields = FORMS.switches!.fields(kim, read('switches'));
    expect(fields).toHaveLength(14);
    expect(fields.filter(f => 'disabled' in f && f.disabled).map(f => f.id)).toEqual(['sm_sw_beacon']);
    expect(cmds('switches', { sm_sw_led: false, sm_sw_agps: false })).toEqual([['set_switches', { led: false, agps: false }]]);
    expect(cmds('switches', {})).toEqual([]);
  });
  it('working mode: modes 1 and 6 on top, the other four in their own card with their own intervals, only real changes sent, 4 and 5 refused by the server', () => {
    const fields = (mode: number) => FORMS.workingMode!.fields(kim, { ...read('workingMode'), mode });
    const ids = (mode: number) => fields(mode).map(f => `${f.kind}:${f.id}`);
    expect(ids(1)).toEqual(['presets:mode', 'note:note', 'modes:mode']);
    expect(ids(6)).toEqual(['presets:mode', 'stepper:moving', 'stepper:still', 'note:note', 'modes:mode']);
    // Modes 2 and 3 keep their intervals inside their own card, not at the top.
    expect(ids(2)).toEqual(['presets:mode', 'modes:mode']);
    expect(ids(3)).toEqual(['presets:mode', 'modes:mode']);
    expect(ids(4)).toEqual(['presets:mode', 'modes:mode']);
    const recommended = fields(1).find(f => f.kind === 'presets');
    expect(recommended && recommended.kind === 'presets' ? recommended.options.map(o => o.value) : null).toEqual([1, 6]);
    const others = fields(1).find(f => f.kind === 'modes');
    expect(others && others.kind === 'modes' ? others.options.map(o => [o.value, o.note, !!o.disabled]) : null).toEqual([
      [2, 'sm_wm_n2', false], [3, 'sm_wm_n3', false], [4, 'sm_wm_n4', true], [5, 'sm_wm_n5', true],
    ]);
    expect(others && others.kind === 'modes' ? others.options.map(o => [o.value, (o.fields ?? []).map(f => f.id)]) : null).toEqual([
      [2, ['moving', 'still']], [3, ['moving']], [4, []], [5, []],
    ]);
    expect(cmds('workingMode', {})).toEqual([]);
    expect(cmds('workingMode', { mode: 3 })).toEqual([['set_mode', { mode: 3 }]]);
    expect(cmds('workingMode', { mode: 2, moving: 120, still: 900 })).toEqual([['set_mode', { mode: 2 }], ['set_report', { moving_s: 120, still_s: 900 }]]);
    expect(FORMS.workingMode!.validate!({ mode: 4, moving: 180, still: 600 }, kim)).toBe('sm_wm_unsupported');
    expect(FORMS.workingMode!.validate!({ mode: 2, moving: 900, still: 300 }, kim)).toBe('sm_wm_invalid');
    expect(FORMS.workingMode!.validate!({ mode: 1, moving: 900, still: 300 }, kim)).toBeNull();
  });
  it('every form needs a settings group the device may report, so a missing one shows an explanation', () => {
    for (const [k, spec] of Object.entries(FORMS)) expect([k, spec.needs.length > 0, spec.names.length > 0]).toEqual([k, true, true]);
  });
});
