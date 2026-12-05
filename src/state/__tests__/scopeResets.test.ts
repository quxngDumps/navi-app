import { renderHook } from '@testing-library/react-native';

import { PREF, prefsStore } from '@/storage/kv';

import { resetSelection, selectWatch, useSelectedWatch } from '../selection';
import { resetTeamScope, selectTeam, useSelectedTeam } from '../teamScope';

beforeEach(() => prefsStore().clearAll());

it('forgets the team for good, not just in memory', async () => {
  selectTeam(7);
  resetTeamScope();
  expect(prefsStore().getString(PREF.team)).toBeUndefined();
  // A new subscriber must not read the previous user's team back from disk.
  expect((await renderHook(() => useSelectedTeam())).result.current).toBeNull();
});

it('forgets the selected watch for good, not just in memory', async () => {
  selectWatch('d1');
  resetSelection();
  expect(prefsStore().getString(PREF.device)).toBeUndefined();
  const device = { id: 'd2', protocol: 'eview' } as never;
  expect((await renderHook(() => useSelectedWatch([device]))).result.current).toBe(device);
});
