// The generic settings screens: the row forms, the menu and device information (Material Design 3).
import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator, View } from 'react-native';
import { Button } from 'react-native-paper';

import type { EviewSettings, QueueEntry } from '@/api/schemas';
import { qk, useDevice, useDeviceSettings } from '@/hooks/queries';
import { useApi } from '@/session/session';

import { fmtDateTime, signalQuality, utcLabel } from './format';
import { FORMS, type Field, type FormSpec, type Values } from './forms';
import { deviceTitle, useSmartDevice } from './hooks';
import { useDiscardGuard } from './guards';
import { ChoiceRow, FormBox, Group, IconBtn, LinkText, Message, ModeListCard, NoteText, Page, PresetFieldRow, SaveButton, SliderRow, Spinner, StepperRow, StickyFooter, SwitchRow, T } from './kit';
import { useM3 } from './m3';
import { notify, useReadDevice, useSmartSave } from './save';

/** What a settings screen needs before it can show values: the device reported them, or it says why not. */
export function useGate(id: string, needs: (keyof EviewSettings)[]) {
  const q = useDeviceSettings(id);
  const s = q.data?.settings;
  const state: 'loading' | 'error' | 'unread' | 'missing' | 'ready' =
    q.isPending ? 'loading' : q.error && !q.data ? 'error' : !q.data?.ts ? 'unread' : s && needs.some(k => s[k] !== undefined) ? 'ready' : 'missing';
  return { state, settings: s, online: q.data?.online ?? true, refetch: q.refetch, ts: q.data?.ts ?? null, queue: q.data?.queue ?? [] };
}

export function Gate({ id, state, refetch, children }: { id: string; state: ReturnType<typeof useGate>['state']; refetch: () => unknown; children: ReactNode }) {
  const { t } = useTranslation();
  const reader = useReadDevice(id);
  if (state === 'loading') return <Spinner label={t('loading')} />;
  if (state === 'error') return <><Message>{t('sm_err_generic')}</Message><LinkText label={t('sm_retry')} onPress={() => void refetch()} /></>;
  if (state === 'unread') return <><Message>{t('sm_unread')}</Message><LinkText label={t('sm_read_device')} onPress={() => void reader.read()} busy={reader.busy} /></>;
  if (state === 'missing') return <Message>{t('sm_not_reported')}</Message>;
  return <>{children}</>;
}

/** Header action: ask the device to report all its settings again. */
export function RefreshAction({ id }: { id: string }) {
  const { t } = useTranslation();
  const reader = useReadDevice(id);
  if (reader.busy) return <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator accessibilityLabel={t('loading')} /></View>;
  return <IconBtn icon="refresh" label={t('sm_refresh')} onPress={() => void reader.read()} />;
}

export const ReadLine = ({ ts }: { ts: string | null }) => (ts ? <ReadAt ts={ts} /> : null);
function ReadAt({ ts }: { ts: string }) {
  const { t } = useTranslation();
  return <NoteText>{t('sm_read_at', { when: fmtDateTime(ts) })}</NoteText>;
}

/** Changes the server is holding for an offline device (it sends them when the device reconnects), with a Cancel each. */
export function QueueCard({ id, entries }: { id: string; entries: QueueEntry[] }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const api = useApi();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  if (!entries.length) return null;
  const cancel = async (key: string) => {
    setBusy(key);
    try {
      notify(t((await api.queueCancel(id, key)) ? 'sm_q_cancelled' : 'sm_q_gone'));
    } catch {
      notify(t('sm_err_generic'));
    } finally {
      setBusy(null);
      void qc.invalidateQueries({ queryKey: qk.settings(id) });
    }
  };
  return (
    <View style={{ gap: 8 }}>
      <T variant="titleSmall" color={c.primary} style={{ paddingHorizontal: 4 }}>{t('sm_q_title')}</T>
      <Group>
        {entries.map(e => (
          <View key={e.key} style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 4, minHeight: 56 }}>
            <T variant="bodyMedium" style={{ flex: 1 }}>{t('sm_q_item', { when: fmtDateTime(e.at) })}</T>
            <Button mode="text" onPress={() => void cancel(e.key)} loading={busy === e.key} disabled={busy !== null} accessibilityLabel={t('sm_q_cancel')}>{t('sm_q_cancel')}</Button>
          </View>
        ))}
      </Group>
    </View>
  );
}

function renderField(f: Exclude<Field, { kind: 'note' | 'modes' }>, values: Values, set: (id: string, v: number | boolean) => void, t: (k: string) => string, off: boolean) {
  switch (f.kind) {
    case 'switch':
      return <SwitchRow key={`${f.kind}:${f.id}`} label={t(f.label)} value={!!values[f.id]} onChange={v => set(f.id, v)} disabled={off || f.disabled} />;
    case 'stepper':
      return <StepperRow key={`${f.kind}:${f.id}`} label={t(f.label)} value={Number(values[f.id])} min={f.min} max={f.max} step={f.step} unit={f.unit} format={f.format} onChange={v => set(f.id, v)} disabled={off || f.disabled} />;
    case 'slider':
      return <SliderRow key={`${f.kind}:${f.id}`} label={t(f.label)} value={Number(values[f.id])} min={f.min} max={f.max} step={f.step} format={f.format} ends={f.ends ? [t(f.ends[0]), t(f.ends[1])] : undefined} caption={f.caption ? t(f.caption) : undefined} onChange={v => set(f.id, v)} disabled={off || f.disabled} />;
    case 'presets':
      return <PresetFieldRow key={`${f.kind}:${f.id}`} label={t(f.label)} value={Number(values[f.id])} options={f.options} onChange={v => set(f.id, v)} disabled={off || f.disabled} />;
  }
}

