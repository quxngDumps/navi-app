import { act, fireEvent, render, renderHook } from '@testing-library/react-native';

import type { Device } from '@/api/schemas';
import { setTestProductVariant } from '@/config/variant';
import { initI18n } from '@/i18n';
import { ElsewhereRow, TeamChip } from '@/components/safety/TeamPicker';
import { useTeamScope } from '@/hooks/useTeamScope';
import { resetTeamScope, selectTeam } from '@/state/teamScope';
import { prefsStore } from '@/storage/kv';

const dev = (id: string, team_id?: number, team?: string) => ({ id, team_id, team }) as unknown as Device;
const devices = [dev('a1', 1, 'Team A'), dev('a2', 1, 'Team A'), dev('b1', 2, 'Team B'), dev('room')];
const open = (device: string) => ({ device, state: 'open' });

beforeAll(() => initI18n('en'));
beforeEach(() => {
  setTestProductVariant('safety');
  prefsStore().clearAll();
  resetTeamScope();
});
afterEach(() => setTestProductVariant(null));

describe('useTeamScope', () => {
  it('gives no choice to someone with one team', async () => {
    const { result } = await renderHook(() => useTeamScope([dev('a1', 1, 'Team A'), dev('room')], []));
    expect(result.current.canPick).toBe(false);
    expect(result.current.scoped).toHaveLength(2);
  });

  it('narrows to the chosen team but never hides a device without a team', async () => {
    const { result } = await renderHook(() => useTeamScope(devices, []));
    expect(result.current.canPick).toBe(true);
    await act(async () => selectTeam(1));
    expect(result.current.scoped.map(d => d.id)).toEqual(['a1', 'a2', 'room']);
    expect(result.current.team?.name).toBe('Team A');
  });

  it('keeps an unaccepted incident in another team in view', async () => {
    const reports = [open('b1'), { device: 'a1', state: 'acknowledged' }];
    const { result } = await renderHook(() => useTeamScope(devices, reports));
    await act(async () => selectTeam(1));
    expect(result.current.elsewhere.map(r => r.device)).toEqual(['b1']);
    expect(result.current.elsewhereTeams.map(x => x.name)).toEqual(['Team B']);
    expect(result.current.teams.find(x => x.id === 2)?.needs).toBe(1);
  });

  it('forgets a team that no longer exists', async () => {
    await act(async () => selectTeam(9));
    const { result } = await renderHook(() => useTeamScope(devices, []));
    expect(result.current.teamId).toBeNull();
    expect(result.current.scoped).toHaveLength(4);
  });
});

describe('team picker views', () => {
  it('says which team needs you and switches to it when pressed', async () => {
    const reports = [open('b1')];
    const hook = await renderHook(() => useTeamScope(devices, reports));
    await act(async () => selectTeam(1));
    const view = await render(<ElsewhereRow scope={hook.result.current} />);
    await fireEvent.press(view.getByLabelText('1 more needs you in Team B'));
    expect(hook.result.current.teamId).toBe(2);
  });

  it('renders nothing for a single team', async () => {
    const hook = await renderHook(() => useTeamScope([dev('a1', 1, 'Team A')], []));
    const view = await render(<TeamChip scope={hook.result.current} />);
    expect(view.toJSON()).toBeNull();
  });
});
