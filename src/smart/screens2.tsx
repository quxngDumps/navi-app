// Contact list/edit, alarm clock list/edit and Do Not Disturb (Material Design 3).
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, View } from 'react-native';
import { Button } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { EviewSettings, QueueEntry } from '@/api/schemas';

import { from12h, repeatLabel, to12h } from './format';
import { contactName, setContactName } from './localNames';
import { useDiscardGuard } from './guards';
import { Gate, QueueCard, ReadLine, RefreshAction, useGate } from './screens';
import { ChoiceRow, FormBox, Group, InputRow, NoteText, Page, Round, Row, SaveButton, SliderRow, StepperRow, StickyFooter, SwitchRow, T, Wheel } from './kit';
import { SHAPE, useM3 } from './m3';
import { notify, useSmartSave } from './save';
import { SmartIcon } from './SmartIcon';

// ---------- contacts ----------

export function ContactList({ id, title }: { id: string; title: string }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const gate = useGate(id, ['contacts']);
  const contacts = gate.settings?.contacts ?? [];
  const allSlots = Array.from({ length: 10 }, (_, i) => i + 1);
  const activeSlots = allSlots.filter(slot => !!contacts.find(k => k.slot === slot)?.number);
  const emptySlots = allSlots.filter(slot => !contacts.find(k => k.slot === slot)?.number);

  const openSlot = (slot: number) =>
    router.push({ pathname: '/smart/device/[id]/settings/contact/[slot]', params: { id, slot: String(slot) } });

  return (
    <Page title={title} right={<RefreshAction id={id} />}>
      <Gate id={id} state={gate.state} refetch={gate.refetch}>
        <FormBox>
          <ReadLine ts={gate.ts} />
          {activeSlots.length > 0 ? (
            <Group>
              {activeSlots.map(slot => {
                const x = contacts.find(k => k.slot === slot)!;
                const name = x.name || contactName(id, slot) || t('sm_contact_n', { n: slot });
                return (
                  <Row
                    key={slot}
                    minHeight={68}
                    label={`${name} ${x.number}`}
                    onPress={() => openSlot(slot)}
                  >
                    <View
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 18,
                        backgroundColor: c.primaryContainer,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <T variant="titleSmall" color={c.title}>{slot}</T>
                    </View>
                    <View style={{ flex: 1, gap: 3 }}>
                      <T variant="titleSmall" color={c.title} numberOfLines={1}>{name}</T>
                      <T variant="bodyMedium" color={c.onSurfaceVariant} style={{ fontVariant: ['tabular-nums'] }}>
                        {x.number}
                      </T>
                      <View style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}>
                        {x.call ? (
                          <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: SHAPE.sm, backgroundColor: c.primaryContainer }}>
                            <T variant="labelMedium" color={c.title}>{t('sm_call')}</T>
                          </View>
                        ) : null}
                        {x.sms ? (
                          <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: SHAPE.sm, backgroundColor: c.secondaryContainer }}>
                            <T variant="labelMedium" color={c.title}>{t('sm_sms')}</T>
                          </View>
                        ) : null}
                      </View>
                    </View>
                    <SmartIcon name="chevronRight" size={20} color={c.onSurfaceVariant} />
                  </Row>
                );
              })}
            </Group>
          ) : null}

          {emptySlots.length > 0 ? (
            <View style={{ gap: 8 }}>
              <T variant="labelLarge" color={c.onSurfaceVariant} style={{ paddingHorizontal: 4 }}>
                {t('sm_not_set')} ({emptySlots.length})
              </T>
              <Group>
                {emptySlots.map(slot => (
                  <Row
                    key={slot}
                    minHeight={50}
                    label={`${t('sm_contact_n', { n: slot })} ${t('sm_not_set')}`}
                    onPress={() => openSlot(slot)}
                  >
                    <View
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                        backgroundColor: c.surfaceContainer,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <T variant="labelMedium" color={c.onSurfaceVariant}>{slot}</T>
                    </View>
                    <T variant="bodyMedium" color={c.onSurfaceVariant} style={{ flex: 1 }}>
                      {t('sm_contact_n', { n: slot })}
                    </T>
                    <SmartIcon name="add" size={18} color={c.primary} />
                  </Row>
                ))}
              </Group>
            </View>
          ) : null}
        </FormBox>
      </Gate>
    </Page>
  );
}

export function ContactEdit({ id, slot, title }: { id: string; slot: number; title: string }) {
  const gate = useGate(id, ['contacts']);
  return (
    <Page title={title} right={<RefreshAction id={id} />}>
      <Gate id={id} state={gate.state} refetch={gate.refetch}>
        {gate.settings ? <ContactForm id={id} slot={slot} settings={gate.settings} ts={gate.ts} queue={gate.queue.filter(e => e.key === `contact:${slot}`)} /> : null}
      </Gate>
    </Page>
  );
}

