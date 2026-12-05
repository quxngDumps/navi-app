// Declarative forms for the settings that are plain rows (stepper, slider, switch). Each spec reads the device's reported
// settings into flat values and turns edits into the server commands that already exist (src/api/client.ts).
// Labels are i18n keys. Rows for something the vendor shows but the
// server cannot drive yet are drawn disabled, so the screen matches the vendor's.
import type { CommandArgs, CommandName } from '@/api/client';
import type { EviewSettings, EviewSwitches } from '@/api/schemas';

import { utcLabel } from './format';

export type Cmd = { [C in CommandName]: [C, CommandArgs[C]] }[CommandName];
export type Values = Record<string, number | boolean | string>;

type Common = { id: string; label: string; disabled?: boolean };
export type PresetOption = { label: string; value: number; range?: [number, number] };
export type Field =
  | (Common & { kind: 'switch' })
  | (Common & { kind: 'stepper'; min: number; max: number; step?: number; unit?: string; format?: (v: number) => string })
  | (Common & { kind: 'slider'; min: number; max: number; step?: number; format: (v: number) => string; ends?: [string, string]; caption?: string })
  | (Common & { kind: 'presets'; options: PresetOption[] })
  /** A titled card of choices, each with its own explanation, shown under the main card. */
  | { kind: 'modes'; id: string; label: string; options: ModeOption[] }
  | { kind: 'note'; id: string; label: string; tone?: 'error' };

/** i18n keys; `label` takes `{ n: value }`. A disabled option says why with `disabledNote`. `fields` are the option's own
 *  settings, shown inside the card under it while it is chosen. */
export type ModeOption = { value: number; label: string; note: string; disabled?: boolean; disabledNote?: string; fields?: Extract<Field, { kind: 'stepper' }>[] };

export type FormSpec = {
  needs: (keyof EviewSettings)[];
  /** Commands this form can send, to spot one of its own changes waiting in the device's offline queue. */
  names: CommandName[];
  fields: (s: EviewSettings, v: Values) => Field[];
  read: (s: EviewSettings) => Values;
  commands: (v: Values, initial: Values, s: EviewSettings) => Cmd[];
  /** An i18n key explaining why Save is off, or null. */
  validate?: (v: Values, s: EviewSettings) => string | null;
};

const num = (v: number | null | undefined, fallback: number) => v ?? fallback;
const percent = (v: number) => `${v}%`;
const plain = (v: number) => String(v);

/** The vendor's 14 switches, in its order. `flag: null` is a row the server has no flag for yet. */
const SWITCH_ROWS: { id: string; flag: keyof EviewSwitches | null }[] = [
  { id: 'sm_sw_wifi', flag: 'wifi_loc' },
  { id: 'sm_sw_home_wifi', flag: 'home_wifi' },
  { id: 'sm_sw_home_beacon', flag: 'home_beacon' },
  { id: 'sm_sw_lbs', flag: 'cell_loc' },
  { id: 'sm_sw_ble', flag: 'ble_loc' },
  { id: 'sm_sw_ble_long', flag: 'ble_stay' },
  { id: 'sm_sw_led', flag: 'led' },
  { id: 'sm_sw_beep', flag: 'voice' },
  { id: 'sm_sw_vibrator', flag: 'vibration' },
  { id: 'sm_sw_speaker_sos', flag: 'sos_speaker' },
  { id: 'sm_sw_speaker_side', flag: 'side_speaker' },
  { id: 'sm_sw_ble_always', flag: 'ble_always' },
];

export const WORKING_MODE_NOTES: Record<number, string> = { 1: 'sm_wm_n1', 2: 'sm_wm_n2', 3: 'sm_wm_n3', 4: 'sm_wm_n4', 5: 'sm_wm_n5', 6: 'sm_wm_n6' };
/** Modes 1 and 6 are recommended and sit on top; the other four are listed below with what each does. */
export const RECOMMENDED_MODES = [1, 6] as const;
export const OTHER_MODES = [2, 3, 4, 5] as const;
/** The server refuses modes 4 and 5 (they switch the radio off on a timer); Bluetooth can still set them. */
const SERVER_REFUSED_MODES = [4, 5];

