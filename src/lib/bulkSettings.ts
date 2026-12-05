// Navi Safety bulk settings: one setting sent to several workers, with a result for each. The server only has /api/command, so
// this sends one command per worker through the same send-and-confirm flow the device settings use and sorts each answer into
// Applied, Waiting (offline or not confirmed yet) or Refused.
import type { ApiClient, CommandArgs } from '@/api/client';
import { DeviceRefusedError, sendAndConfirmEview, type EviewOutcome } from '@/commands/flows';
import type { Device } from '@/api/schemas';
import { isEview, isRadar } from '@/lib/family';
import { LOCATION_PRESETS } from '@/lib/presets';

export type BulkKind = 'welfare' | 'location' | 'contact';
/** Check-in intervals offered for the whole team (the same list the device page offers). */
export const BULK_WELFARE_INTERVALS = [900, 1800, 3600, 7200, 14400, 28800] as const;

export type BulkOption = {
  id: string;
  send: (api: ApiClient, device: string) => Promise<EviewOutcome>;
};

export type BulkContactInput = { slot: 1 | 2 | 3; number: string; call: boolean; sms: boolean };

const welfare = (args: CommandArgs['set_welfare']) => (api: ApiClient, id: string) => sendAndConfirmEview(api, id, 'set_welfare', args);
const report = (args: CommandArgs['set_report']) => (api: ApiClient, id: string) => sendAndConfirmEview(api, id, 'set_report', args);

export function makeBulkContactOption(input: BulkContactInput): BulkOption {
  return {
    id: `slot:${input.slot}:${input.number}`,
    send: (api, id) =>
      sendAndConfirmEview(api, id, 'set_contact', {
        slot: input.slot,
        number: input.number,
        call: input.call,
        sms: input.sms,
      }),
  };
}

/** The values on offer for a setting. Only whole-value settings are here: a setting that needs the device's own current values
 * (fall sensitivity, quiet hours, volumes) is not safe to overwrite for many devices at once. */
export const BULK_OPTIONS: Record<'welfare' | 'location', BulkOption[]> = {
  welfare: [
    { id: 'off', send: welfare({ on: false }) },
    ...BULK_WELFARE_INTERVALS.map(s => ({ id: String(s), send: welfare({ on: true, interval_s: s }) })),
  ],
  location: LOCATION_PRESETS.map(p => ({ id: p.id, send: report({ moving_s: p.moving_s, still_s: p.still_s }) })),
};

/** Workers a bulk change can reach: EView devices that are not room sensors. */
export const bulkEligible = (d: Device) => isEview(d) && !isRadar(d);

export type BulkDetail = 'applied' | 'offline' | 'wait' | 'refused' | 'failed';
export type BulkResult = { state: 'applied' | 'waiting' | 'refused'; detail: BulkDetail; error?: unknown };

export function classifyOutcome(o: EviewOutcome): BulkResult {
  if (o === 'ok') return { state: 'applied', detail: 'applied' };
  if (o === 'queued') return { state: 'waiting', detail: 'offline' };
  return { state: 'waiting', detail: 'wait' };
}

export function classifyError(e: unknown): BulkResult {
  if (e instanceof DeviceRefusedError) return { state: 'refused', detail: 'refused', error: e };
  return { state: 'refused', detail: 'failed', error: e };
}

/** Sends to every worker, a few at a time, and reports each result as it arrives. Never throws: a failure is that worker's result. */
export async function sendBulk(
  api: ApiClient,
  ids: string[],
  option: BulkOption,
  onResult: (id: string, result: BulkResult) => void,
  concurrency = 3,
  /** Aborted when the screen goes away: no further worker is started (those already sent stay sent). */
  signal?: AbortSignal,
): Promise<Record<string, BulkResult>> {
  const all: Record<string, BulkResult> = {};
  // The same worker twice would be sent the same command twice.
  const queue = [...new Set(ids)];
  let next = 0;
  const lane = async () => {
    while (next < queue.length && !signal?.aborted) {
      const id = queue[next++]!;
      let result: BulkResult;
      try {
        result = classifyOutcome(await option.send(api, id));
      } catch (e) {
        result = classifyError(e);
      }
      all[id] = result;
      onResult(id, result);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, lane));
  return all;
}
