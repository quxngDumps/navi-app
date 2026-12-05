// Interactive Bluetooth editors for the More and Advanced section tiles (used in `smart-fake` only).
import { useState, type ReactNode } from 'react';
import { Alert, Modal, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { from12h, repeatLabel, to12h } from '@/smart/format';
import { OTHER_MODES, RECOMMENDED_MODES, WORKING_MODE_NOTES } from '@/smart/forms';
import { ChoiceRow, Group, InputRow, LinkText, ModeListCard, NoteText, OptionSheet, PresetFieldRow, Round, Row, SaveButton, SliderRow, StepperRow, StickyFooter, SwitchRow, T, Wheel } from '@/smart/kit';
import { SHAPE, useM3 } from '@/smart/m3';
import { notify } from '@/smart/save';
import { SmartIcon } from '@/smart/SmartIcon';

import {
  BLE_KEYS, BLE_SWITCH_DEFS, decodeAlarmClock, decodeAscii, decodeBatteryInfo, decodeButtonConfig, decodeDnd,
  decodeEnableSwitches, decodeMedicalIdConfig, decodeOverspeed, decodeSmsPassword, decodeSmsPrefixConfig,
  decodeTimeIntervals, decodeWorkingMode, encodeAlarmClock, encodeAsciiConfig, encodeButtonConfig, encodeDnd,
  encodeEnableSwitches, encodeMedicalIdConfig, encodeOverspeed, encodeSmsPassword, encodeSmsPrefixConfig,
  encodeTimeIntervals, encodeWorkingMode, formatMac, formatRunTime,
  type BleAlarmClock, type BleButton,
} from './codecs';
import { describeValue, firmwareVersion, INFO_KEYS, moduleNumber, systemRequest } from './frame';
import type { Link } from './LinkContext';
import type { Tell, TellCmd } from './BleEditors';

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
const MERIDIEM = ['AM', 'PM'];
const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

function TimeWheels({ hour, minute, pm, onChange, label }: { hour: number; minute: number; pm: boolean; onChange: (h: number, m: number, pm: boolean) => void; label: string }) {
  const { t } = useTranslation();
  const { c } = useM3();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      <Wheel label={`${label} ${t('sm_hour')}`} values={HOURS} index={hour - 1} onChange={i => onChange(i + 1, minute, pm)} itemHeight={44} />
      <T variant="headlineSmall" color={c.onSurface}>:</T>
      <Wheel label={`${label} ${t('sm_minute')}`} values={MINUTES} index={minute} onChange={i => onChange(hour, i, pm)} itemHeight={44} />
      <Wheel label={`${label} AM/PM`} values={MERIDIEM} index={pm ? 1 : 0} onChange={i => onChange(hour, minute, i === 1)} itemHeight={44} loop={false} />
    </View>
  );
}

function RepeatSheet({ visible, mask, onChange, onClose }: { visible: boolean; mask: number; onChange: (m: number) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.32)', justifyContent: 'flex-end' }} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('sm_done')}>
        <View accessibilityViewIsModal style={{ backgroundColor: c.surfaceContainerLow, borderTopLeftRadius: SHAPE.xl, borderTopRightRadius: SHAPE.xl, paddingBottom: insets.bottom + 8, overflow: 'hidden' }}>
          <View style={{ alignSelf: 'center', width: 32, height: 4, borderRadius: 2, backgroundColor: c.onSurfaceVariant, opacity: 0.4, marginVertical: 12 }} />
          {DAY_KEYS.map((d, i) => {
            const on = !!(mask & (1 << i));
            return (
              <Pressable key={d} onPress={() => onChange(on ? mask & ~(1 << i) : mask | (1 << i))} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={t(`sm_day_${d}`)}>
                <View style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24 }}>
                  <T variant="bodyLarge" style={{ flex: 1 }}>{t(`sm_day_${d}`)}</T>
                  {on ? <SmartIcon name="check" size={24} color={c.primary} /> : null}
                </View>
              </Pressable>
            );
          })}
          <View style={{ padding: 16 }}><SaveButton label={t('sm_done')} onPress={onClose} /></View>
        </View>
      </Pressable>
    </Modal>
  );
}

// ---------- 14. Working Mode (0x0A + 0x44, all 6 modes supported!) ----------