function ContactForm({ id, slot, settings, ts, queue }: { id: string; slot: number; settings: EviewSettings; ts: string | null; queue: QueueEntry[] }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const current = settings.contacts?.find(x => x.slot === slot);
  // Devices that keep names themselves (EV05 family): the name goes with the command; the app's own store is not used.
  const namesOnDevice = !!settings.contacts?.some(x => x.name);
  const [name, setName] = useState(() => (namesOnDevice ? current?.name ?? '' : contactName(id, slot)));
  const storedName = () => (namesOnDevice ? current?.name ?? '' : contactName(id, slot));
  const [number, setNumber] = useState(current?.number ?? '');
  const [sms, setSms] = useState(!!current?.sms);
  const [call, setCall] = useState(!!current?.call);
  const { save, busy } = useSmartSave(id, `contact:${slot}`, ['set_contact', 'clear_contact']);
  const others = (settings.contacts ?? []).filter(x => x.slot !== slot && x.number).length;
  const clean = number.trim();
  const valid = /^\+?[0-9]{0,15}$/.test(clean);
  const dirty = name !== storedName() || clean !== (current?.number ?? '') || sms !== !!current?.sms || call !== !!current?.call;
  const allowLeave = useDiscardGuard(dirty);
  const onSave = async () => {
    // At least one authorised number must stay.
    if (!clean && others === 0) return notify(t('sm_contact_min'));
    if (!namesOnDevice) setContactName(id, slot, name);
    const outcome = await save([clean ? ['set_contact', { slot, number: clean, sms, call, ...(namesOnDevice ? { name: name.trim().slice(0, 40) } : {}) }] : ['clear_contact', { slot }]]);
    if (outcome !== 'error') { allowLeave(); router.back(); }
  };
  const remove = () => {
    if (others === 0) return notify(t('sm_contact_min'));
    Alert.alert(t('sm_contact_remove'), t('sm_contact_remove_q'), [
      { text: t('sm_cancel'), style: 'cancel' },
      { text: t('sm_remove'), style: 'destructive', onPress: () => { if (!namesOnDevice) setContactName(id, slot, ''); void save([['clear_contact', { slot }]]).then(o => { if (o !== 'error') { allowLeave(); router.back(); } }); } },
    ]);
  };
  return (
    <FormBox>
      <QueueCard id={id} entries={queue} />
      <ReadLine ts={ts} />
      <Group>
        <InputRow label={t('sm_contact_name')} value={name} onChange={setName} />
        <InputRow label={t('sm_phone_number')} value={number} onChange={setNumber} keyboardType="phone-pad" />
      </Group>
      <Group>
        <SwitchRow label={t('sm_phone_switch')} value={call} onChange={setCall} />
        <SwitchRow label={t('sm_sms_switch')} value={sms} onChange={setSms} />
      </Group>
      <NoteText>{t('sm_contact_note')}</NoteText>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={busy} onPress={() => (!valid ? notify(t('sm_bad_number')) : !dirty ? notify(t('sm_nothing')) : void onSave())} />
      </StickyFooter>
      {current?.number ? <Button mode="text" textColor={c.error} onPress={remove} disabled={busy} accessibilityLabel={t('sm_contact_remove')}>{t('sm_contact_remove')}</Button> : null}
    </FormBox>
  );
}

// ---------- alarm clock ----------

export function ClockList({ id, title }: { id: string; title: string }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const gate = useGate(id, ['clocks']);
  const clocks = gate.settings?.clocks ?? [];
  return (
    <Page title={title} right={<RefreshAction id={id} />}>
      <Gate id={id} state={gate.state} refetch={gate.refetch}>
        <FormBox>
          <Group>
            {[1, 2, 3, 4].map(index => {
              const x = clocks.find(k => k.index === index);
              const on = !!x?.on;
              return (
                <Row key={index} minHeight={80} label={`${t('sm_alarm_clock')} ${index} ${x?.time ?? '00:00'}`} onPress={() => router.push({ pathname: '/smart/device/[id]/settings/clock/[index]', params: { id, index: String(index) } })}>
                  <Round icon="alarmClock" size={40} iconSize={22} dim={!on} />
                  <View style={{ flex: 1 }}>
                    <T variant="headlineSmall" color={on ? c.onSurface : c.onSurfaceVariant}>{x?.time ?? '00:00'}</T>
                    <T variant="bodySmall" color={c.onSurfaceVariant}>{t('sm_ring_time_k')}: {x?.seconds ?? 30}s   {t('sm_ring_type_k')}: {x?.ring ?? 1}</T>
                  </View>
                  <SmartIcon name="chevronRight" size={20} color={c.onSurfaceVariant} />
                </Row>
              );
            })}
          </Group>
        </FormBox>
      </Gate>
    </Page>
  );
}

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
const MERIDIEM = ['AM', 'PM'];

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

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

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

export function ClockEdit({ id, index, title }: { id: string; index: number; title: string }) {
  const gate = useGate(id, ['clocks']);
  return (
    <Page title={title} right={<RefreshAction id={id} />}>
      <Gate id={id} state={gate.state} refetch={gate.refetch}>
        {gate.settings ? <ClockForm id={id} index={index} settings={gate.settings} ts={gate.ts} queue={gate.queue.filter(e => e.key === `clock:${index}`)} /> : null}
      </Gate>
    </Page>
  );
}

