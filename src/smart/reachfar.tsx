// ReachFar watches in the Smart kit: the two settings the server can send them (fall alarm, SOS numbers). Current values
// come from what the watch last reported (`/api/state`); a value never reported shows as unknown and nothing is guessed.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { sendAndConfirm } from '@/commands/flows';
import { jobKey, runJob, useJob } from '@/commands/jobs';
import { invalidateWatch, useWatchState } from '@/hooks/queries';
import { cleanPhone, isPhone, settingsFromState } from '@/lib/watchSettings';
import { useApi } from '@/session/session';

import { useDiscardGuard } from './guards';
import { FormBox, Group, InputRow, NoteText, Page, SaveButton, SwitchRow } from './kit';
import { errorText, notify } from './save';

function useReachfarSend(id: string, form: string) {
  const { t } = useTranslation();
  const api = useApi();
  const qc = useQueryClient();
  const key = jobKey(id, `smart:rf:${form}`);
  const busy = useJob(key)?.state === 'running';
  const send = <C extends 'fall' | 'sos'>(command: C, args: Parameters<typeof sendAndConfirm<C>>[3]) =>
    runJob<'ok' | 'wait'>(key, () => sendAndConfirm(api, id, command, args), { keepMs: 4000, onDone: () => void invalidateWatch(qc, id) }).then(
      outcome => { notify(t(outcome === 'ok' ? 'sm_saved' : 'sm_sent')); return true; },
      e => { if (!(e instanceof Error && e.message === 'busy')) notify(errorText(t, e)); return false; },
    );
  return { send, busy };
}

export function ReachfarFall({ id, title }: { id: string; title: string }) {
  const { t } = useTranslation();
  const known = settingsFromState(useWatchState(id).data).fall?.value ?? null;
  const [on, setOn] = useState<boolean | null>(null);
  const [call, setCall] = useState<boolean | null>(null);
  const curOn = on ?? known?.on ?? false;
  const curCall = call ?? known?.call ?? false;
  const dirty = on !== null || call !== null;
  const { send, busy } = useReachfarSend(id, 'fall');
  const allowLeave = useDiscardGuard(dirty);
  return (
    <Page title={title}>
      <FormBox>
        <Group>
          <SwitchRow label={t('sm_rf_fall_on')} value={curOn} onChange={setOn} />
          <SwitchRow label={t('sm_rf_fall_call')} value={curCall} onChange={setCall} disabled={!curOn} />
        </Group>
        {!known ? <NoteText>{t('sm_rf_unknown')}</NoteText> : null}
        <SaveButton label={t('sm_save')} busy={busy} onPress={() => {
          if (!dirty) return notify(t('sm_saved'));
          void send('fall', { on: curOn ? 1 : 0, call: curCall ? 1 : 0 }).then(ok => { if (ok) { allowLeave(); setOn(null); setCall(null); } });
        }} />
      </FormBox>
    </Page>
  );
}

export function ReachfarContacts({ id, title }: { id: string; title: string }) {
  const { t } = useTranslation();
  const known = settingsFromState(useWatchState(id).data).sos?.value ?? null;
  const [edit, setEdit] = useState<[string, string, string] | null>(null);
  const nums = edit ?? known ?? ['', '', ''];
  const clean = nums.map(cleanPhone);
  const bad = clean.some(n => n && !isPhone(n));
  const { send, busy } = useReachfarSend(id, 'sos');
  const allowLeave = useDiscardGuard(edit !== null);
  const set = (i: number, v: string) => setEdit(nums.map((n, k) => (k === i ? v : n)) as [string, string, string]);
  return (
    <Page title={title}>
      <FormBox>
        <Group>
          {nums.map((n, i) => (
            <InputRow key={i} label={t('sm_rf_sos_n', { n: i + 1 })} value={n} onChange={v => set(i, v.slice(0, 20))} keyboardType="phone-pad" placeholder="09xx xxx xxx" />
          ))}
        </Group>
        <NoteText>{known ? t('sm_rf_sos_note') : t('sm_rf_unknown')}</NoteText>
        <SaveButton label={t('sm_save')} busy={busy} onPress={() => {
          if (bad) return notify(t('phone_err'));
          if (!edit) return notify(t('sm_saved'));
          void send('sos', { n1: clean[0]!, n2: clean[1]!, n3: clean[2]! }).then(ok => { if (ok) { allowLeave(); setEdit(null); } });
        }} />
      </FormBox>
    </Page>
  );
}
