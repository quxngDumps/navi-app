// Command flows from API.md: send, then poll the event log for the watch's reply. Plain async functions (no React)
// so they can run in the job store and outlive the screen that started them.
import type { ApiClient, CommandArgs, CommandName } from '@/api/client';

import { canSendOverBluetooth } from './bleBuild';
import { isBluetoothMode, nudgeServerRead, sendOverBluetooth } from './bluetooth';

export class WatchOfflineError extends Error {
  constructor() {
    super('watch offline');
    this.name = 'WatchOfflineError';
  }
}

/** EView: the device answered with a non-zero result code (21 not supported, 22 setting not supported, 36 bad value). */
export class DeviceRefusedError extends Error {
  constructor(readonly code: number) {
    super(`refused ${code}`);
    this.name = 'DeviceRefusedError';
  }
}

export type Sleep = (ms: number) => Promise<void>;
export const realSleep: Sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Sends a command and waits up to ~15 s for the watch to confirm it: an event whose `cmd` equals the first token of
 * the sent frame (case-insensitive) and that did not come from the vendor platform. No reply ≠ failure → 'wait'.
 */
export async function sendAndConfirm<C extends CommandName>(
  api: ApiClient,
  device: string,
  command: C,
  args: CommandArgs[C],
  { sleep = realSleep, polls = 10, interval = 1500 }: { sleep?: Sleep; polls?: number; interval?: number } = {},
): Promise<'ok' | 'wait'> {
  const r = await api.command(device, command, args);
  if (!r.sent) throw new WatchOfflineError();
  if (r.after_event === null) return 'wait';
  const name = (r.content.split(',')[0] ?? '').toLowerCase();
  // Without a command name every event with no `cmd` would count as the device's answer.
  if (!name) return 'wait';
  for (let i = 0; i < polls; i++) {
    await sleep(interval);
    try {
      const evs = await api.events(device, { since: String(r.after_event), limit: 50, hideLk: true });
      if (evs.some(e => e.type !== 'FROM_VENDOR' && (e.cmd ?? '').toLowerCase() === name)) return 'ok';
    } catch {
      // a failed poll is not a failed command; keep waiting
    }
  }
  return 'wait';
}

export type LocateOutcome = 'fresh' | 'unchanged' | 'no_answer';

/**
 * "Cập nhật vị trí": ask for a position, wait for a location report (UD…) or a cell/WiFi result (POSITION), give
 * the server ~2.5 s for the lookup, then compare the position timestamp with the one before.
 */
export async function locate(
  api: ApiClient,
  device: string,
  { sleep = realSleep, onAsking }: { sleep?: Sleep; onAsking?: () => void } = {},
): Promise<LocateOutcome> {
  const before = (await api.device(device)).position?.ts ?? null;
  const r = await api.command(device, 'locate', {});
  if (!r.sent) throw new WatchOfflineError();
  onAsking?.();
  if (r.after_event === null) return 'no_answer';
  for (let i = 0; i < 12; i++) {
    // up to ~24 s
    await sleep(2000);
    try {
      const evs = await api.events(device, { since: String(r.after_event), limit: 50, hideLk: true });
      if (evs.some(e => /^UD/.test(e.type) || e.type === 'POSITION')) {
        await sleep(2500);
        const after = (await api.device(device)).position?.ts ?? null;
        return after !== null && after !== before ? 'fresh' : 'unchanged';
      }
    } catch {
      // keep waiting
    }
  }
  return 'no_answer';
}

export type MeasureKind = 'heart' | 'temp';

/**
 * "Đo ngay": the result is not the command reply; it arrives 30–90 s later as a new /api/health row (or never if the
 * watch is not worn). Poll every ~5 s for up to 2 min for a non-zero row newer than the send time.
 */
export async function measure(
  api: ApiClient,
  device: string,
  kind: MeasureKind,
  { sleep = realSleep, now = Date.now, polls = 24, interval = 5000 }: { sleep?: Sleep; now?: () => number; polls?: number; interval?: number } = {},
): Promise<'result' | 'none'> {
  const matches = (k: string) => (kind === 'heart' ? k === 'bphrt' : k !== 'bphrt' && k !== 'spo2');
  // What the server already holds is the baseline, so the comparison uses one clock (the server's). The phone's clock
  // is only a fallback: a phone minutes off would otherwise hide a new reading or accept an old one.
  let baseline: number | null = null;
  try {
    baseline = Math.max(-Infinity, ...(await api.health(device)).filter(h => matches(h.kind)).map(h => Date.parse(h.ts)).filter(Number.isFinite));
  } catch {
    // no baseline: fall back to the phone clock below
  }
  const sentAt = now() - 1000;
  const r = kind === 'heart' ? await api.command(device, 'heart', { mode: 1 }) : await api.command(device, 'temp_once', {});
  if (!r.sent) throw new WatchOfflineError();
  const isNew = (ts: string) => (baseline !== null ? Date.parse(ts) > baseline : Date.parse(ts) >= sentAt);
  for (let i = 0; i < polls; i++) {
    await sleep(interval);
    try {
      const rows = await api.health(device);
      if (rows.some(h => matches(h.kind) && isNew(h.ts) && (h.v1 || h.v2 || h.v3))) return 'result';
    } catch {
      // keep waiting
    }
  }
  return 'none';
}

