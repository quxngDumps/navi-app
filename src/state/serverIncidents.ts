// Navi Safety incidents as the tracker server holds them (owner, response, resolution), shared by every screen and the
// background check. A single sync hook fills it; readers need no query client, so pure hooks and tests stay simple.
import { useSyncExternalStore } from 'react';

import type { ServerIncident } from '@/api/schemas';
import { isSafetyVariant } from '@/config/variant';
import { registerServerOverlay } from '@/lib/incidents';

type Snapshot = { rows: ReadonlyMap<string, ServerIncident>; baselineIds: ReadonlySet<string>; ready: boolean; updatedAt: number };

const FRESH_STARTUP_MS = 2 * 60_000;
const EMPTY: Snapshot = { rows: new Map(), baselineIds: new Set(), ready: false, updatedAt: 0 };
let snapshot: Snapshot = EMPTY;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

function isStaleStartup(i: ServerIncident, at: number): boolean {
  const age = at - Date.parse(i.ts);
  return !Number.isFinite(age) || age > FRESH_STARTUP_MS || age < -60_000;
}

/**
 * `open` and `recent` together cover every incident of the last 7 days. Either may arrive first, and `recent` may be
 * missing (it failed or is still loading), so an open emergency never waits for it. The two lists are fetched
 * independently, so after someone resolves an incident one can still describe it as open: a resolved record always
 * beats an open one, and an incident that left `open` before `recent` knows about it stays resolved instead of
 * flashing back to "unaccepted".
 */
export function setServerIncidents(open: ServerIncident[], recent: ServerIncident[] | undefined, at = Date.now()) {
  const baselineIds = snapshot.ready
    ? snapshot.baselineIds
    : new Set(open.filter(i => i.lifecycle === 'new' && isStaleStartup(i, at)).map(i => i.id));
  const rows = new Map<string, ServerIncident>();
  for (const i of recent ?? []) rows.set(i.id, i);
  for (const i of open) if (rows.get(i.id)?.lifecycle !== 'resolved') rows.set(i.id, i);
  for (const [id, prev] of snapshot.rows) {
    if (rows.has(id)) continue;
    // Still unresolved a moment ago, yet in neither list now: it was resolved between the two refreshes.
    // Without `recent` we cannot tell what is gone from what was never loaded, so only keep settled rows.
    if (prev.lifecycle === 'resolved') { if (!recent) rows.set(id, prev); }
    else if (recent) rows.set(id, { ...prev, lifecycle: 'resolved' });
  }
  snapshot = { rows, baselineIds, ready: true, updatedAt: at };
  emit();
}

export function clearServerIncidents() {
  if (snapshot === EMPTY) return;
  snapshot = EMPTY;
  emit();
}

// Every incident list in the app (alerts, status, badges) now follows the server once it has answered, for Navi Safety only.
registerServerOverlay(() => (isSafetyVariant() && snapshot.ready ? snapshot.rows : null));

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const get = () => snapshot;

export function useServerIncidents(): Snapshot {
  return useSyncExternalStore(subscribe, get, get);
}