function ClockForm({ id, index, settings, ts, queue }: { id: string; index: number; settings: EviewSettings; ts: string | null; queue: QueueEntry[] }) {
  const { t } = useTranslation();
  const current = settings.clocks?.find(x => x.index === index);
  const initial = useMemo(() => ({ ...to12h(current?.time ?? '00:00'), seconds: current?.seconds ?? 30, ring: current?.ring ?? 1, days: current?.days ?? 0, on: !!current?.on }), [current]);
  const [v, setV] = useState(initial);
  const [repeat, setRepeat] = useState(false);
  const { save, busy } = useSmartSave(id, `clock:${index}`, ['set_clock']);
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  const allowLeave = useDiscardGuard(dirty);
  return (
    <FormBox>
      <QueueCard id={id} entries={queue} />
      <ReadLine ts={ts} />
      <View style={{ paddingVertical: 8 }}>
        <TimeWheels hour={v.hour} minute={v.minute} pm={v.pm} onChange={(hour, minute, pm) => setV(x => ({ ...x, hour, minute, pm }))} label={t('sm_alarm_clock')} />
      </View>
      <Group>
        <SliderRow label={t('sm_ring_time')} value={v.seconds} min={1} max={120} format={s => t('seconds_n', { n: s })} onChange={seconds => setV(x => ({ ...x, seconds }))} />
        <StepperRow label={t('sm_ring_type')} value={v.ring} min={1} max={3} onChange={ring => setV(x => ({ ...x, ring }))} />
        <ChoiceRow label={t('sm_repeat')} value={repeatLabel(t, v.days)} onPress={() => setRepeat(true)} />
        <SwitchRow label={t('sm_clock_switch')} value={v.on} onChange={on => setV(x => ({ ...x, on }))} />
      </Group>
      <StickyFooter>
        <SaveButton
          label={t('sm_save')}
          busy={busy}
          onPress={() => !dirty ? notify(t('sm_nothing')) : void save([['set_clock', { index, on: v.on, time: from12h(v.hour, v.minute, v.pm), days: v.days, seconds: v.seconds, ring: v.ring }]]).then(o => { if (o !== 'error') { allowLeave(); router.back(); } })}
        />
      </StickyFooter>
      <RepeatSheet visible={repeat} mask={v.days} onChange={days => setV(x => ({ ...x, days }))} onClose={() => setRepeat(false)} />
    </FormBox>
  );
}

// ---------- do not disturb ----------

export function DndScreen({ id, title }: { id: string; title: string }) {
  const gate = useGate(id, ['dnd']);
  return (
    <Page title={title} right={<RefreshAction id={id} />}>
      <Gate id={id} state={gate.state} refetch={gate.refetch}>
        {gate.settings ? <DndForm id={id} settings={gate.settings} ts={gate.ts} queue={gate.queue.filter(e => e.name === 'set_dnd')} /> : null}
      </Gate>
    </Page>
  );
}

function DndForm({ id, settings, ts, queue }: { id: string; settings: EviewSettings; ts: string | null; queue: QueueEntry[] }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const initial = useMemo(() => ({ start: to12h(settings.dnd?.start ?? '22:00'), end: to12h(settings.dnd?.end ?? '06:00'), on: !!settings.dnd?.on }), [settings]);
  const [v, setV] = useState(initial);
  const { save, busy } = useSmartSave(id, 'dnd', ['set_dnd']);
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  const [sent, setSent] = useState(false);
  useDiscardGuard(dirty && !sent);
  const block = (key: 'start' | 'end', label: string) => (
    <View style={{ gap: 4 }}>
      <T variant="titleSmall" color={c.primary} style={{ paddingHorizontal: 4 }}>{label}</T>
      <TimeWheels hour={v[key].hour} minute={v[key].minute} pm={v[key].pm} onChange={(hour, minute, pm) => { setSent(false); setV(x => ({ ...x, [key]: { hour, minute, pm } })); }} label={label} />
    </View>
  );
  return (
    <FormBox>
      <QueueCard id={id} entries={queue} />
      <ReadLine ts={ts} />
      {block('start', t('sm_dnd_start'))}
      {block('end', t('sm_dnd_end'))}
      <Group><SwitchRow label={t('sm_dnd_mode')} value={v.on} onChange={on => { setSent(false); setV(x => ({ ...x, on })); }} /></Group>
      <StickyFooter>
        <SaveButton
          label={t('sm_save')}
          busy={busy}
          onPress={() => !dirty ? notify(t('sm_nothing')) : void save([['set_dnd', { on: v.on, start: from12h(v.start.hour, v.start.minute, v.start.pm), end: from12h(v.end.hour, v.end.minute, v.end.pm) }]]).then(o => { if (o !== 'error') setSent(true); })}
        />
      </StickyFooter>
    </FormBox>
  );
}