export function BleWorkingModeCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const wmInit = decodeWorkingMode(link.values[BLE_KEYS.workingMode]);
  const tiInit = decodeTimeIntervals(link.values[BLE_KEYS.timeIntervals]);
  const [mode, setMode] = useState(wmInit?.mode ?? 1);
  const [workTime, setWorkTime] = useState(Math.max(600, wmInit?.workTime || 3600));
  const [moving, setMoving] = useState(tiInit?.movingSec ?? 180);
  const [still, setStill] = useState(tiInit?.stillSec ?? 600);

  if (!wmInit) return <NoteText>{t('sm_ro_none')}</NoteText>;
  const needsBoth = mode === 2 || mode === 6;
  const needsMoving = needsBoth || mode === 3;
  const needsWork = mode === 4 || mode === 5;
  const invalid = needsBoth && still < moving;
  const movingRow = <StepperRow key="moving" label={t('sm_wm_auto')} value={moving} min={60} max={86400} step={10} unit="Sec" onChange={setMoving} disabled={link.busy} />;
  const stillRow = <StepperRow key="still" label={t('sm_wm_lazy')} value={still} min={300} max={86400} step={10} unit="Sec" onChange={setStill} disabled={link.busy} />;
  const workRow = <StepperRow key="work" label={t('sm_wm_work')} value={workTime} min={600} max={604800} step={60} unit="Sec" onChange={setWorkTime} disabled={link.busy} />;
  const ownRows: Record<number, ReactNode> = {
    2: tiInit ? <>{movingRow}{stillRow}</> : null,
    3: tiInit ? movingRow : null,
    4: workRow,
    5: workRow,
  };

  const save = () => {
    if (invalid) return notify(t('sm_wm_invalid'));
    const writes: { key: number; bytes: number[] }[] = [
      { key: BLE_KEYS.workingMode, bytes: encodeWorkingMode({ mode, workTime: needsWork ? workTime : wmInit.workTime }) },
    ];
    if (tiInit && (needsMoving || needsBoth)) {
      writes.push({
        key: BLE_KEYS.timeIntervals,
        bytes: encodeTimeIntervals({ ...tiInit, movingSec: moving, stillSec: needsBoth ? still : tiInit.stillSec }),
      });
    }
    void link.writeMany(writes).then(tell);
  };
  return (
    <View style={{ gap: 12 }}>
      <Group>
        <PresetFieldRow
          label={t('sm_wm_recommended')}
          value={mode}
          options={[{ label: 'sm_wm_mode1_label', value: 1 }, { label: 'sm_wm_mode6_label', value: 6 }]}
          onChange={setMode}
          disabled={link.busy}
        />
        {/* Mode 6's intervals sit here; every other mode carries its own inside its card below. */}
        {mode === 6 && tiInit ? movingRow : null}
        {mode === 6 && tiInit ? stillRow : null}
      </Group>
      {/* A recommended mode is explained here; the other modes carry their explanation in their own card. */}
      {(RECOMMENDED_MODES as readonly number[]).includes(mode) ? <NoteText>{t(WORKING_MODE_NOTES[mode] ?? 'sm_wm_n1')}</NoteText> : null}
      <ModeListCard
        title={t('sm_wm_other')}
        value={mode}
        options={OTHER_MODES.map(n => ({ value: n, label: t('sm_wm_mode_n', { n }), note: t(WORKING_MODE_NOTES[n]!), children: ownRows[n] ?? undefined }))}
        onChange={setMode}
        disabled={link.busy}
      />
      {invalid ? <NoteText><T variant="bodySmall" color={c.error}>{t('sm_wm_invalid')}</T></NoteText> : null}
      <StickyFooter><SaveButton label={t('sm_save')} busy={link.busy} onPress={save} /></StickyFooter>
    </View>
  );
}

// ---------- 15. Name in SMS (0x31) ----------

