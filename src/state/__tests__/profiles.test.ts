import { getProfiles, markFalseAlarm, markHandled, clearProfiles, ensureWearerColors, setWearer } from '../profiles';
import { getJSON, prefsStore, setJSON } from '@/storage/kv';

it('loads the legacy handled list, preserves wearer details, and persists local lifecycle actions', () => {
  prefsStore().clearAll();
  setJSON(prefsStore(), 'profiles.v1', { me: { name: 'Caregiver' }, wearers: { A: { nickname: 'Mum' } }, handled: ['old-report'] });
  expect(getProfiles()).toMatchObject({ wearers: { A: { nickname: 'Mum' } }, handled: { 'old-report': 'handling' } });
  markFalseAlarm('old-report');
  markHandled('new-report');
  expect(getJSON(prefsStore(), 'profiles.v1', {})).toMatchObject({ handled: { 'old-report': 'false_alarm', 'new-report': 'handling' }, me: { name: 'Caregiver' } });
  clearProfiles();
  expect(getProfiles().handled).toEqual({});
  expect(prefsStore().getString('profiles.v1')).toBeUndefined();
});

it('persists automatic colors once and retains edits when devices are refreshed', () => {
  clearProfiles();
  ensureWearerColors(['A', 'B']);
  const first = getProfiles().wearers.A?.color;
  expect(first).toBeDefined();
  setWearer('A', { color: 'link', nickname: 'Mum' });
  ensureWearerColors(['B', 'A', 'C']);
  expect(getProfiles().wearers.A).toMatchObject({ color: 'link', nickname: 'Mum' });
  expect(getJSON(prefsStore(), 'profiles.v1', {})).toMatchObject({ wearers: { A: { color: 'link' }, C: { color: expect.any(String) } } });
  clearProfiles();
});
