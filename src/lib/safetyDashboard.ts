import type { Alarm, Device } from '@/api/schemas';
import { splitKinds } from './alarms';
import { dayKey } from './days';
import { isRadar } from './family';

/** Workers who sent a check-in today, not shifts currently active or the number of packets. */
export function workersCheckedInToday(devices: Device[], alarms: Alarm[], now = Date.now()) {
  const workers = new Set(devices.filter(d => !isRadar(d)).map(d => d.id));
  const today = dayKey(new Date(now));
  return new Set(alarms.filter(a => a.device && workers.has(a.device) && !a.historical
    && Number.isFinite(Date.parse(a.ts)) && Date.parse(a.ts) <= now
    && dayKey(new Date(a.ts)) === today && splitKinds(a.kind).includes('WELFARE_CHECKIN')).map(a => a.device)).size;
}