export function BleNameInSmsCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const raw = link.values[BLE_KEYS.smsPrefix];
  const init = decodeSmsPrefixConfig(raw);
  const [on, setOn] = useState(init?.on ?? false);
  const [text, setText] = useState(init?.text ?? '');
  if (!init || !raw) return <NoteText>{t('sm_ro_none')}</NoteText>;
  const save = () => {
    try {
      const bytes = encodeSmsPrefixConfig({ on, text }, raw);
      void link.writeValue(BLE_KEYS.smsPrefix, bytes).then(tell);
    } catch {
      notify(t('sm_bt_sms_prefix_bad'));
    }
  };
  return (
    <View style={{ gap: 12 }}>
      <Group>
        <SwitchRow label={t('sm_bt_sms_prefix_on')} value={on} onChange={setOn} disabled={link.busy} />
        <InputRow label={t('sm_bt_sms_prefix_text')} value={text} onChange={setText} />
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={link.busy} onPress={save} />
      </StickyFooter>
    </View>
  );
}

// ---------- 16. Alarm Clock (0x0B, 4 slots) ----------

const pad2 = (n: number) => String(n).padStart(2, '0');

export function BleAlarmClockCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const supported = BLE_KEYS.alarmClock in link.lists;
  const rawList = link.lists[BLE_KEYS.alarmClock] ?? [];
  const clocks = rawList.map(decodeAlarmClock).filter((x): x is BleAlarmClock => x !== null);
  const [editing, setEditing] = useState<number | null>(null);

  if (!supported) return <NoteText>{t('sm_ro_none')}</NoteText>;
  if (editing !== null) {
    const existing = clocks.find(x => x.index === editing);
    const rawSlot = rawList.find(v => (v[0]! & 0x3f) === editing);
    return (
      <AlarmSlotEditor
        key={editing}
        index={editing}
        initial={existing ?? { index: editing, on: false, hour: 8, minute: 0, days: 0, seconds: 30, ring: 1, medicine: false, label: '' }}
        busy={link.busy}
        onBack={() => setEditing(null)}
        onSave={next => {
          const bytes = encodeAlarmClock(next, rawSlot);
          void link.writeListItem(BLE_KEYS.alarmClock, bytes, items => {
            const list = items.map(decodeAlarmClock).filter((x): x is BleAlarmClock => x !== null);
            const found = list.find(x => x.index === next.index);
            return !!found && found.on === next.on && found.hour === next.hour && found.minute === next.minute && found.days === next.days && found.seconds === next.seconds && found.ring === next.ring;
          }).then(o => {
            tell(o);
            if (o === 'saved') setEditing(null);
          });
        }}
      />
    );
  }
  return (
    <Group>
      {[0, 1, 2, 3].map(idx => {
        const x = clocks.find(k => k.index === idx);
        const on = !!x?.on;
        const hhmm = x ? `${pad2(x.hour)}:${pad2(x.minute)}` : '00:00';
        return (
          <Row key={idx} minHeight={80} label={`${t('sm_alarm_clock')} ${idx + 1} ${hhmm}`} onPress={() => setEditing(idx)}>
            <Round icon="alarmClock" size={40} iconSize={22} dim={!on} />
            <View style={{ flex: 1 }}>
              <T variant="headlineSmall" color={on ? c.onSurface : c.onSurfaceVariant}>{hhmm}</T>
              <T variant="bodySmall" color={c.onSurfaceVariant}>{t('sm_ring_time_k')}: {x?.seconds ?? 30}s   {t('sm_ring_type_k')}: {x?.ring ?? 1}</T>
            </View>
            <SmartIcon name="chevronRight" size={20} color={c.onSurfaceVariant} />
          </Row>
        );
      })}
    </Group>
  );
}