/** Settings commands: the server reads the changed keys back after the device accepts them. */
const EVIEW_SETTINGS = new Set<CommandName>([
  'set_fall', 'set_no_motion', 'set_tilt', 'set_motion', 'set_overspeed',
  'set_low_battery', 'set_report', 'set_volume', 'set_dnd', 'set_timezone', 'set_mode', 'set_switches', 'set_clock', 'set_welfare',
  'set_contact', 'clear_contact',
  'set_install_height', 'set_work_range', 'set_fall_timer', 'set_fall_mode', 'set_invade_enable', 'set_heatmap_enable',
]);

export type EviewOutcome = 'ok' | 'wait' | 'queued';

/** `result` from an EView answer event's `raw` (a JSON string): 0, a refusal code, 'timeout', or undefined. */
export function eviewResult(raw: string | null | undefined): number | string | undefined {
  if (!raw) return undefined;
  try {
    const v: unknown = JSON.parse(raw);
    const r = v && typeof v === 'object' && 'result' in v ? (v as { result: unknown }).result : undefined;
    if (typeof r === 'number' || typeof r === 'string') return typeof r === 'string' && /^\d+$/.test(r) ? Number(r) : r;
  } catch {
    // not JSON: no result
  }
  return undefined;
}

/**
 * EView (EVIEW.md §6): send, wait for the device's answer (an OTHER event with `cmd` = the command name and a result
 * code), and for settings wait until the server has read the new value back (`/api/settings` `ts` changes), so
 * "Saved" means the device really has it. An offline device gets settings changes later: 'queued'.
 */
export async function sendAndConfirmEview<C extends CommandName>(
  api: ApiClient,
  device: string,
  command: C,
  args: CommandArgs[C],
  { sleep = realSleep, polls = 3, interval = 600, readbackPolls = 0 }: { sleep?: Sleep; polls?: number; interval?: number; readbackPolls?: number } = {},
): Promise<EviewOutcome> {
  // Navi Safety: a device set to take its settings over Bluetooth gets them from this phone. What the device then shows is read
  // back before this counts as done, so there is nothing for the server to confirm.
  if (canSendOverBluetooth(command) && isBluetoothMode(device)) {
    const serverTs = (await api.settings(device).catch(() => null))?.ts ?? null;
    await sendOverBluetooth(device, command, args, serverTs);
    void nudgeServerRead(api, device);
    return 'ok';
  }
  const isSetting = EVIEW_SETTINGS.has(command);
  const readBack = readbackPolls > 0 && (isSetting || command === 'config_read');
  const before = readBack ? (await api.settings(device).catch(() => null))?.ts ?? null : null;
  const r = await api.command(device, command, args);
  if (r.queued) return 'queued';
  if (!r.sent) throw new WatchOfflineError();
  if (r.after_event === null) return 'wait';

  let accepted = false;
  for (let i = 0; i < polls && !accepted; i++) {
    await sleep(interval);
    try {
      const evs = await api.events(device, { since: String(r.after_event), limit: 50, hideLk: true });
      if (command === 'config_read') {
        accepted = evs.some(e => (e.type === 'CONFIG_EV' || e.type === 'OTHER') && e.cmd === 'config_read');
        continue;
      }
      const answer = evs.find(e => e.type === 'OTHER' && e.cmd === command);
      if (!answer) continue;
      const result = eviewResult(answer.raw);
      if (result === undefined) continue; // an answer without a result code says nothing yet
      if (result === 0) accepted = true;
      else if (typeof result === 'number') throw new DeviceRefusedError(result);
      else return 'wait'; // 'timeout': the device did not answer in 60 s
    } catch (e) {
      if (e instanceof DeviceRefusedError) throw e;
      // a failed poll is not a failed command; keep waiting
    }
  }
  if (!accepted) return 'wait';
  if (!readBack) return 'ok';
  for (let i = 0; i < readbackPolls; i++) {
    try {
      const curr = await api.settings(device);
      const ts = curr.ts;
      if (ts !== null && ts !== before) {
        if (command === 'set_welfare') {
          const w = curr.settings.welfare;
          const intended = args as CommandArgs['set_welfare'];
          if (w && w.on === intended.on && (intended.interval_s === undefined || w.interval_s === intended.interval_s)) {
            return 'ok';
          }
        } else {
          return 'ok';
        }
      }
    } catch {
      // keep waiting
    }
    await sleep(interval);
  }
  return 'wait';
}
