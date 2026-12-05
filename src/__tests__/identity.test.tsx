import i18next from 'i18next';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { DEMO_IDS } from '@/api/fake/fixtures';
import { initI18n } from '@/i18n';
import { clearProfiles, getProfiles, setWearer } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

beforeAll(async () => { initI18n('en'); await i18next.changeLanguage('en'); });
beforeEach(() => {
  clearProfiles(); prefsStore().clearAll();
  prefsStore().set(PREF.mode, 'demo'); prefsStore().set(PREF.onboarded, '1');
  selectWatch(DEMO_IDS.grandma);
});

it('warns about a duplicate nickname without blocking Save, and preserves the selected identity color', async () => {
  setWearer(DEMO_IDS.grandpa, { nickname: 'Mum' });
  await renderFakeApp('/');
  await fireEvent.press(await screen.findByLabelText('Bà nội’s profile'));
  await fireEvent.changeText(await screen.findByLabelText('Short name'), 'Mum');
  expect(await screen.findByText(/Another loved one is named “Mum”/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Blue'));
  await fireEvent.press(screen.getByLabelText('Save'));
  await waitFor(() => expect(getProfiles().wearers[DEMO_IDS.grandma]).toMatchObject({ nickname: 'Mum', color: 'link' }));
  expect(await screen.findByLabelText('Mum. Change loved one')).toBeTruthy();
});

it('shows the duplicate-name nudge once until dismissed, including after the screen remounts', async () => {
  setWearer(DEMO_IDS.grandma, { nickname: 'Mum' });
  setWearer(DEMO_IDS.grandpa, { nickname: 'Mum' });
  const view = await renderFakeApp('/');
  expect(await screen.findByText(/Two loved ones share a display name/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Got it'));
  expect(screen.queryByText(/Two loved ones share a display name/)).toBeNull();
  await view.unmount();
  await renderFakeApp('/');
  await screen.findByLabelText('Mum. Change loved one');
  expect(screen.queryByText(/Two loved ones share a display name/)).toBeNull();
});

it('qualifies offline battery and location values beside the data', async () => {
  selectWatch(DEMO_IDS.child);
  await renderFakeApp('/');
  expect(await screen.findByLabelText(/Battery: 17%, Last known/)).toBeTruthy();
  expect(screen.getAllByText(/Last known,/).length).toBeGreaterThanOrEqual(2);
});