function AlarmSlotEditor({
  index, initial, busy, onBack, onSave,
}: {
  index: number; initial: BleAlarmClock; busy: boolean; onBack: () => void; onSave: (c: BleAlarmClock) => void;
}) {
  const { t } = useTranslation();
  const [time, setTime] = useState(() => to12h(`${pad2(initial.hour)}:${pad2(initial.minute)}`));
  const [seconds, setSeconds] = useState(initial.seconds);
  const [ring, setRing] = useState(initial.ring);
  const [days, setDays] = useState(initial.days);
  const [on, setOn] = useState(initial.on);
  const [repeat, setRepeat] = useState(false);

  const save = () => {
    const [hh, mm] = from12h(time.hour, time.minute, time.pm).split(':').map(Number);
    onSave({ ...initial, index, on, hour: hh ?? 0, minute: mm ?? 0, days, seconds, ring });
  };
  return (
    <View style={{ gap: 12 }}>
      <LinkText label={t('sm_bt_back_list')} onPress={onBack} />
      <T variant="titleMedium" accessibilityRole="header">{t('sm_alarm_clock')} {index + 1}</T>
      <View style={{ paddingVertical: 8 }}>
        <TimeWheels hour={time.hour} minute={time.minute} pm={time.pm} onChange={(hour, minute, pm) => setTime({ hour, minute, pm })} label={t('sm_alarm_clock')} />
      </View>
      <Group>
        <SliderRow label={t('sm_ring_time')} value={seconds} min={1} max={120} format={s => t('seconds_n', { n: s })} onChange={setSeconds} disabled={busy} />
        <StepperRow label={t('sm_ring_type')} value={ring} min={1} max={3} onChange={setRing} disabled={busy} />
        <ChoiceRow label={t('sm_repeat')} value={repeatLabel(t, days)} onPress={() => setRepeat(true)} disabled={busy} />
        <SwitchRow label={t('sm_clock_switch')} value={on} onChange={setOn} disabled={busy} />
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={busy} onPress={save} />
      </StickyFooter>
      <RepeatSheet visible={repeat} mask={days} onChange={setDays} onClose={() => setRepeat(false)} />
    </View>
  );
}

// ---------- 17. Do Not Disturb (0x0C) ----------

export function BleDndCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const raw = link.values[BLE_KEYS.dnd];
  const init = decodeDnd(raw);
  const [start, setStart] = useState(() => to12h(init ? `${pad2(init.startHour)}:${pad2(init.startMinute)}` : '22:00'));
  const [end, setEnd] = useState(() => to12h(init ? `${pad2(init.endHour)}:${pad2(init.endMinute)}` : '06:00'));
  const [on, setOn] = useState(init?.on ?? false);

  if (!init || !raw) return <NoteText>{t('sm_ro_none')}</NoteText>;
  const save = () => {
    const [sh, sm] = from12h(start.hour, start.minute, start.pm).split(':').map(Number);
    const [eh, em] = from12h(end.hour, end.minute, end.pm).split(':').map(Number);
    void link.writeValue(BLE_KEYS.dnd, encodeDnd({ on, startHour: sh ?? 0, startMinute: sm ?? 0, endHour: eh ?? 0, endMinute: em ?? 0 }, raw)).then(tell);
  };
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <T variant="titleSmall" color={c.primary} style={{ paddingHorizontal: 4 }}>{t('sm_dnd_start')}</T>
        <TimeWheels hour={start.hour} minute={start.minute} pm={start.pm} onChange={(hour, minute, pm) => setStart({ hour, minute, pm })} label={t('sm_dnd_start')} />
      </View>
      <View style={{ gap: 4 }}>
        <T variant="titleSmall" color={c.primary} style={{ paddingHorizontal: 4 }}>{t('sm_dnd_end')}</T>
        <TimeWheels hour={end.hour} minute={end.minute} pm={end.pm} onChange={(hour, minute, pm) => setEnd({ hour, minute, pm })} label={t('sm_dnd_end')} />
      </View>
      <Group><SwitchRow label={t('sm_dnd_mode')} value={on} onChange={setOn} disabled={link.busy} /></Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={link.busy} onPress={save} />
      </StickyFooter>
    </View>
  );
}

// ---------- 18. Overspeed (0x54) ----------

export function BleOverspeedCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const init = decodeOverspeed(link.values[BLE_KEYS.overspeed]);
  const [kmh, setKmh] = useState(init?.kmh ?? 80);
  const [on, setOn] = useState(init?.on ?? false);
  if (!init) return <NoteText>{t('sm_ro_none')}</NoteText>;
  return (
    <View style={{ gap: 12 }}>
      <Group>
        <SliderRow label={t('sm_os_when')} value={kmh} min={20} max={400} step={5} format={v => `${v}km/h`} onChange={setKmh} disabled={link.busy} />
        <SwitchRow label={t('sm_f_alarm')} value={on} onChange={setOn} disabled={link.busy} />
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={link.busy} onPress={() => void link.writeValue(BLE_KEYS.overspeed, encodeOverspeed({ on, kmh })).then(tell)} />
      </StickyFooter>
    </View>
  );
}

// ---------- 19. Buttons (0x20 SOS, 0x21 Call 1; Call 2 at 0x22 is not offered) ----------

