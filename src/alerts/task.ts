// Background alert check (WorkManager on Android, BGTaskScheduler on iOS; every ≥ 15 min, OS's choice). The task
// runs in a JS context without UI, so everything here is plain functions: session from secure storage, API client,
// MMKV, i18next. Must finish well within the OS limit (~30 s).
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { isApiError } from '@/api/errors';
import { initI18n, tr } from '@/i18n';
import { restoreApi } from '@/session/restore';
import { pushState } from '@/push/push';
import { prefsStore } from '@/storage/kv';

import { LAST_ERROR_KEY, runAlertCheck } from './check';
import { ensureChannels, postNotice } from './notify';
import { loadPrefs } from './prefs';

export const ALERT_TASK = 'navicare-alert-check';
/** When the OS last ran the check in the background (the foreground loop does not count). */
export const LAST_BG_KEY = 'alerts.lastBackground';

let running: Promise<number> | null = null;

const sessionKey = (s: { server: string | null; account?: { user: string } | null }) => `${s.server}|${s.account?.user ?? ''}`;

/** One alert check with the stored session. Returns the number of notifications posted. Never runs twice at once. */
export function checkAlertsNow(): Promise<number> {
  running ??= (async () => {
    try {
      initI18n();
      const session = await restoreApi();
      // Demo and fake data never notify, and there is nothing to check without a real account.
      if (!session || session.mode !== 'real') return 0;
      await ensureChannels(tr);
      const kv = prefsStore();
      const quiet = pushState()?.status === 'on';
      const who = sessionKey(session);
      const r = await runAlertCheck({
        api: session.api,
        kv,
        prefs: loadPrefs(kv),
        t: tr,
        notify: postNotice,
        quiet,
        // Signing out (or in as someone else) while the check runs: its results belong to the old account.
        active: async () => { const now = await restoreApi(); return !!now && now.mode === 'real' && sessionKey(now) === who; },
      });
      return r.posted;
    } catch (e) {
      // The session is gone: the background task has nobody to check for until the next sign-in registers it again.
      if (isApiError(e) && e.kind === 'auth') void unregisterAlertTask().catch(() => undefined);
      prefsStore().set(LAST_ERROR_KEY, isApiError(e) ? e.kind : e instanceof Error ? e.message : String(e));
      throw e;
    } finally {
      running = null;
    }
  })();
  return running;
}

// Must be defined at module scope (imported from the root layout), not inside a component.
TaskManager.defineTask(ALERT_TASK, async () => {
  try {
    prefsStore().set(LAST_BG_KEY, new Date().toISOString());
    await checkAlertsNow();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function registerAlertTask() {
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return false;
  if (!(await TaskManager.isTaskRegisteredAsync(ALERT_TASK))) {
    await BackgroundTask.registerTaskAsync(ALERT_TASK, { minimumInterval: 15 });
  }
  return true;
}

export async function unregisterAlertTask() {
  if (await TaskManager.isTaskRegisteredAsync(ALERT_TASK)) await BackgroundTask.unregisterTaskAsync(ALERT_TASK);
}
