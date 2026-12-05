// Stage 1: a device that connects for the first time has no company. Only a platform administrator looking at the whole
// platform gives it one (or removes it). The company then assigns a wearer (stage 2, src/lib/wearerQueue.ts).
import type { Device } from '@/api/schemas';
import { resetWearerPrompt } from '@/lib/wearerQueue';

// "Closed with the X" lives only as long as the JS process, so the prompt is back the next time the app opens.
export const sessionSnoozed = new Set<string>();

/** Forgets the "until the app is opened again" choices (sign-out, tests). */
export const resetPromptSession = () => {
  sessionSnoozed.clear();
  resetWearerPrompt();
};

/**
 * Stage 1 (platform admin): a device waits for a company while it has none. `setup_at` is the old one-shot wizard's flag
 * and `device_company` does not stamp it, so it is no longer read. A server that does not report `company_id` at all
 * (undefined, not null) has no companies to give: nothing is waiting.
 */
export const needsSetup = (d: Pick<Device, 'company_id'>): boolean => d.company_id === null;

/** The waiting devices the prompt should still bring up: the ones the admin has not closed it on in this session. */
export function promptIds(waiting: readonly string[], session: ReadonlySet<string>): string[] {
  return waiting.filter(id => !session.has(id));
}