export function BleButtonsCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const entries = [
    { key: BLE_KEYS.sosButton, label: 'sm_ro_sos_button', isSos: true },
    { key: BLE_KEYS.call1Button, label: 'sm_ro_call1_button', isSos: false },
  ];
  const anyReported = entries.some(e => decodeButtonConfig(link.values[e.key], e.isSos) !== null);
  if (!anyReported) return <NoteText>{t('sm_ro_none')}</NoteText>;
  return (
    <View style={{ gap: 20 }}>
      {entries.map(e => {
        const raw = link.values[e.key];
        const init = decodeButtonConfig(raw, e.isSos);
        if (!init || !raw) return null;
        return (
          <SingleButtonEditor
            key={e.key}
            title={t(e.label)}
            isSos={e.isSos}
            initial={init}
            busy={link.busy}
            onSave={next => void link.writeValue(e.key, encodeButtonConfig(next, e.isSos, raw)).then(tell)}
          />
        );
      })}
    </View>
  );
}

function SingleButtonEditor({
  title, isSos, initial, busy, onSave,
}: {
  title: string; isSos: boolean; initial: BleButton; busy: boolean; onSave: (b: BleButton) => void;
}) {
  const { t } = useTranslation();
  const [b, setB] = useState(initial);
  const [sheet, setSheet] = useState<'trigger' | 'task' | 'feedback' | null>(null);
  const minT = b.doublePress ? 1 : 10;
  const maxT = b.doublePress ? 20 : 100;
  const taskLabel = (task: number) => (task === 0 ? t('sm_bt_btn_task_none') : task === 15 ? t('sm_bt_btn_task_sos') : t('sm_bt_btn_task_dial', { n: task }));
  const taskValues = [...(isSos ? [15] : []), 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  return (
    <View style={{ gap: 8 }}>
      <T variant="titleMedium" accessibilityRole="header">{title}</T>
      <Group>
        <SwitchRow label={t('sm_bt_btn_enable')} value={b.on} onChange={on => setB(x => ({ ...x, on }))} disabled={busy} />
        <ChoiceRow label={t('sm_bt_btn_trigger')} value={t(b.doublePress ? 'sm_bt_btn_double' : 'sm_bt_btn_long')} onPress={() => setSheet('trigger')} disabled={busy} />
        <StepperRow label={t('sm_bt_btn_time')} value={Math.min(maxT, Math.max(minT, b.tenths))} min={minT} max={maxT} step={1} format={v => t('seconds_n', { n: (v / 10).toFixed(1) })} onChange={tenths => setB(x => ({ ...x, tenths }))} disabled={busy} />
        <ChoiceRow label={t('sm_bt_btn_task')} value={taskLabel(b.task)} onPress={() => setSheet('task')} disabled={busy} />
        <ChoiceRow label={t('sm_bt_btn_feedback')} value={t(`sm_bt_btn_fb_${b.feedback}`)} onPress={() => setSheet('feedback')} disabled={busy} />
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={busy} onPress={() => onSave(b)} />
      </StickyFooter>
      <OptionSheet
        visible={sheet === 'trigger'}
        onClose={() => setSheet(null)}
        options={[
          { label: t('sm_bt_btn_long'), onPress: () => setB(x => ({ ...x, doublePress: false, tenths: Math.max(10, Math.min(100, x.tenths < 10 ? 20 : x.tenths)) })) },
          { label: t('sm_bt_btn_double'), onPress: () => setB(x => ({ ...x, doublePress: true, tenths: Math.max(1, Math.min(20, x.tenths > 20 ? 5 : x.tenths)) })) },
        ]}
      />
      <OptionSheet
        visible={sheet === 'task'}
        onClose={() => setSheet(null)}
        options={taskValues.map(tv => ({ label: taskLabel(tv), onPress: () => setB(x => ({ ...x, task: tv })) }))}
      />
      <OptionSheet
        visible={sheet === 'feedback'}
        onClose={() => setSheet(null)}
        options={[0, 1, 2, 3].map(fb => ({ label: t(`sm_bt_btn_fb_${fb}`), onPress: () => setB(x => ({ ...x, feedback: fb })) }))}
      />
    </View>
  );
}

// ---------- 20. SMS Password (0x0D) ----------

export function BleSmsPasswordCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const init = decodeSmsPassword(link.values[BLE_KEYS.smsPassword]);
  const [on, setOn] = useState(init?.on ?? false);
  const [code, setCode] = useState(init?.code ?? '123456');
  const [show, setShow] = useState(false);

  if (!init) return <NoteText>{t('sm_ro_none')}</NoteText>;
  const save = () => {
    const clean = code.trim();
    if (!/^\d{1,6}$/.test(clean)) return notify(t('sm_bt_pw_bad'));
    void link.writeValue(BLE_KEYS.smsPassword, encodeSmsPassword({ on, code: clean })).then(tell);
  };
  return (
    <View style={{ gap: 12 }}>
      <Group>
        <SwitchRow label={t('sm_bt_pw_enable')} value={on} onChange={setOn} disabled={link.busy} />
        <InputRow label={t('sm_bt_pw_code')} value={code} onChange={setCode} keyboardType="numeric" secure={!show} />
      </Group>
      <LinkText label={t(show ? 'sm_bt_pw_hide' : 'sm_bt_pw_show')} onPress={() => setShow(s => !s)} />
      <NoteText>{t('sm_bt_pw_note')}</NoteText>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={link.busy} onPress={save} />
      </StickyFooter>
    </View>
  );
}

