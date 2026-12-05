// "Ring": the server's `find` command makes a device beep so you can tell which one it is. Never changes a setting.
import { useTranslation } from 'react-i18next';

import { WatchOfflineError } from '@/commands/flows';
import { jobKey, runJob, useJob } from '@/commands/jobs';
import { commandErrorText } from '@/commands/useCommand';
import { toast } from '@/components/Toast';
import { useApi } from '@/session/session';

const isBusy = (e: unknown) => e instanceof Error && e.message === 'busy';

export function useRingDevice(id: string) {
  const { t } = useTranslation();
  const api = useApi();
  const key = jobKey(id, 'find');
  const job = useJob(key);
  const ring = () =>
    runJob(key, async () => {
      const r = await api.command(id, 'find', {});
      if (!r.sent) throw new WatchOfflineError();
      return 'sent';
    }).catch(e => (isBusy(e) ? undefined : toast(commandErrorText(t, e), true)));
  return { ring, ringing: job?.state === 'running', done: job?.state === 'done' };
}
