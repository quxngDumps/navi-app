import type { AlertItem } from '@/lib/alertList';
import { alertReadKey, unreadAlertCount } from '@/lib/alertReadState';
import { prefsStore } from '@/storage/kv';

import { markAlertsViewed } from '../useUnreadAlerts';

const item = (key: string, extra: Partial<AlertItem> = {}): AlertItem => ({ key, ts: new Date().toISOString(), category: 'sos', severity: 'critical', kinds: ['SOS'], lat: null, lon: null, ...extra });

beforeEach(() => prefsStore().clearAll());

it('counts the alarms a grouped row absorbed as viewed too, so the badge clears', () => {
  const child = item('a2');
  const end = item('a3', { kinds: ['SOS_END'] });
  const group = item('a1', { children: [child], endReports: [end] });
  const all = [group, child, end];
  expect(unreadAlertCount(prefsStore(), 'A', all)).toBe(3);
  markAlertsViewed('A', [group]); // only the group row is on screen
  expect(unreadAlertCount(prefsStore(), 'A', all)).toBe(0);
  expect(prefsStore().getString(alertReadKey('A'))).toBeTruthy();
});