// ---------- 21. Function Switches (0x0F, bit-preserving) ----------

export function BleSwitchesCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const raw = link.values[BLE_KEYS.switches];
  const init = decodeEnableSwitches(raw);
  const [flags, setFlags] = useState<Record<string, boolean>>(() => init ?? {});

  if (!init || !raw) return <NoteText>{t('sm_ro_none')}</NoteText>;
  return (
    <View style={{ gap: 12 }}>
      <Group>
        {BLE_SWITCH_DEFS.filter(def => def.key !== 'agps').map(def => (
          <SwitchRow
            key={def.key}
            label={t(def.label)}
            value={!!flags[def.key]}
            onChange={v => setFlags(f => ({ ...f, [def.key]: v }))}
            disabled={link.busy}
          />
        ))}
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={link.busy} onPress={() => void link.writeValue(BLE_KEYS.switches, encodeEnableSwitches({ ...flags, agps: true }, raw)).then(tell)} />
      </StickyFooter>
    </View>
  );
}

// ---------- 22. Medical ID (0x35) ----------

const BLOOD_OPTIONS: { type: number; rh: boolean; label: string }[] = [
  { type: 15, rh: false, label: '—' },
  { type: 0, rh: true, label: 'O+' },
  { type: 0, rh: false, label: 'O-' },
  { type: 2, rh: true, label: 'A+' },
  { type: 2, rh: false, label: 'A-' },
  { type: 1, rh: true, label: 'B+' },
  { type: 1, rh: false, label: 'B-' },
  { type: 3, rh: true, label: 'AB+' },
  { type: 3, rh: false, label: 'AB-' },
];

const fmtDateUtc = (ts: number): string => {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
};

const parseDateUtc = (s: string): number | null => {
  const clean = s.trim();
  if (!clean) return 0;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(ms) || ms < 0 ? null : Math.floor(ms / 1000);
};

