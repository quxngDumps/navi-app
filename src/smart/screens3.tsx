// Additional EView device settings screens backed by the expanded server API:
// Name in SMS, Buttons (with SOS disable confirmation), Medical ID, and admin-gated Reboot / Shutdown / Clear GPS.
import { useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isAdmin } from '@/api/account';
import { Icon } from '@/components/parts';
import { errorMessage } from '@/lib/format';
import { hapticSelection } from '@/platform/haptics';
import { useAccount, useApi } from '@/session/session';

import { Gate, QueueCard, ReadLine, RefreshAction, useGate } from './screens';
import { ChoiceRow, FormBox, Group, InputRow, Message, NoteText, Page, SaveButton, SliderRow, StepperRow, StickyFooter, SwitchRow, T } from './kit';
import { SHAPE, useM3 } from './m3';
import { notify, useSmartSave } from './save';

// ---------- Name in SMS ----------

export function NameInSmsScreen({ id, title }: { id: string; title: string }) {
  const gate = useGate(id, ['name_in_sms']);
  return (
    <Page title={title} right={<RefreshAction id={id} />}>
      <Gate id={id} state={gate.state} refetch={gate.refetch}>
        {gate.settings ? (
          <NameInSmsForm
            id={id}
            initialEnabled={!!gate.settings.name_in_sms?.enabled}
            initialText={gate.settings.name_in_sms?.text ?? ''}
            queue={gate.queue.filter(e => e.name === 'set_name_in_sms')}
            ts={gate.ts}
          />
        ) : null}
      </Gate>
    </Page>
  );
}

function NameInSmsForm({
  id,
  initialEnabled,
  initialText,
  queue,
  ts,
}: {
  id: string;
  initialEnabled: boolean;
  initialText: string;
  queue: ReturnType<typeof useGate>['queue'];
  ts: string | null;
}) {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [text, setText] = useState(initialText);
  const { busy, save } = useSmartSave(id, 'nameInSms', ['set_name_in_sms']);

  const trimmed = text.trim();
  const dirty = enabled !== initialEnabled || trimmed !== initialText;

  const onSave = () => {
    if (!dirty) {
      notify(t('sm_nothing'));
      return;
    }
    const patch: { enabled?: boolean; text?: string } = {};
    if (enabled !== initialEnabled) patch.enabled = enabled;
    if (trimmed !== initialText) patch.text = trimmed;
    void save([['set_name_in_sms', patch]]);
  };

  return (
    <FormBox>
      <QueueCard id={id} entries={queue} />
      <ReadLine ts={ts} />
      <Group>
        <SwitchRow label={t('sm_sms_name_enable')} value={enabled} onChange={setEnabled} />
        <InputRow
          label={t('sm_sms_name_text')}
          value={text}
          onChange={v => setText(v.slice(0, 19))}
        />
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={busy} onPress={onSave} />
      </StickyFooter>
    </FormBox>
  );
}

// ---------- Buttons (SOS / Call 1 / Call 2) ----------

type ButtonKey = 'sos' | 'call1' | 'call2';