export const FORMS: Record<string, FormSpec> = {
  fall: {
    needs: ['fall'],
    names: ['set_fall'],
    fields: () => [
      { kind: 'switch', id: 'on', label: 'sm_f_alarm' },
      { kind: 'switch', id: 'call', label: 'sm_f_dial' },
      {
        kind: 'presets',
        id: 'sens',
        label: 'sm_f_sens',
        options: [
          { label: 'sm_f_preset_low', value: 2, range: [1, 3] },
          { label: 'sm_f_preset_mid', value: 5, range: [4, 6] },
          { label: 'sm_f_preset_high', value: 8, range: [7, 9] },
        ],
      },
      { kind: 'slider', id: 'sens', label: 'sm_f_sens', caption: 'sm_f_sens_fine', min: 1, max: 9, format: plain },
      { kind: 'note', id: 'sens_note', label: 'sm_f_sens_note' },
    ],
    read: s => ({ sens: num(s.fall?.sens, 5), call: !!s.fall?.call, on: !!s.fall?.on }),
    commands: v => [['set_fall', { on: !!v.on, sens: Number(v.sens), call: !!v.call }]],
  },

  lowBattery: {
    needs: ['low_battery'],
    names: ['set_low_battery'],
    fields: s => [
      { kind: 'switch', id: 'alert_on', label: 'sm_lb_pon', disabled: !s.power },
      { kind: 'switch', id: 'alert_off', label: 'sm_lb_poff', disabled: !s.power },
      { kind: 'slider', id: 'level', label: 'sm_lb_thr', min: 10, max: 50, format: percent },
      { kind: 'switch', id: 'on', label: 'sm_lb_alarm' },
      { kind: 'slider', id: 'voice_thr', label: 'sm_lb_vthr', min: 10, max: 50, format: percent, disabled: !s.power },
      { kind: 'switch', id: 'voice', label: 'sm_lb_voice', disabled: !s.power },
    ],
    read: s => ({
      on: !!s.low_battery?.on, level: num(s.low_battery?.level, 15), voice_thr: num(s.power?.voice_level, 20),
      alert_on: !!s.power?.alert_on, alert_off: !!s.power?.alert_off, voice: !!s.power?.voice,
    }),
    commands: (v, _i, s) => [['set_low_battery', {
      on: !!v.on, level: Number(v.level),
      ...(s.power ? {
        alert_on: !!v.alert_on,
        alert_off: !!v.alert_off,
        voice: !!v.voice,
        voice_level: Number(v.voice_thr),
      } : {}),
    }]],
  },

  motionAlarm: {
    needs: ['motion'],
    names: ['set_motion'],
    fields: () => [
      { kind: 'stepper', id: 'cooldown', label: 'sm_mo_static', min: 60, max: 36000, step: 10, unit: 'Sec' },
      { kind: 'stepper', id: 'active', label: 'sm_mo_move', min: 1, max: 60, unit: 'Sec' },
      { kind: 'switch', id: 'dial', label: 'sm_f_dial' },
      { kind: 'switch', id: 'on', label: 'sm_f_alarm' },
    ],
    read: s => ({ cooldown: num(s.motion?.cooldown_s, 120), active: num(s.motion?.active_s, 3), dial: !!s.motion?.dial, on: !!s.motion?.on }),
    commands: v => [['set_motion', { on: !!v.on, dial: !!v.dial, active_s: Number(v.active), cooldown_s: Number(v.cooldown) }]],
  },

  noMotionAlarm: {
    needs: ['no_motion'],
    names: ['set_no_motion'],
    fields: () => [
      { kind: 'stepper', id: 'seconds', label: 'sm_nm_time', min: 60, max: 36000, step: 60, unit: 'Sec' },
      { kind: 'switch', id: 'call', label: 'sm_f_dial' },
      { kind: 'switch', id: 'on', label: 'sm_f_alarm' },
    ],
    read: s => ({ seconds: num(s.no_motion?.minutes, 5) * 60, call: !!s.no_motion?.call, on: !!s.no_motion?.on }),
    commands: v => [['set_no_motion', { on: !!v.on, minutes: Math.round(Number(v.seconds) / 60), call: !!v.call }]],
  },

  timezone: {
    needs: ['timezone'],
    names: ['set_timezone'],
    fields: () => [{ kind: 'stepper', id: 'minutes', label: 'sm_tz', min: -720, max: 840, step: 15, format: utcLabel }],
    read: s => ({ minutes: num(s.timezone?.minutes, 0) }),
    commands: v => [['set_timezone', { minutes: Number(v.minutes) }]],
  },

  volume: {
    needs: ['volume'],
    names: ['set_volume'],
    fields: () => [
      { kind: 'slider', id: 'ring', label: 'sm_vol_ring', min: 0, max: 100, format: plain },
      { kind: 'slider', id: 'mic', label: 'sm_vol_mic', min: 0, max: 15, format: plain },
      { kind: 'slider', id: 'speaker', label: 'sm_vol_speaker', min: 0, max: 100, format: plain },
      { kind: 'slider', id: 'voice', label: 'sm_vol_voice', min: 0, max: 100, format: plain },
    ],
    read: s => ({
      ring: num(s.volume?.ring, 100),
      mic: num(s.volume?.mic, 15),
      speaker: num(s.volume?.speaker, 100),
      voice: num(s.volume?.voice, 100),
    }),
    commands: (v, i) => {
      const patch: { ring?: number; speaker?: number; mic?: number; voice?: number } = {};
      if (v.ring !== i.ring) patch.ring = Number(v.ring);
      if (v.speaker !== i.speaker) patch.speaker = Number(v.speaker);
      if (v.mic !== i.mic) patch.mic = Number(v.mic);
      if (v.voice !== i.voice) patch.voice = Number(v.voice);
      return Object.keys(patch).length ? [['set_volume', patch]] : [];
    },
  },

  sos: {
    needs: ['sos'],
    names: ['set_sos'],
    fields: () => [
      { kind: 'stepper', id: 'ring_s', label: 'sm_sos_ring', min: 1, max: 60, step: 5, unit: 'Sec' },
      { kind: 'stepper', id: 'talk_s', label: 'sm_sos_talk', min: 0, max: 3600, step: 30, unit: 'Sec' },
      { kind: 'stepper', id: 'cycles', label: 'sm_sos_cycles', min: 0, max: 10, step: 1 },
      { kind: 'stepper', id: 'interval_s', label: 'sm_sos_interval', min: 0, max: 600, step: 10, unit: 'Sec' },
    ],
    read: s => ({
      ring_s: num(s.sos?.ring_s, 30),
      talk_s: num(s.sos?.talk_s, 300),
      cycles: num(s.sos?.cycles, 3),
      interval_s: num(s.sos?.interval_s, 10),
    }),
    commands: (v, i) => {
      const patch: { talk_s?: number; ring_s?: number; cycles?: number; interval_s?: number } = {};
      if (v.ring_s !== i.ring_s) patch.ring_s = Number(v.ring_s);
      if (v.talk_s !== i.talk_s) patch.talk_s = Number(v.talk_s);
      if (v.cycles !== i.cycles) patch.cycles = Number(v.cycles);
      if (v.interval_s !== i.interval_s) patch.interval_s = Number(v.interval_s);
      return Object.keys(patch).length ? [['set_sos', patch]] : [];
    },
  },

  continueLocate: {
    needs: ['continue_locate'],
    names: ['set_continue_locate'],
    fields: () => [
      { kind: 'stepper', id: 'interval_s', label: 'sm_cl_interval', min: 10, max: 600, step: 10, unit: 'Sec' },
      { kind: 'stepper', id: 'duration_s', label: 'sm_cl_duration', min: 60, max: 1800, step: 60, unit: 'Sec' },
    ],
    read: s => ({
      interval_s: num(s.continue_locate?.interval_s, 30),
      duration_s: num(s.continue_locate?.duration_s, 300),
    }),
    commands: (v, i) => {
      const patch: { interval_s?: number; duration_s?: number } = {};
      if (v.interval_s !== i.interval_s) patch.interval_s = Number(v.interval_s);
      if (v.duration_s !== i.duration_s) patch.duration_s = Number(v.duration_s);
      return Object.keys(patch).length ? [['set_continue_locate', patch]] : [];
    },
  },

  phoneSwitches: {
    needs: ['phone_switches'],
    names: ['set_phone_switches'],
    fields: () => [
      { kind: 'switch', id: 'auto_answer', label: 'sm_ps_auto_answer' },
      { kind: 'stepper', id: 'rings', label: 'sm_ps_rings', min: 0, max: 10, step: 1 },
      { kind: 'switch', id: 'authorized_callers_only', label: 'sm_ps_auth_call' },
      { kind: 'switch', id: 'button_hangup', label: 'sm_ps_hangup' },
      { kind: 'switch', id: 'authorized_sms_only', label: 'sm_ps_auth_sms' },
    ],
    read: s => ({
      rings: num(s.phone_switches?.rings, 3),
      auto_answer: !!s.phone_switches?.auto_answer,
      authorized_callers_only: !!s.phone_switches?.authorized_callers_only,
      button_hangup: !!s.phone_switches?.button_hangup,
      authorized_sms_only: !!s.phone_switches?.authorized_sms_only,
    }),
    commands: (v, i) => {
      const patch: {
        rings?: number;
        auto_answer?: boolean;
        authorized_callers_only?: boolean;
        button_hangup?: boolean;
        authorized_sms_only?: boolean;
      } = {};
      if (v.rings !== i.rings) patch.rings = Number(v.rings);
      if (v.auto_answer !== i.auto_answer) patch.auto_answer = !!v.auto_answer;
      if (v.authorized_callers_only !== i.authorized_callers_only) patch.authorized_callers_only = !!v.authorized_callers_only;
      if (v.button_hangup !== i.button_hangup) patch.button_hangup = !!v.button_hangup;
      if (v.authorized_sms_only !== i.authorized_sms_only) patch.authorized_sms_only = !!v.authorized_sms_only;
      return Object.keys(patch).length ? [['set_phone_switches', patch]] : [];
    },
  },

  heartRate: {
    needs: ['heart_rate'],
    names: ['set_heart_rate'],
    fields: () => [
      { kind: 'switch', id: 'enabled', label: 'sm_f_alarm' },
      { kind: 'stepper', id: 'interval_s', label: 'sm_hr_interval', min: 60, max: 86400, step: 60, unit: 'Sec' },
    ],
    read: s => ({
      enabled: !!s.heart_rate?.enabled,
      interval_s: num(s.heart_rate?.interval_s, 600),
    }),
    commands: (v, i) => {
      const patch: { enabled?: boolean; interval_s?: number } = {};
      if (v.enabled !== i.enabled) patch.enabled = !!v.enabled;
      if (v.interval_s !== i.interval_s) patch.interval_s = Number(v.interval_s);
      return Object.keys(patch).length ? [['set_heart_rate', patch]] : [];
    },
  },

  spo2: {
    needs: ['spo2'],
    names: ['set_spo2'],
    fields: () => [
      { kind: 'switch', id: 'enabled', label: 'sm_f_alarm' },
      { kind: 'stepper', id: 'interval_s', label: 'sm_hr_interval', min: 60, max: 86400, step: 60, unit: 'Sec' },
    ],
    read: s => ({
      enabled: !!s.spo2?.enabled,
      interval_s: num(s.spo2?.interval_s, 600),
    }),
    commands: (v, i) => {
      const patch: { enabled?: boolean; interval_s?: number } = {};
      if (v.enabled !== i.enabled) patch.enabled = !!v.enabled;
      if (v.interval_s !== i.interval_s) patch.interval_s = Number(v.interval_s);
      return Object.keys(patch).length ? [['set_spo2', patch]] : [];
    },
  },

  welfare: {
    needs: ['welfare'],
    names: ['set_welfare'],
    fields: s => [
      { kind: 'switch', id: 'on', label: 'sm_wf_on' },
      { kind: 'stepper', id: 'minutes', label: 'sm_wf_interval', min: 10, max: 6000, step: 10, unit: 'Min' },
      ...(s.welfare?.warning_s !== undefined ? ([{ kind: 'stepper', id: 'warning', label: 'sm_wf_warning', min: 120, max: 600, step: 30, unit: 'Sec' }] satisfies Field[]) : []),
      ...(s.welfare?.call !== undefined ? ([{ kind: 'switch', id: 'call', label: 'sm_f_dial' }] satisfies Field[]) : []),
    ],
    read: s => ({
      on: !!s.welfare?.on,
      minutes: s.welfare?.interval_s && s.welfare.interval_s >= 600 ? Math.round(s.welfare.interval_s / 60) : 60,
      ...(s.welfare?.warning_s !== undefined ? { warning: num(s.welfare.warning_s, 300) } : {}),
      ...(s.welfare?.call !== undefined ? { call: !!s.welfare.call } : {}),
    }),
    commands: (v, _i, s) =>
      !v.on
        ? [['set_welfare', { on: false }]]
        : [['set_welfare', {
          on: true, interval_s: Number(v.minutes) * 60,
          ...(s.welfare?.warning_s !== undefined ? { warning_s: Number(v.warning) } : {}),
          ...(s.welfare?.call !== undefined ? { call: !!v.call } : {}),
        }]],
    // The device needs the warning to end at least two minutes before the next check.
    validate: v => (v.on && v.warning !== undefined && Number(v.minutes) * 60 - Number(v.warning) < 120 ? 'sm_wf_invalid' : null),
  },

  overspeed: {
    needs: ['overspeed'],
    names: ['set_overspeed'],
    fields: () => [
      { kind: 'slider', id: 'kmh', label: 'sm_os_when', min: 20, max: 400, format: v => `${v}km/h` },
      { kind: 'switch', id: 'on', label: 'sm_f_alarm' },
    ],
    read: s => ({ on: !!s.overspeed?.on, kmh: num(s.overspeed?.kmh, 80) }),
    commands: v => [['set_overspeed', { on: !!v.on, kmh: Number(v.kmh) }]],
  },

  heartbeat: {
    needs: ['report'],
    names: ['set_report'],
    fields: () => [
      { kind: 'stepper', id: 'seconds', label: 'sm_hb', min: 60, max: 86400, step: 10, unit: 'Sec' },
      { kind: 'switch', id: 'on', label: 'sm_hb_switch' },
    ],
    read: s => ({ seconds: num(s.report?.heartbeat_s, 600), on: !!s.report?.heartbeat_on }),
    commands: v => [['set_report', { heartbeat_on: !!v.on, heartbeat_s: Number(v.seconds) }]],
  },

  switches: {
    needs: ['switches'],
    names: ['set_switches'],
    fields: s => SWITCH_ROWS.map(r => ({ kind: 'switch', id: r.id, label: r.id, disabled: r.flag === null || s.switches?.[r.flag] === undefined })),
    read: s => Object.fromEntries(SWITCH_ROWS.map(r => [r.id, r.flag ? !!s.switches?.[r.flag] : false])),
    commands: (v, initial) => {
      const patch: Partial<Record<keyof EviewSwitches, boolean>> = {};
      for (const r of SWITCH_ROWS) if (r.flag && v[r.id] !== initial[r.id]) patch[r.flag] = !!v[r.id];
      return Object.keys(patch).length ? [['set_switches', patch]] : [];
    },
  },

  workingMode: {
    needs: ['report'],
    names: ['set_mode', 'set_report'],
    fields: (_s, v) => {
      const mode = Number(v.mode);
      const auto = { kind: 'stepper', id: 'moving', label: 'sm_wm_auto', min: 60, max: 86400, step: 10, unit: 'Sec' } as const;
      const lazy = { kind: 'stepper', id: 'still', label: 'sm_wm_lazy', min: 300, max: 86400, step: 10, unit: 'Sec' } as const;
      // Each other mode carries its own intervals inside its card; the top card holds only mode 6's.
      const own: Record<number, Extract<Field, { kind: 'stepper' }>[]> = { 2: [auto, lazy], 3: [auto] };
      const recommended = (RECOMMENDED_MODES as readonly number[]).includes(mode);
      return [
        {
          kind: 'presets',
          id: 'mode',
          label: 'sm_wm_recommended',
          options: [
            { label: 'sm_wm_mode1_label', value: 1 },
            { label: 'sm_wm_mode6_label', value: 6 },
          ],
        },
        ...(mode === 6 ? [auto, lazy] : []),
        // A recommended mode is explained here; the other modes carry their explanation in their own card.
        ...(recommended ? ([{ kind: 'note', id: 'note', label: WORKING_MODE_NOTES[mode] ?? 'sm_wm_n1' }] satisfies Field[]) : []),
        {
          kind: 'modes',
          id: 'mode',
          label: 'sm_wm_other',
          options: OTHER_MODES.map(n => ({
            value: n,
            label: 'sm_wm_mode_n',
            note: WORKING_MODE_NOTES[n]!,
            ...(own[n] ? { fields: own[n] } : {}),
            ...(SERVER_REFUSED_MODES.includes(n) ? { disabled: true, disabledNote: 'sm_wm_server_no' } : {}),
          })),
        },
      ];
    },
    read: s => ({ mode: num(s.report?.mode, 1), moving: num(s.report?.moving_s, 180), still: num(s.report?.still_s, 600) }),
    commands: (v, i) => {
      const mode = Number(v.mode);
      const out: Cmd[] = [];
      if (mode !== i.mode) out.push(['set_mode', { mode: mode as 1 | 2 | 3 | 6 }]);
      const patch = {
        ...((mode === 2 || mode === 3 || mode === 6) && v.moving !== i.moving ? { moving_s: Number(v.moving) } : {}),
        ...((mode === 2 || mode === 6) && v.still !== i.still ? { still_s: Number(v.still) } : {}),
      };
      if (Object.keys(patch).length) out.push(['set_report', patch]);
      return out;
    },
    // The vendor's still interval cannot be shorter than the moving one.
    validate: v => {
      const mode = Number(v.mode);
      if (SERVER_REFUSED_MODES.includes(mode)) return 'sm_wm_unsupported';
      return (mode === 2 || mode === 6) && Number(v.still) < Number(v.moving) ? 'sm_wm_invalid' : null;
    },
  },
};
