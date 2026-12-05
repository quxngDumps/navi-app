// Navi Beacon and Navi Wi-Fi lists change on screen first; the server save and the device sync follow in the background.
// These helpers patch the cached list so a new, edited or deleted entry shows at once, and give back what to restore.

export type AnchorEntry = { id?: string; mac: string; name: string; lat?: number | null; lon?: number | null };

const same = (a: string | undefined, b: string | undefined) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** Adds or replaces an entry. `replaceMac` is the entry's MAC before an edit, when the MAC itself changed. */
export function upsertAnchor<T extends AnchorEntry>(list: T[] | undefined, entry: T, replaceMac?: string): T[] {
  const rest = (list ?? []).filter(x => !(entry.id && x.id === entry.id) && !same(x.mac, entry.mac) && !same(x.mac, replaceMac));
  const old = (list ?? []).find(x => (entry.id && x.id === entry.id) || same(x.mac, entry.mac) || same(x.mac, replaceMac));
  return [...rest, { ...(old ?? {}), ...entry }];
}

export function removeAnchor<T extends AnchorEntry>(list: T[] | undefined, mac: string): T[] {
  return (list ?? []).filter(x => !same(x.mac, mac));
}

/** Sets the server id on an entry that was added before the server answered. */
export function withAnchorId<T extends AnchorEntry>(list: T[] | undefined, mac: string, id: string | null): T[] | undefined {
  if (!list || !id) return list;
  return list.map(x => (same(x.mac, mac) ? { ...x, id } : x));
}

/** The first free device slot, counting slots the device reported, commands still queued and adds still being sent. */
export function freeSlot(max: number, used: Iterable<number>): number | null {
  const taken = new Set(used);
  for (let i = 0; i < max; i++) if (!taken.has(i)) return i;
  return null;
}
