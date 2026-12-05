// What a notification is about, read from its `data`. Two sources share this: the app's own local notices
// (`kind: 'urgent' | 'info'`, `alarm`) and the server's pushes (`type: 'sos' | 'fall' | 'low_battery' | 'test'`,
// `alarm_id`, `device`, `kind` = the alarm kind; every value is a string). The push channel is never used to decide
// what a message is, because pushes still arrive on `urgent` until the server switches to one channel per kind.
import { kindSeverity } from '@/lib/alarms';

export type PushTarget = {
  /** SOS or fall (or another critical alert): opens the incident and brings up the full-screen alert. */
  urgent: boolean;
  /** The alarm the notification is about, for `GET /api/incident?id=`. */
  alarm: string | null;
  device: string | null;
};

const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : null);

export function parsePushData(data: Record<string, unknown> | null | undefined): PushTarget {
  const type = text(data?.type)?.toLowerCase() ?? null;
  const kind = text(data?.kind);
  // Low battery and test pushes carry an alarm id or none, but they are not incidents.
  const notIncident = type === 'low_battery' || type === 'test';
  const urgent = !notIncident && (type === 'sos' || type === 'fall' || kind === 'urgent' || (kind !== null && kind.split(',').some(k => kindSeverity(k) === 'critical')));
  return { urgent, alarm: text(data?.alarm_id) ?? text(data?.alarm), device: text(data?.device) };
}