export function BleMedicalIdCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const raw = link.values[BLE_KEYS.medicalId];
  const init = decodeMedicalIdConfig(raw);
  const [name, setName] = useState(init?.name ?? '');
  const [height, setHeight] = useState(init?.height ?? 0);
  const [weight, setWeight] = useState(init?.weight ?? 0);
  const [bloodType, setBloodType] = useState(init?.bloodType ?? 15);
  const [rhPositive, setRhPositive] = useState(init?.rhPositive ?? false);
  const [gender, setGender] = useState(init?.gender ?? 2);
  const [birthdayText, setBirthdayText] = useState(init ? fmtDateUtc(init.birthday) : '');
  const [sheet, setSheet] = useState<'gender' | 'blood' | null>(null);

  if (!init || !raw) return <NoteText>{t('sm_ro_none')}</NoteText>;
  const genderLabel = gender === 0 ? t('sm_bt_med_gender_m') : gender === 1 ? t('sm_bt_med_gender_f') : t('sm_bt_med_gender_none');
  const bloodLabel = BLOOD_OPTIONS.find(b => b.type === bloodType && (bloodType === 15 || b.rh === rhPositive))?.label ?? '—';

  const save = () => {
    const birthday = parseDateUtc(birthdayText);
    if (birthday === null) return notify(t('sm_bt_med_bad_date'));
    const bytes = encodeMedicalIdConfig({ ...init, name, height, weight, bloodType, rhPositive, gender, birthday }, raw);
    void link.writeValue(BLE_KEYS.medicalId, bytes).then(tell);
  };
  return (
    <View style={{ gap: 12 }}>
      <Group>
        <InputRow label={t('sm_bt_med_name')} value={name} onChange={setName} />
        <ChoiceRow label={t('sm_bt_med_gender')} value={genderLabel} onPress={() => setSheet('gender')} disabled={link.busy} />
        <ChoiceRow label={t('sm_bt_med_blood')} value={bloodLabel} onPress={() => setSheet('blood')} disabled={link.busy} />
        <StepperRow label={t('sm_bt_med_height')} value={height} min={0} max={250} format={v => (v < 20 ? '—' : `${v} cm`)} onChange={v => setHeight(v > 0 && v < 20 ? 160 : v)} disabled={link.busy} />
        <StepperRow label={t('sm_bt_med_weight')} value={weight} min={0} max={250} format={v => (v < 20 ? '—' : `${v} kg`)} onChange={v => setWeight(v > 0 && v < 20 ? 60 : v)} disabled={link.busy} />
        <InputRow label={t('sm_bt_med_birthday')} value={birthdayText} onChange={setBirthdayText} placeholder="1950-01-15" />
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={link.busy} onPress={save} />
      </StickyFooter>
      <OptionSheet
        visible={sheet === 'gender'}
        onClose={() => setSheet(null)}
        options={[
          { label: t('sm_bt_med_gender_none'), onPress: () => setGender(2) },
          { label: t('sm_bt_med_gender_m'), onPress: () => setGender(0) },
          { label: t('sm_bt_med_gender_f'), onPress: () => setGender(1) },
        ]}
      />
      <OptionSheet
        visible={sheet === 'blood'}
        onClose={() => setSheet(null)}
        options={BLOOD_OPTIONS.map(o => ({ label: o.label, onPress: () => { setBloodType(o.type); setRhPositive(o.rh); } }))}
      />
    </View>
  );
}

// ---------- 23. APN section inside Internet tile (0x40, 0x41, 0x42) ----------

export function BleApnCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const hasApn = BLE_KEYS.apn in link.values;
  const hasUser = BLE_KEYS.apnUser in link.values;
  const hasPass = BLE_KEYS.apnPass in link.values;
  const [apn, setApn] = useState(() => decodeAscii(link.values[BLE_KEYS.apn]));
  const [user, setUser] = useState(() => decodeAscii(link.values[BLE_KEYS.apnUser]));
  const [pass, setPass] = useState(() => decodeAscii(link.values[BLE_KEYS.apnPass]));

  if (!hasApn && !hasUser && !hasPass) return null;
  const save = () => {
    try {
      const writes: { key: number; bytes: number[]; matches: (now: number[]) => boolean }[] = [];
      if (hasApn) writes.push({ key: BLE_KEYS.apn, bytes: encodeAsciiConfig(apn, 31), matches: now => decodeAscii(now) === apn.trim() });
      if (hasUser) writes.push({ key: BLE_KEYS.apnUser, bytes: encodeAsciiConfig(user, 15), matches: now => decodeAscii(now) === user.trim() });
      if (hasPass) writes.push({ key: BLE_KEYS.apnPass, bytes: encodeAsciiConfig(pass, 15), matches: now => decodeAscii(now) === pass.trim() });
      void link.writeMany(writes).then(tell);
    } catch {
      notify(t('sm_bt_apn_bad'));
    }
  };
  return (
    <View style={{ gap: 12 }}>
      <T variant="titleMedium" accessibilityRole="header">{t('sm_bt_apn_title')}</T>
      <Group>
        {hasApn ? <InputRow label={t('sm_bt_apn')} value={apn} onChange={setApn} /> : null}
        {hasUser ? <InputRow label={t('sm_bt_apn_user')} value={user} onChange={setUser} /> : null}
        {hasPass ? <InputRow label={t('sm_bt_apn_pass')} value={pass} onChange={setPass} secure /> : null}
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_bt_apn_save')} busy={link.busy} onPress={save} />
      </StickyFooter>
    </View>
  );
}

