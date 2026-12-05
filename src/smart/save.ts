// Sending commands and telling the user how it went, the way Smart-Locator does: a short native toast, no banners.
// Each command goes through the shared send flow (send, wait for the device's answer, wait for the read-back), so
// "Saved" means the device really has the value. Jobs keep running when the user leaves the screen.
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Linking } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { CommandName } from '@/api/client';
import { isApiError } from '@/api/errors';
import type { DeviceSettings } from '@/api/schemas';
import { DeviceRefusedError, locate, sendAndConfirmEview, WatchOfflineError, type EviewOutcome } from '@/commands/flows';
import { jobKey, runJob, useJob } from '@/commands/jobs';
import { invalidateWatch, qk, useDeviceSettings } from '@/hooks/queries';
import { useApi } from '@/session/session';

import type { ST } from './format';
import type { Cmd } from './forms';
import { notify } from './snack';

export { notify };

/** Opens the phone's dialler, or says why it can't. */
export function callNumber(t: ST, phone: string | null | undefined) {
  if (phone) void Linking.openURL(`tel:${phone}`);
  else notify(t('sm_call_none'));
}

export function errorText(t: ST, e: unknown): string {
  if (e instanceof WatchOfflineError) return t('sm_err_offline');
  if (e instanceof DeviceRefusedError) return t('sm_err_refused');
  if (isApiError(e)) {
    if (e.status === 403) return t('settings_not_allowed');
    if (e.status === 409) return t('sm_err_read_first');
    if (e.kind === 'auth') return t('sm_err_auth');
  }
  return t('sm_err_generic');
}

const isBusy = (e: unknown) => e instanceof Error && e.message === 'busy';

/** Best-effort optimistic merge of outgoing EView setting commands into cached DeviceSettings. */
function applyOptimisticCommands(prev: DeviceSettings | undefined, commands: Cmd[]): DeviceSettings | undefined {
  if (!prev) return prev;
  const next = { ...prev.settings } as Record<string, unknown>;
  for (const [cmd, rawArgs] of commands) {
    const args = (rawArgs ?? {}) as Record<string, unknown>;
    switch (cmd) {
      case 'set_fall': next.fall = { ...(next.fall as object), ...args }; break;
      case 'set_volume': next.volume = { ...(next.volume as object), ...args }; break;
      case 'set_low_battery': next.power = { ...(next.power as object), ...args }; break;
      case 'set_motion': next.motion = { ...(next.motion as object), ...args }; break;
      case 'set_no_motion': next.no_motion = { ...(next.no_motion as object), ...args }; break;
      case 'set_tilt': next.tilt = { ...(next.tilt as object), ...args }; break;
      case 'set_overspeed': next.overspeed = { ...(next.overspeed as object), ...args }; break;
      case 'set_mode': next.mode = { ...(next.mode as object), ...args }; break;
      case 'set_timezone': next.timezone = { ...(next.timezone as object), ...args }; break;
      case 'set_sos': next.sos = { ...(next.sos as object), ...args }; break;
      case 'set_phone_switches': next.phone_switches = { ...(next.phone_switches as object), ...args }; break;
      case 'set_switches': next.switches = { ...(next.switches as object), ...args }; break;
      case 'set_dnd': next.dnd = { ...(next.dnd as object), ...args }; break;
      case 'set_continue_locate': next.continue_locate = { ...(next.continue_locate as object), ...args }; break;
      case 'set_welfare': next.welfare = { ...(next.welfare as object), ...args }; break;
      case 'set_heart_rate': next.heart_rate = { ...(next.heart_rate as object), ...args }; break;
      case 'set_spo2': next.spo2 = { ...(next.spo2 as object), ...args }; break;
      case 'set_name_in_sms': next.name_in_sms = { ...(next.name_in_sms as object), ...args }; break;
      case 'set_medical_id': next.medical_id = { ...(next.medical_id as object), ...args }; break;
      default: break;
    }
  }
  return { ...prev, settings: next as DeviceSettings['settings'] };
}

