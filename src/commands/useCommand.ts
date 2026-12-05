// Connects a settings control to a command job: optimistic value while sending, the status line under the control,
// a revert (the control falls back to the last known state) and an error toast when sending fails.
import { useQueryClient } from '@tanstack/react-query';
import { useReducer } from 'react';
import { useTranslation } from 'react-i18next';

import type { CommandArgs, CommandName } from '@/api/client';
import { isApiError } from '@/api/errors';
import type { LineTone } from '@/components/parts';
import { isSafetyVariant } from '@/config/variant';
import { toast } from '@/components/Toast';
import { invalidateWatch, useDeviceSettings } from '@/hooks/queries';
import { errorMessage, type T } from '@/lib/format';
import type { Family } from '@/lib/family';
import type { Known } from '@/lib/watchSettings';
import { useApi } from '@/session/session';

import { canSendOverBluetooth } from './bleBuild';
import { BluetoothError } from './bluetooth';
import { DeviceRefusedError, sendAndConfirm, sendAndConfirmEview, WatchOfflineError } from './flows';
import { getJob, getJobGeneration, jobKey, optimisticSettings as desired, runJob, useJob, type JobStatus } from './jobs';
import { stage, useStagedFailures, useStagedItem } from './staged';

/** Commands that are actions, not settings: they run at once even where settings wait for Lưu. */
const IMMEDIATE = new Set<string>(['config_read', 'reboot']);

export function commandErrorText(t: T, e: unknown) {
  if (e instanceof WatchOfflineError) return t('offline_err');
  if (e instanceof DeviceRefusedError) return t('ev_refused');
  if (e instanceof BluetoothError) return t(`bt_err_${e.reason}`);
  // EView: a settings change before the device ever reported its settings (EVIEW.md §5).
  if (isApiError(e) && e.status === 409) return t('ev_read_first');
  return errorMessage(t, e);
}

export function statusText(
  t: T,
  job: JobStatus | undefined,
  known: Known<unknown> | undefined,
): { text: string | null; tone: LineTone } {
  if (job?.state === 'running') return { text: t('setting_pending'), tone: 'busy' };
  if (job?.state === 'done') {
    if (job.result === 'ok') return { text: t('saved'), tone: 'ok' };
    if (job.result === 'queued') return { text: t('ev_queued'), tone: 'warn' };
    return { text: t('not_confirmed'), tone: 'warn' };
  }
  if (job?.state === 'error' && job.error instanceof DeviceRefusedError) return { text: t('ev_refused'), tone: 'warn' };
  if (known === undefined) return { text: null, tone: 'muted' };
  if (!known) return { text: t('unknown'), tone: 'muted' };
  return { text: null, tone: 'muted' };
}

export function useSettingCommand<V>(device: string, name: string, known?: Known<V>, family: Family = 'reachfar') {
  const { t } = useTranslation();
  const api = useApi();
  const qc = useQueryClient();
  const key = jobKey(device, name);
  // `desired` is a plain map: re-render by hand once an optimistic value is dropped.
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const job = useJob(key);
  const staged = useStagedItem(key);
  const failedToSend = useStagedFailures().has(key);
  // Navi Safety: EView and radar settings wait for the Lưu bar instead of going to the device as they are changed.
  const stageable = isSafetyVariant() && family !== 'reachfar';
  const settings = useDeviceSettings(family !== 'reachfar' ? device : undefined);
  const queued = settings.data?.queue.find(entry => entry.name === name || entry.key === name);
  const currentJob = job?.state === 'done' && job.result === 'queued' && !queued ? undefined : job;
  const pending = (currentJob && currentJob.state !== 'error' || queued) && desired.has(key) ? (desired.get(key) as V) : undefined;
  const queuedValue = queued && known?.value && typeof known.value === 'object' && !Array.isArray(known.value)
    ? Object.fromEntries(Object.entries(known.value).map(([field, previous]) => {
      const next = queued.args[field];
      return [field, next === undefined ? previous : typeof previous === 'boolean' ? next === true || next === 1 || next === '1' || next === 'true' : typeof previous === 'number' ? Number.isFinite(Number(next)) ? Number(next) : previous : next];
    })) as V : undefined;

  function sendNow<C extends CommandName>(command: C, args: CommandArgs[C], value?: V, onError?: (e: unknown) => void) {
    if (getJob(key)?.state === 'running' || queued) return Promise.resolve('busy' as const);
    const startedIn = getJobGeneration();
    if (value !== undefined) desired.set(key, value);
    else desired.delete(key);
    let outcome = '';
    const flow = async () => {
      try {
        outcome = await (family !== 'reachfar' ? sendAndConfirmEview(api, device, command, args) : sendAndConfirm(api, device, command, args));
        return outcome;
      } finally {
        // The fresh read lands before the job is marked done, so the control never flips back to the old value in between.
        // After a sign-out or company switch nothing is refreshed: the ids no longer belong to this session.
        if (startedIn === getJobGeneration()) await invalidateWatch(qc, device);
      }
    };
    // Runs only while this session is current. The control shows the device's own value again once it is read back; an
    // unconfirmed ('wait') change must not keep the asked-for value on screen as if it had stuck.
    const onDone = () => {
      if (outcome !== 'queued' && desired.get(key) === value && getJob(key)?.state !== 'running') desired.delete(key);
      refresh();
    };
    return runJob(key, flow, { retainResults: ['wait', 'queued'], onDone }).catch(e => {
      onError?.(e);
      if (startedIn !== getJobGeneration()) return 'error' as const;
      desired.delete(key);
      if (e instanceof Error && e.message === 'busy') return 'busy' as const;
      toast(commandErrorText(t, e), true);
      return 'error' as const;
    });
  }

  function send<C extends CommandName>(command: C, args: CommandArgs[C], value?: V) {
    if (!stageable || IMMEDIATE.has(command)) return sendNow(command, args, value);
    if (getJob(key)?.state === 'running' || queued) return Promise.resolve('busy' as const);
    stage({
      key,
      device,
      value,
      original: known?.value,
      command: canSendOverBluetooth(command) ? command : undefined,
      args: canSendOverBluetooth(command) ? args : undefined,
      run: async () => {
        // The real error is kept so the Lưu bar can tell an offline device from one that refused the change.
        let failure: unknown;
        const result = await sendNow(command, args, value, e => { failure = e; });
        if (result === 'error' || result === 'busy') throw failure ?? new Error(result);
        return result;
      },
    });
    return Promise.resolve('staged' as const);
  }

  const waiting = staged && staged.value !== undefined ? (staged.value as V) : undefined;
  return {
    /** What the control should show: the change waiting for Lưu, else the value being sent, else the last known value. */
    value: waiting !== undefined ? waiting : queuedValue ?? (pending !== undefined ? pending : known?.value ?? null),
    busy: job?.state === 'running' || !!queued,
    status: staged ? { text: t(failedToSend ? 'setting_not_sent' : 'setting_staged'), tone: failedToSend ? 'warn' as const : 'busy' as const } : queued ? { text: t('setting_pending'), tone: 'busy' as const } : statusText(t, currentJob, known),
    send,
  };
}