// ---------- 24. Heartbeat (0x44, preserves moving & still intervals) ----------

export function BleHeartbeatCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const init = decodeTimeIntervals(link.values[BLE_KEYS.timeIntervals]);
  const [seconds, setSeconds] = useState(init?.heartbeatSec ?? 600);
  const [on, setOn] = useState(init?.heartbeatOn ?? true);
  if (!init) return <NoteText>{t('sm_ro_none')}</NoteText>;
  return (
    <View style={{ gap: 12 }}>
      <Group>
        <StepperRow label={t('sm_hb')} value={seconds} min={60} max={86400} step={10} unit="Sec" onChange={setSeconds} disabled={link.busy} />
        <SwitchRow label={t('sm_hb_switch')} value={on} onChange={setOn} disabled={link.busy} />
      </Group>
      <StickyFooter>
        <SaveButton
          label={t('sm_save')}
          busy={link.busy}
          onPress={() => void link.writeValue(BLE_KEYS.timeIntervals, encodeTimeIntervals({ ...init, heartbeatOn: on, heartbeatSec: seconds })).then(tell)}
        />
      </StickyFooter>
    </View>
  );
}

// ---------- 25. Destructive System Operations (Clear GPS 0x10, Reboot 0x12, Shutdown 0x14) ----------

export function BleSystemActionCard({
  cmdKey, warnKey, confirmKey, buttonKey, link, tellCmd,
}: {
  cmdKey: number; warnKey: string; confirmKey: string; buttonKey: string; link: Link; tellCmd: TellCmd;
}) {
  const { t } = useTranslation();
  const run = () => {
    Alert.alert(t(confirmKey), t(warnKey), [
      { text: t('sm_cancel'), style: 'cancel' },
      { text: t(buttonKey), style: 'destructive', onPress: () => void link.sendCommand(sid => systemRequest(cmdKey, sid)).then(tellCmd) },
    ]);
  };
  return (
    <View style={{ gap: 12 }}>
      <NoteText>{t(warnKey)}</NoteText>
      <SaveButton label={t(buttonKey)} tone="error" busy={link.busy} onPress={run} />
    </View>
  );
}

// ---------- 26. Enriched Device Info (Model, Firmware, IMEI, ICCID, MAC, Run time, Battery) ----------

export function BleDeviceInfoCard({ link }: { link: Link }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const none = t('sm_ro_none');
  const v = (k: number) => link.values[k];
  const batt = v(BLE_KEYS.battery) ? decodeBatteryInfo(v(BLE_KEYS.battery)!) : null;
  const rows: [string, string][] = [
    [t('sm_model'), v(INFO_KEYS.model) ? moduleNumber(v(INFO_KEYS.model)!) : none],
    [t('sm_firmware'), v(INFO_KEYS.firmware) ? firmwareVersion(v(INFO_KEYS.firmware)!) : none],
    [t('sm_imei'), v(INFO_KEYS.imei) ? describeValue(v(INFO_KEYS.imei)!) : none],
    ...(v(BLE_KEYS.iccid) ? [[t('sm_bt_iccid'), describeValue(v(BLE_KEYS.iccid)!)] as [string, string]] : []),
    ...(v(BLE_KEYS.mac) ? [[t('sm_bt_mac'), formatMac(v(BLE_KEYS.mac)!)] as [string, string]] : []),
    ...(v(BLE_KEYS.runTime) ? [[t('sm_bt_uptime'), formatRunTime(v(BLE_KEYS.runTime)!) ?? none] as [string, string]] : []),
    ...(batt ? [[t('sm_ci_battery'), t('sm_bt_battery_mv', { level: batt.level, mv: batt.mv })] as [string, string]] : []),
  ];
  return (
    <Group>
      {rows.map(([label, value]) => (
        <Row key={label} minHeight={64}>
          <View accessible accessibilityLabel={`${label}: ${value}`} style={{ flex: 1, gap: 2 }}>
            <T variant="bodyLarge">{label}</T>
            <T variant="bodyMedium" color={c.onSurfaceVariant}>{value}</T>
          </View>
        </Row>
      ))}
    </Group>
  );
}
