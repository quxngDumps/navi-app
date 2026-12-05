// Navi Safety team scope. Narrowing to one team must never hide someone who needs a supervisor: an incident nobody has
// accepted in another team stays visible as "n more need you in Team B" (see `elsewhere`).
import { useMemo } from 'react';

import type { Device } from '@/api/schemas';
import { isSafetyVariant } from '@/config/variant';
import { compareVi } from '@/i18n/search';
import { selectTeam, useSelectedTeam } from '@/state/teamScope';

export type TeamInfo = { id: number; name: string; people: number; needs: number };

/** What the scope needs to know about an incident: which device and whether nobody has accepted it. */
type Report = { device: string; state: string };

export function useTeamScope(devices: Device[], reports: Report[]) {
  const stored = useSelectedTeam();
  return useMemo(() => {
    const byId = new Map<number, TeamInfo>();
    const teamOf = new Map<string, number | null>();
    for (const d of devices) {
      const id = typeof d.team_id === 'number' ? d.team_id : null;
      teamOf.set(d.id, id);
      if (id === null) continue;
      const info = byId.get(id) ?? { id, name: d.team ?? `#${id}`, people: 0, needs: 0 };
      info.people++;
      byId.set(id, info);
    }
    for (const r of reports) {
      const id = teamOf.get(r.device);
      if (r.state === 'open' && id !== null && id !== undefined) { const info = byId.get(id); if (info) info.needs++; }
    }
    const teams = [...byId.values()].sort((a, b) => compareVi(a.name, b.name));
    // One team is no choice, and a team that no longer exists is forgotten.
    const teamId = isSafetyVariant() && teams.length > 1 && stored !== null && byId.has(stored) ? stored : null;
    // Devices without a team (a room sensor) can never be filtered out.
    const has = (deviceId: string) => teamId === null || (teamOf.get(deviceId) ?? null) === null || teamOf.get(deviceId) === teamId;
    const elsewhere = reports.filter(r => r.state === 'open' && !has(r.device));
    const elsewhereTeams = [...new Set(elsewhere.map(r => teamOf.get(r.device)).filter((x): x is number => typeof x === 'number'))];
    return {
      teams,
      /** Every unaccepted incident, including devices that belong to no team. */
      needsTotal: reports.filter(r => r.state === 'open').length,
      /** Only a supervisor with several teams gets a choice. */
      canPick: isSafetyVariant() && teams.length > 1,
      teamId,
      team: teamId === null ? null : byId.get(teamId) ?? null,
      select: selectTeam,
      has,
      scoped: teamId === null ? devices : devices.filter(d => has(d.id)),
      elsewhere,
      elsewhereTeams: elsewhereTeams.map(id => byId.get(id)!).filter(Boolean),
    };
  }, [devices, reports, stored]);
}

export type TeamScope = ReturnType<typeof useTeamScope>;
