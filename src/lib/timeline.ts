// "Hoạt động gần đây": alarms and safe-zone events merged, newest first, in plain words (web/simple.js timeline()).
import type { Alarm, ZoneEvent } from '@/api/schemas';

import { kindSeverity, kindText, splitKinds } from './alarms';
import type { T } from './format';

export type Tone = 'bad' | 'warn' | 'ok';

export type TimelineItem = { key: string; ts: string; tone: Tone; text: string };

const toneOf = { critical: 'bad', warning: 'warn', info: 'ok' } as const;

export function buildTimeline(t: T, alarms: Alarm[], zoneEvents: ZoneEvent[], device: string, limit = 12): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const a of alarms) {
    for (const k of splitKinds(a.kind)) {
      items.push({ key: `a${a.id}-${k}`, ts: a.ts, tone: toneOf[kindSeverity(k)], text: kindText(t, k) });
    }
  }
  for (const e of zoneEvents) {
    if (e.device !== device) continue;
    const zone = e.zone_name ?? '';
    items.push({
      key: `z${e.id}`,
      ts: e.ts,
      tone: e.kind === 'enter' ? 'ok' : 'warn',
      text: t(e.kind === 'enter' ? 'z_enter' : 'z_exit', { zone }),
    });
  }
  return items.sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts) || b.key.localeCompare(a.key)).slice(0, limit);
}
