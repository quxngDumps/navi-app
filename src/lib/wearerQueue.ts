// Stage 2: a device that belongs to a company but that nobody wears yet. The company (admin, operator, team lead) gives it
// a person. "Held" comes from the people list (GET /api/people), as on the website; the device's own `person_id` is also
// honoured so a stale people list never offers a device that is already taken.
import type { Device, Person } from '@/api/schemas';

/** A fixed room sensor is not worn by anyone, and Navi Safety leaves rooms out of every list. */
const isRoom = (d: Pick<Device, 'protocol'>) => d.protocol === 'radar';

export function waitingForWearer(devices: readonly Device[], people: readonly Person[]): Device[] {
  const held = new Set<string>();
  for (const p of people) for (const d of p.devices) held.add(d.id);
  return devices.filter(d => !isRoom(d) && d.company_id != null && typeof d.person_id !== 'number' && !held.has(d.id));
}

/** The people the picker offers first: nobody on their list holds a device. */
export const holdsNoDevice = (p: Pick<Person, 'devices'>): boolean => p.devices.length === 0;

/** "Thiết bị …1234": the last four characters, as everywhere else in the app. */
export const deviceTail = (id: string): string => id.slice(-4);

/** "Để sau" on the stage 2 prompt: quiet until the app is opened again. Only the devices waiting at that moment are held. */
export const wearerLater = new Set<string>();
export const resetWearerPrompt = () => wearerLater.clear();
