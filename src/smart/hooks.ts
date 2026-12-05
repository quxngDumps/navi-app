import { useMemo } from 'react';

import type { Device } from '@/api/schemas';
import { useDevices } from '@/hooks/queries';
import { compareVi } from '@/i18n/search';
import { familyOf } from '@/lib/family';

/** NaviCare Smart lists every kind of device the server shows: EView locators, ReachFar watches and room sensors. */
export const isSmartDevice = (_d: Pick<Device, 'protocol'>) => true;
export const smartFamily = familyOf;

/** Online first, then by name, so the devices that answer are at the top. */
function order(a: Device, b: Device) {
  if (a.online !== b.online) return a.online ? -1 : 1;
  return compareVi(a.name ?? a.id, b.name ?? b.id);
}

export function useSmartDevices() {
  const q = useDevices();
  const list = useMemo(() => (q.data ?? []).filter(isSmartDevice).sort(order), [q.data]);
  return { ...q, list };
}

export function useSmartDevice(id: string | undefined) {
  const q = useDevices();
  const device = useMemo(() => q.data?.find(d => d.id === id && isSmartDevice(d)) ?? null, [q.data, id]);
  return { ...q, device };
}

export const deviceTitle = (d: Pick<Device, 'name' | 'imei' | 'id'>) => d.name?.trim() || d.imei || d.id;

/** The family of a device by ID. Until the device is known this says EView, so a screen never flashes the wrong tiles. */
export function useSmartFamily(id: string | undefined): 'eview' | 'reachfar' | 'radar' {
  const { device } = useSmartDevice(id);
  return device ? familyOf(device) : 'eview';
}