function ChoiceChips<V extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: V;
  options: { label: string; value: V }[];
  onChange: (v: V) => void;
}) {
  const { c } = useM3();
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}>
      <T variant="bodyLarge" color={c.onSurface}>{label}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map(opt => {
          const active = opt.value === value;
          return (
            <Pressable
              key={String(opt.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              onPress={() => onChange(opt.value)}
              className="active:opacity-75"
              style={{
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: SHAPE.md,
                backgroundColor: active ? c.primary : c.surfaceContainer,
              }}
            >
              <T variant="labelLarge" color={active ? c.onPrimary : c.onSurface} style={{ fontSize: 13 }}>
                {opt.label}
              </T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function feedbackLabel(v: number, isVi: boolean): string {
  switch (v) {
    case 0:
      return isVi ? 'Không phản hồi' : 'No feedback';
    case 1:
      return isVi ? 'Rung' : 'Vibrate';
    case 2:
      return isVi ? 'Giọng nói' : 'Voice';
    default:
      return isVi ? 'Rung và giọng nói' : 'Vibrate and voice';
  }
}

function taskLabel(v: number, isVi: boolean): string {
  if (v === 0) return isVi ? 'Không gán' : 'No task';
  if (v === 15) return isVi ? 'Báo động SOS' : 'SOS task';
  if (v >= 1 && v <= 10) {
    if (isVi) return `Gọi số khẩn cấp ${v}`;
    const suffix = v === 1 ? 'st' : v === 2 ? 'nd' : v === 3 ? 'rd' : 'th';
    return `Dial ${v}${suffix} authorized number`;
  }
  return String(v);
}

function triggerLabel(v: 'long' | 'double', isVi: boolean): string {
  return v === 'double' ? (isVi ? 'Nhấn đúp' : 'Double press') : isVi ? 'Nhấn giữ' : 'Long press';
}

function OptionPickerSheet<V extends string | number>({
  visible,
  title,
  value,
  options,
  onSelect,
  onClose,
}: {
  visible: boolean;
  title: string;
  value: V;
  options: { label: string; value: V }[];
  onSelect: (v: V) => void;
  onClose: () => void;
}) {
  const { c } = useM3();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('cancel')} />
        <View
          style={{
            backgroundColor: c.surface,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            paddingTop: 10,
            paddingBottom: Math.max(insets.bottom, 16) + 8,
            maxHeight: '75%',
          }}
        >
          <View style={{ width: 38, height: 4, borderRadius: 2, backgroundColor: c.outlineVariant, alignSelf: 'center', marginBottom: 10 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.outlineVariant }}>
            <T variant="titleMedium" color={c.title}>{title}</T>
            <Pressable onPress={onClose} hitSlop={8}>
              <T variant="labelLarge" color={c.primary}>{t('cancel')}</T>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingVertical: 4 }} bounces={false}>
            {options.map((opt, idx) => {
              const active = opt.value === value;
              return (
                <Pressable
                  key={String(opt.value)}
                  onPress={() => {
                    hapticSelection();
                    onSelect(opt.value);
                    onClose();
                  }}
                  className="active:opacity-70"
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingHorizontal: 20,
                    paddingVertical: 15,
                    backgroundColor: active ? c.primaryContainer : 'transparent',
                    borderBottomWidth: idx < options.length - 1 ? StyleSheet.hairlineWidth : 0,
                    borderBottomColor: c.outlineVariant,
                  }}
                >
                  <T variant="bodyLarge" color={active ? c.primary : c.onSurface} style={{ flex: 1, paddingRight: 12 }}>
                    {opt.label}
                  </T>
                  {active ? <Icon name="check" size={20} color={c.primary} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function ButtonsScreen({ id, title }: { id: string; title: string }) {
  const gate = useGate(id, ['buttons']);
  const { i18n } = useTranslation();
  const isVi = i18n.language.startsWith('vi');
  const [editing, setEditing] = useState<ButtonKey | null>(null);
  const navigation = useNavigation();

  useEffect(() => {
    const enabled = editing === null;
    navigation.setOptions({ gestureEnabled: enabled });
    const parent = navigation.getParent();
    parent?.setOptions({ gestureEnabled: enabled });
    return () => {
      navigation.setOptions({ gestureEnabled: true });
      parent?.setOptions({ gestureEnabled: true });
    };
  }, [editing, navigation]);

  const buttonTitle: Record<ButtonKey, string> = {
    sos: isVi ? 'Cài đặt nút SOS' : 'SOS Button Setting',
    call1: isVi ? 'Cài đặt nút gọi 1' : 'Call 1 Button Setting',
    call2: isVi ? 'Cài đặt nút gọi 2' : 'Call 2 Button Setting',
  };

  return (
    <Page
      title={editing ? buttonTitle[editing] : title}
      onBack={editing ? () => setEditing(null) : undefined}
      right={!editing ? <RefreshAction id={id} /> : undefined}
    >
      <Gate id={id} state={gate.state} refetch={gate.refetch}>
        {gate.settings?.buttons ? (
          <ButtonsForm
            id={id}
            buttons={gate.settings.buttons}
            queue={gate.queue.filter(e => e.name === 'set_buttons')}
            ts={gate.ts}
            editing={editing}
            onEdit={setEditing}
          />
        ) : null}
      </Gate>
    </Page>
  );
}

function ButtonsForm({
  id,
  buttons,
  queue,
  ts,
  editing,
  onEdit,
}: {
  id: string;
  buttons: NonNullable<NonNullable<ReturnType<typeof useGate>['settings']>['buttons']>;
  queue: ReturnType<typeof useGate>['queue'];
  ts: string | null;
  editing: ButtonKey | null;
  onEdit: (k: ButtonKey | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith('vi');
  const { c } = useM3();
  // Call button 2 is not offered: Navi devices only use SOS and call button 1.
  const available: ButtonKey[] = (['sos', 'call1'] as const).filter(k => Boolean(buttons[k]));
  const selected: ButtonKey = editing ?? available[0] ?? 'sos';
  const cur = buttons[selected];

  const [enabled, setEnabled] = useState(cur?.enabled ?? true);
  const [trigger, setTrigger] = useState<'long' | 'double'>(cur?.trigger ?? 'long');
  const [tenths, setTenths] = useState(cur?.tenths ?? (cur?.trigger === 'double' ? 5 : 20));
  const [task, setTask] = useState(cur?.task ?? (selected === 'sos' ? 15 : 1));
  const [feedback, setFeedback] = useState(cur?.feedback ?? 3);
  const [picker, setPicker] = useState<'trigger' | 'task' | 'feedback' | null>(null);
  const { busy, save } = useSmartSave(id, `buttons:${selected}`, ['set_buttons']);

  const openButton = (k: ButtonKey) => {
    const b = buttons[k];
    setEnabled(b?.enabled ?? true);
    const tr = b?.trigger ?? 'long';
    setTrigger(tr);
    setTenths(b?.tenths ?? (tr === 'double' ? 5 : 20));
    setTask(b?.task ?? (k === 'sos' ? 15 : 1));
    setFeedback(b?.feedback ?? 3);
    onEdit(k);
  };

  const buttonLabel: Record<ButtonKey, string> = {
    sos: t('sm_btn_sos'),
    call1: t('sm_btn_call1'),
    call2: t('sm_btn_call2'),
  };

  // Level 1: Smart Locator Buttons list
  if (!editing) {
    return (
      <FormBox>
        <QueueCard id={id} entries={queue} />
        <ReadLine ts={ts} />
        <Group>
          {available.map(k => {
            const b = buttons[k];
            const bTrigger = b?.trigger ?? 'long';
            const bFeedback = b?.feedback ?? 3;
            const bEnabled = b?.enabled ?? true;
            return (
              <Pressable
                key={k}
                onPress={() => openButton(k)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 16,
                  paddingVertical: 14,
                  gap: 14,
                }}
              >
                <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.primaryContainer, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={k === 'sos' ? 'alert-octagon-outline' : 'phone-outline'} size={22} color={c.primary} />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <T variant="titleMedium" color={c.title}>{buttonLabel[k]}</T>
                    {!bEnabled ? (
                      <T variant="labelMedium" color={c.onSurfaceVariant}>{isVi ? 'Đã tắt' : 'Off'}</T>
                    ) : null}
                  </View>
                  <T variant="bodySmall" color={c.onSurfaceVariant}>
                    {isVi ? 'Kiểu bấm' : 'Trigger mode'}: <T variant="bodySmall" color={c.primary}>{triggerLabel(bTrigger, isVi)}</T>
                  </T>
                  <T variant="bodySmall" color={c.onSurfaceVariant}>
                    {isVi ? 'Phản hồi' : 'Feedback'}: <T variant="bodySmall" color={c.primary}>{feedbackLabel(bFeedback, isVi)}</T>
                  </T>
                </View>
                <Icon name="chevron-right" size={22} color={c.onSurfaceVariant} />
              </Pressable>
            );
          })}
        </Group>
      </FormBox>
    );
  }

  // Level 2: Smart Locator Button Detail Editor
  const minT = trigger === 'double' ? 1 : 10;
  const maxT = trigger === 'double' ? 20 : 100;
  const stepT = trigger === 'double' ? 1 : 5;

  const sendSave = (confirmDisable?: boolean) => {
    const clampedTenths = Math.max(minT, Math.min(maxT, tenths));
    void save([[
      'set_buttons',
      {
        button: selected,
        enabled,
        trigger,
        tenths: clampedTenths,
        task,
        feedback,
        ...(confirmDisable ? { confirm_disable: true } : {}),
      },
    ]]).then(ok => {
      if (ok) onEdit(null);
    });
  };

  const onSave = () => {
    const disablesSos = selected === 'sos' && (!enabled || task !== 15);
    if (disablesSos) {
      Alert.alert(t('sm_btn_sos_disable_title'), t('sm_btn_sos_disable_body'), [
        { text: t('sm_cancel'), style: 'cancel' },
        { text: t('sm_confirm_action'), style: 'destructive', onPress: () => sendSave(true) },
      ]);
      return;
    }
    sendSave();
  };

  const taskOptions = [
    { label: taskLabel(0, isVi), value: 0 },
    ...Array.from({ length: 10 }, (_, idx) => ({ label: taskLabel(idx + 1, isVi), value: idx + 1 })),
    { label: taskLabel(15, isVi), value: 15 },
  ];

  const feedbackOptions = [0, 1, 2, 3].map(v => ({ label: feedbackLabel(v, isVi), value: v }));
  const triggerOptions: { label: string; value: 'long' | 'double' }[] = [
    { label: triggerLabel('long', isVi), value: 'long' },
    { label: triggerLabel('double', isVi), value: 'double' },
  ];

  return (
    <FormBox>
      <Group>
        <ChoiceRow
          label={isVi ? 'Kiểu bấm' : 'Trigger mode'}
          value={triggerLabel(trigger, isVi)}
          onPress={() => setPicker('trigger')}
        />
        <ChoiceRow
          label={isVi ? 'Chức năng' : 'Task'}
          value={taskLabel(task, isVi)}
          onPress={() => setPicker('task')}
        />
        <SliderRow
          label={isVi ? 'Thời gian' : 'Time'}
          value={Math.max(minT, Math.min(maxT, tenths))}
          min={minT}
          max={maxT}
          step={stepT}
          format={v => t('seconds_n', { n: (v / 10).toFixed(1) })}
          onChange={setTenths}
        />
        <ChoiceRow
          label={isVi ? 'Phản hồi' : 'Feedback'}
          value={feedbackLabel(feedback, isVi)}
          onPress={() => setPicker('feedback')}
        />
        <SwitchRow label={isVi ? 'Bật' : 'Enable'} value={enabled} onChange={setEnabled} />
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={busy} onPress={onSave} />
      </StickyFooter>

      <OptionPickerSheet
        visible={picker === 'trigger'}
        title={isVi ? 'Kiểu bấm' : 'Trigger mode'}
        value={trigger}
        options={triggerOptions}
        onSelect={v => {
          setTrigger(v);
          setTenths(v === 'double' ? Math.min(20, Math.max(1, tenths)) : Math.min(100, Math.max(10, tenths)));
        }}
        onClose={() => setPicker(null)}
      />
      <OptionPickerSheet
        visible={picker === 'task'}
        title={isVi ? 'Chức năng' : 'Task'}
        value={task}
        options={taskOptions}
        onSelect={setTask}
        onClose={() => setPicker(null)}
      />
      <OptionPickerSheet
        visible={picker === 'feedback'}
        title={isVi ? 'Phản hồi' : 'Feedback'}
        value={feedback}
        options={feedbackOptions}
        onSelect={setFeedback}
        onClose={() => setPicker(null)}
      />
    </FormBox>
  );
}

// ---------- Medical ID ----------

export function MedicalIdScreen({ id, title }: { id: string; title: string }) {
  const gate = useGate(id, ['medical_id']);
  return (
    <Page title={title} right={<RefreshAction id={id} />}>
      <Gate id={id} state={gate.state} refetch={gate.refetch}>
        {gate.settings ? (
          <MedicalIdForm
            id={id}
            initial={gate.settings.medical_id}
            queue={gate.queue.filter(e => e.name === 'set_medical_id')}
            ts={gate.ts}
          />
        ) : null}
      </Gate>
    </Page>
  );
}

function MedicalIdForm({
  id,
  initial,
  queue,
  ts,
}: {
  id: string;
  initial: NonNullable<ReturnType<typeof useGate>['settings']>['medical_id'];
  queue: ReturnType<typeof useGate>['queue'];
  ts: string | null;
}) {
  const { t } = useTranslation();
  const [height, setHeight] = useState(initial?.height_cm ?? 165);
  const [weight, setWeight] = useState(initial?.weight_kg ?? 60);
  const [blood, setBlood] = useState<'O' | 'B' | 'A' | 'AB' | 'none'>(
    (['O', 'B', 'A', 'AB', 'none'].includes(initial?.blood_type ?? '') ? initial!.blood_type : 'none') as
      | 'O'
      | 'B'
      | 'A'
      | 'AB'
      | 'none',
  );
  const [rh, setRh] = useState<'positive' | 'negative'>(initial?.rh === 'negative' ? 'negative' : 'positive');
  const [sex, setSex] = useState<'male' | 'female' | 'none'>(
    initial?.sex === 'male' || initial?.sex === 'female' ? initial.sex : 'none',
  );
  const [birthday, setBirthday] = useState(initial?.birthday ?? '');
  const { busy, save } = useSmartSave(id, 'medicalId', ['set_medical_id']);

  const onSave = () => {
    const bday = birthday.trim();
    if (bday && !/^\d{4}-\d{2}-\d{2}$/.test(bday)) {
      notify(t('sm_med_birthday'));
      return;
    }
    void save([[
      'set_medical_id',
      {
        height_cm: height,
        weight_kg: weight,
        blood_type: blood,
        rh,
        sex,
        birthday: bday,
      },
    ]]);
  };

  return (
    <FormBox>
      <QueueCard id={id} entries={queue} />
      <ReadLine ts={ts} />
      <Group>
        <StepperRow label={t('sm_med_height')} value={height} min={50} max={250} step={1} unit="cm" onChange={setHeight} />
        <StepperRow label={t('sm_med_weight')} value={weight} min={20} max={255} step={1} unit="kg" onChange={setWeight} />
        <ChoiceChips
          label={t('sm_med_blood')}
          value={blood}
          options={[
            { label: 'O', value: 'O' },
            { label: 'A', value: 'A' },
            { label: 'B', value: 'B' },
            { label: 'AB', value: 'AB' },
            { label: '—', value: 'none' },
          ]}
          onChange={setBlood}
        />
        <ChoiceChips
          label={t('sm_med_rh')}
          value={rh}
          options={[
            { label: 'Rh+', value: 'positive' },
            { label: 'Rh−', value: 'negative' },
          ]}
          onChange={setRh}
        />
        <ChoiceChips
          label={t('sm_med_sex')}
          value={sex}
          options={[
            { label: 'M', value: 'male' },
            { label: 'F', value: 'female' },
            { label: '—', value: 'none' },
          ]}
          onChange={setSex}
        />
        <InputRow label={t('sm_med_birthday')} value={birthday} onChange={v => setBirthday(v.slice(0, 10))} />
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={busy} onPress={onSave} />
      </StickyFooter>
    </FormBox>
  );
}

// ---------- Admin-only Device Actions (Reboot / Shutdown / Clear GPS) ----------

export function AdminDeviceActionScreen({
  id,
  title,
  command,
}: {
  id: string;
  title: string;
  command: 'reboot' | 'shutdown' | 'clear_gps';
}) {
  const { t } = useTranslation();
  const { c } = useM3();
  const { account } = useAccount();
  const api = useApi();
  const [busy, setBusy] = useState(false);

  const allowed = !account || isAdmin(account);
  const descKey =
    command === 'reboot' ? 'sm_reboot_desc' : command === 'shutdown' ? 'sm_shutdown_desc' : 'sm_cleargps_desc';

  const run = () => {
    Alert.alert(title, t(descKey), [
      { text: t('sm_cancel'), style: 'cancel' },
      {
        text: t('sm_confirm_action'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setBusy(true);
            try {
              const r = await api.command(id, command, {});
              notify(r.queued ? t('sm_saved_queued') : t('sm_saved_now'));
            } catch (e) {
              notify(errorMessage(t, e));
            } finally {
              setBusy(false);
            }
          })();
        },
      },
    ]);
  };

  return (
    <Page title={title}>
      {!allowed ? (
        <Message>{t('sm_admin_only')}</Message>
      ) : (
        <FormBox>
          <NoteText>{t(descKey)}</NoteText>
          <Button
            mode="contained"
            buttonColor={command === 'reboot' ? c.primary : c.error}
            textColor={command === 'reboot' ? c.onPrimary : c.onError}
            loading={busy}
            disabled={busy}
            onPress={run}
            style={{ borderRadius: SHAPE.md, marginTop: 8 }}
            contentStyle={{ height: 48 }}
          >
            {title}
          </Button>
        </FormBox>
      )}
    </Page>
  );
}