export function FormScreen({ id, formKey, title }: { id: string; formKey: string; title: string }) {
  const { t } = useTranslation();
  const spec: FormSpec | undefined = FORMS[formKey];
  const gate = useGate(id, spec?.needs ?? []);
  if (!spec) return <Page title={title}><Message>{t('sm_soon_body')}</Message></Page>;
  return (
    <Page title={title} right={<RefreshAction id={id} />}>
      <Gate id={id} state={gate.state} refetch={gate.refetch}>
        {gate.settings ? <FormBody id={id} formKey={formKey} spec={spec} settings={gate.settings} online={gate.online} ts={gate.ts} queue={gate.queue.filter(e => spec.names.includes(e.name as never))} /> : null}
      </Gate>
    </Page>
  );
}

function FormBody({ id, formKey, spec, settings, online, ts, queue }: { id: string; formKey: string; spec: FormSpec; settings: EviewSettings; online: boolean; ts: string | null; queue: QueueEntry[] }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const initial = useMemo(() => spec.read(settings), [spec, settings]);
  const [edits, setEdits] = useState<Values>({});
  const { save, busy } = useSmartSave(id, formKey, spec.names);
  const values: Values = { ...initial, ...edits };
  const dirty = Object.keys(edits).some(k => edits[k] !== initial[k]);
  const problem = spec.validate?.(values, settings) ?? null;
  const [sent, setSent] = useState(false);
  useDiscardGuard(dirty && !sent);
  const set = (key: string, v: number | boolean) => { setSent(false); setEdits(e => ({ ...e, [key]: v })); };
  const fields = spec.fields(settings, values);
  const rows = fields.filter((f): f is Exclude<Field, { kind: 'note' | 'modes' }> => f.kind !== 'note' && f.kind !== 'modes');
  const notes = fields.filter((f): f is Extract<Field, { kind: 'note' }> => f.kind === 'note');
  const modeCards = fields.filter((f): f is Extract<Field, { kind: 'modes' }> => f.kind === 'modes');
  const onSave = () => {
    if (problem) return notify(t(problem));
    if (!dirty) return notify(t('sm_nothing'));
    void save(spec.commands(values, initial, settings)).then(o => { if (o !== 'error') setSent(true); });
  };
  return (
    <FormBox>
      <QueueCard id={id} entries={queue} />
      <ReadLine ts={ts} />
      {/* Fields stay editable while a save is on its way; the new values already show. */}
      <Group>{rows.map(f => renderField(f, values, set, t, false))}</Group>
      {notes.map(n => <NoteText key={n.id}><T variant="bodySmall" color={n.tone === 'error' ? c.error : c.onSurfaceVariant}>{t(n.label)}</T></NoteText>)}
      {modeCards.map(m => (
        <ModeListCard
          key={`modes:${m.id}`}
          title={t(m.label)}
          value={Number(values[m.id])}
          options={m.options.map(o => ({
            value: o.value,
            label: t(o.label, { n: o.value }),
            note: t(o.note),
            disabled: o.disabled,
            disabledNote: o.disabledNote ? t(o.disabledNote) : undefined,
            children: o.fields?.length ? <>{o.fields.map(f => renderField(f, values, set, t, false))}</> : undefined,
          }))}
          onChange={v => set(m.id, v)}
        />
      ))}
      {problem && problem !== 'sm_wm_unsupported' ? <NoteText><T variant="bodySmall" color={c.error}>{t(problem)}</T></NoteText> : null}
      {!online ? <NoteText>{t('sm_offline_queue')}</NoteText> : null}
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={busy} onPress={onSave} />
      </StickyFooter>
    </FormBox>
  );
}

/** Motion/No Motion Alarm: two rows that open their own forms. */
export function MotionMenu({ id, title }: { id: string; title: string }) {
  const { t } = useTranslation();
  const go = (key: string) => router.push({ pathname: '/smart/device/[id]/settings/[key]', params: { id, key } });
  return (
    <Page title={title}>
      <FormBox>
        <Group>
          <ChoiceRow label={t('sm_motion_alarm')} value="" onPress={() => go('motionAlarm')} />
          <ChoiceRow label={t('sm_nomotion_alarm')} value="" onPress={() => go('noMotionAlarm')} />
        </Group>
      </FormBox>
    </Page>
  );
}

/** Device Information: what the server knows about the device, one row each. */
export function DeviceInfo({ id, title }: { id: string; title: string }) {
  const { t } = useTranslation();
  const { device } = useSmartDevice(id);
  const detail = useDevice(id);
  const settings = useDeviceSettings(id).data;
  if (!device) return <Page title={title}><Message>{t('sm_device_missing')}</Message></Page>;
  const none = '—';
  const rows: [string, string][] = [
    [t('sm_ci_name'), deviceTitle(device)],
    [t('sm_imei'), device.imei ?? device.id],
    [t('sm_model'), device.model ?? none],
    [t('sm_firmware'), device.firmware ?? none],
    [t('sm_ci_battery'), device.battery === null ? none : `${device.battery}%`],
    [t('sm_ci_quality'), signalQuality(detail.data?.last_report?.gsm)],
    [t('sm_ci_mode'), settings?.settings.report?.mode ? t('sm_mode_n', { n: settings.settings.report.mode }) : none],
    [t('sm_tz'), settings?.settings.timezone?.minutes != null ? utcLabel(settings.settings.timezone.minutes) : none],
    [t('sm_last_contact'), fmtDateTime(device.last_seen) || none],
  ];
  return (
    <Page title={title}>
      <FormBox>
        <Group>{rows.map(([label, value]) => <ChoiceRow key={label} label={label} value={value} />)}</Group>
      </FormBox>
    </Page>
  );
}
