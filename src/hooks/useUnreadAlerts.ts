// Badge counts unseen alarms and zone events for the selected watch; only visible inbox rows become read.
import { useCallback, useSyncExternalStore } from 'react';

import { prefsStore } from '@/storage/kv';
import { useSelectedWatch } from '@/state/selection';
import { alertItems, type AlertItem } from '@/lib/alertList';
import { alertReadKey, markAlertRowsRead, unreadAlertCount } from '@/lib/alertReadState';

import { useAlarms, useDevices, useZoneEvents } from './queries';

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
/** Grouped rows carry the alarms they absorbed; those were on screen too, so they count as viewed. */
const withGrouped = (items: AlertItem[]): AlertItem[] => items.flatMap(i => [i, ...withGrouped(i.children ?? []), ...withGrouped(i.endReports ?? [])]);

export function markAlertsViewed(device: string, items: AlertItem[]) {
  if (markAlertRowsRead(prefsStore(), device, withGrouped(items))) listeners.forEach(l => l());
}

/** `subscribed` false (tab not in front) stops the polling that only exists to update this number. */
export function useUnreadAlerts(subscribed = true): number {
  const devices = useDevices(subscribed);
  const current = useSelectedWatch(devices.data);
  const read = useCallback(() => current ? prefsStore().getString(alertReadKey(current.id)) ?? '' : '', [current]);
  useSyncExternalStore(subscribe, read, read);
  const alarms = useAlarms(current?.id, subscribed);
  const zones = useZoneEvents(current?.id, subscribed);
  return current ? unreadAlertCount(prefsStore(), current.id, alertItems(alarms.data ?? [], zones.data ?? [], current.id)) : 0;
}