export function useSmartSave(id: string, form: string, names: CommandName[]) {
  const { t } = useTranslation();
  const api = useApi();
  const qc = useQueryClient();
  const settings = useDeviceSettings(id);
  const key = jobKey(id, `smart:${form}`);
  const job = useJob(key);
  const queued = !!settings.data?.queue.some(q => names.includes(q.name as CommandName));
  const busy = job?.state === 'running' || queued;

  const save = (commands: Cmd[]) => {
    const prev = qc.getQueryData<DeviceSettings>(qk.settings(id));
    if (prev) qc.setQueryData(qk.settings(id), applyOptimisticCommands(prev, commands));
    return runJob<EviewOutcome>(
      key,
      async () => {
        let outcome: EviewOutcome = 'ok';
        for (const [command, args] of commands) {
          const r = await sendAndConfirmEview(api, id, command, args as never);
          if (r === 'queued') outcome = 'queued';
          else if (r === 'wait' && outcome === 'ok') outcome = 'wait';
        }
        return outcome;
      },
      { keepMs: 4000, onDone: () => void invalidateWatch(qc, id) },
    ).then(
      outcome => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        notify(t(outcome === 'ok' ? 'sm_saved' : outcome === 'queued' ? 'sm_queued' : 'sm_sent'));
        return outcome;
      },
      e => {
        if (prev) qc.setQueryData(qk.settings(id), prev);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
        if (!isBusy(e)) notify(errorText(t, e));
        return 'error' as const;
      },
    );
  };

  return { save, busy };
}

/** Asks the device to report all its settings again (the vendor reads them when a screen opens). */
export function useReadDevice(id: string) {
  const { t } = useTranslation();
  const api = useApi();
  const qc = useQueryClient();
  const key = jobKey(id, 'smart:read');
  const job = useJob(key);
  const read = () =>
    runJob<EviewOutcome>(key, () => sendAndConfirmEview(api, id, 'config_read', {}), { keepMs: 2000, onDone: () => void invalidateWatch(qc, id) }).then(
      outcome => notify(t(outcome === 'queued' ? 'sm_queued' : outcome === 'wait' ? 'sm_sent' : 'sm_read_ok')),
      e => { if (!isBusy(e)) notify(errorText(t, e)); },
    );
  return { read, busy: job?.state === 'running' };
}

/** Single Locate, Continue Locate and Find the Device for one device. */
export function useDeviceActions(id: string) {
  const { t } = useTranslation();
  const api = useApi();
  const qc = useQueryClient();
  const locateKey = jobKey(id, 'locate');
  const trackKey = jobKey(id, 'track');
  const findKey = jobKey(id, 'find');
  const locating = useJob(locateKey)?.state === 'running';
  const tracking = useJob(trackKey)?.state === 'running';

  const send = (key: string, command: 'track' | 'find', done: string) =>
    runJob(key, async () => {
      const r = await api.command(id, command, {});
      if (r.queued) return 'queued';
      if (!r.sent) throw new WatchOfflineError();
      return 'sent';
    }).then(
      outcome => notify(t(outcome === 'queued' ? 'sm_queued' : done)),
      e => { if (!isBusy(e)) notify(errorText(t, e)); },
    );

  return {
    busy: locating || tracking,
    single: () =>
      runJob<'fresh' | 'unchanged' | 'no_answer'>(locateKey, () => locate(api, id), { keepMs: 3000, onDone: () => void invalidateWatch(qc, id) }).then(
        outcome => notify(t(outcome === 'fresh' ? 'sm_loc_ok' : outcome === 'unchanged' ? 'sm_loc_same' : 'sm_loc_none')),
        e => { if (!isBusy(e)) notify(errorText(t, e)); },
      ),
    continuous: () => send(trackKey, 'track', 'sm_track_sent'),
    find: () => send(findKey, 'find', 'sm_find_sent'),
  };
}
