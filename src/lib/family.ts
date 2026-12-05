// Device families (EVIEW.md §1, RADAR.md): ReachFar/NaviCare watches, EView devices and AeroSense room radars share
// the API. Branch on `protocol`, never on the length or shape of the ID (radar IDs are upper-case hex).
import type { Device } from '@/api/schemas';

export type Family = 'reachfar' | 'eview' | 'radar';

export const familyOf = (d: Pick<Device, 'protocol'> | null | undefined): Family =>
  d?.protocol === 'eview' ? 'eview' : d?.protocol === 'radar' ? 'radar' : 'reachfar';
export const isEview = (d: Pick<Device, 'protocol'> | null | undefined) => familyOf(d) === 'eview';
/** A fixed room sensor: no position, battery, steps, locate or ring (RADAR.md). */
export const isRadar = (d: Pick<Device, 'protocol'> | null | undefined) => familyOf(d) === 'radar';
