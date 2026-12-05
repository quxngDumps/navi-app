export type EmergencyContact = { slot: number; number: string; label: string; sms: boolean; call: boolean };
export type ContactOutcome = 'ok' | 'wait' | 'queued';
export type OrderResult = { state: ContactOutcome | 'partial'; attempted: number[]; restored: boolean };

/** The numbers in order, with no empty slot in front or between: removing the first contact moves the others up, so the call order always starts at slot 1. */
export function closeGaps<T extends { slot: number; number: string }>(items: T[]): T[] {
  return items.filter(c => c.number).sort((a, b) => a.slot - b.slot).map((c, index) => ({ ...c, slot: index + 1 }));
}

/** Hit-test measured row centers, so long names and larger text do not change drop accuracy. */
export function contactDropIndex(layouts: ({ top: number; height: number } | undefined)[], from: number, distance: number): number {
  const origin = layouts[from];
  if (!origin) return from;
  const center = origin.top + origin.height / 2 + distance;
  let target = from;
  let nearest = Infinity;
  layouts.forEach((layout, index) => {
    if (!layout) return;
    const delta = Math.abs(center - (layout.top + layout.height / 2));
    if (delta < nearest) { target = index; nearest = delta; }
  });
  return target;
}

export function moveContact<T>(items: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  next.splice(to, 0, next.splice(from, 1)[0]!);
  return next;
}

/** Preserve the available slot numbers, assigning the reordered people to those slots. */
export function contactOrder(items: EmergencyContact[], from: number, to: number): EmergencyContact[] {
  const slots = items.map(c => c.slot).sort((a, b) => a - b);
  return moveContact(items, from, to).map((c, index) => ({ ...c, slot: slots[index]! }));
}

/** Sequential writes with compensation: a readback/transport failure can occur after a device applied a write. */
export async function applyContactOrder(before: EmergencyContact[], after: EmergencyContact[], write: (contact: EmergencyContact, restoring: boolean) => Promise<ContactOutcome>): Promise<OrderResult> {
  const attempted: number[] = [];
  let state: ContactOutcome = 'ok';
  try {
    for (const contact of after) {
      if (JSON.stringify(before.find(c => c.slot === contact.slot)) === JSON.stringify(contact)) continue;
      attempted.push(contact.slot);
      const result = await write(contact, false);
      if (result === 'wait') throw new Error('unconfirmed');
      if (result === 'queued') state = 'queued';
    }
    return { state, attempted, restored: false };
  } catch {
    let restored = true;
    for (const slot of attempted) {
      const original = before.find(c => c.slot === slot);
      if (!original) { restored = false; continue; }
      try { if (await write(original, true) !== 'ok') restored = false; }
      catch { restored = false; }
    }
    return { state: 'partial', attempted, restored };
  }
}
