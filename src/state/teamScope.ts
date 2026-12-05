// Navi Safety: the team a supervisor narrowed the Overview, Team, Map and Incidents to. Absent means every team.
import { useSyncExternalStore } from 'react';

import { PREF, prefsStore } from '@/storage/kv';

const listeners = new Set<() => void>();
let current: number | null = null;
let loaded = false;

function get(): number | null {
  if (!loaded) {
    const raw = prefsStore().getString(PREF.team);
    current = raw !== undefined && raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : null;
    loaded = true;
  }
  return current;
}

export function selectTeam(id: number | null) {
  current = id;
  loaded = true;
  if (id === null) prefsStore().remove(PREF.team); else prefsStore().set(PREF.team, String(id));
  listeners.forEach(l => l());
}

/**
 * Forget the choice (sign-out, another account or company, tests). The stored value goes too: with only the in-memory
 * read dropped, the next subscriber would load the previous user's team straight back from disk.
 */
export function resetTeamScope() {
  prefsStore().remove(PREF.team);
  current = null;
  loaded = true;
  listeners.forEach(l => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useSelectedTeam = () => useSyncExternalStore(subscribe, get, get);
