// EView screens against the fake devices (demo mode): settings read from the device, capability hiding, the offline
// queue and a refused change. Real timers: the fake device answers after ~3 s.
import i18next from 'i18next';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { DEMO_IDS } from '@/api/fake/fixtures';
import { renderFakeApp } from '@/test/renderFakeApp';
import { clearJobs } from '@/commands/jobs';
import { clearProfiles } from '@/state/profiles';
import { initI18n } from '@/i18n';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';

jest.setTimeout(30_000);

beforeAll(async () => {
  initI18n('en');
  await i18next.changeLanguage('en');
});

beforeEach(() => {
  clearJobs(); clearProfiles();
  prefsStore().clearAll();
  prefsStore().set(PREF.mode, 'demo');
  prefsStore().set(PREF.onboarded, '1');
  prefsStore().set(PREF.onboardedAt, new Date().toISOString());
});

afterEach(() => clearJobs());
const renderAt = renderFakeApp;

it('shows the settings the device reported, with every group it supports', async () => {
  selectWatch(DEMO_IDS.grandpa);
  await renderAt('/device');
  expect((await screen.findAllByText(/^Read from the device/, {}, { timeout: 5000 })).length).toBe(1);
  expect(screen.queryByText('Volume')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Advanced'));
  expect(screen.getByText('Volume')).toBeTruthy();
  expect(screen.getByText('Emergency numbers')).toBeTruthy();
  expect(screen.getByText('0900000001')).toBeTruthy();
  expect(screen.queryByText('Alarm clock')).toBeNull(); // ReachFar-only groups stay away
});

it('a refused change reverts the switch and says so', async () => {
  selectWatch(DEMO_IDS.grandpa);
  await renderAt('/device');
  await fireEvent.press(await screen.findByLabelText('Advanced'));
  const sw = await screen.findByLabelText('No movement for a long time', {}, { timeout: 5000 });
  await fireEvent(sw, 'valueChange', true);
  expect(await screen.findByText('Waiting for device confirmation')).toBeTruthy();
  expect((await screen.findAllByText('The device refused this change or doesn’t support it', {}, { timeout: 15_000 })).length).toBeGreaterThan(0);
  await waitFor(() => expect(screen.getByLabelText('No movement for a long time').props.value).toBe(false));
});

it('an offline device: no volume group, a waiting change that can be cancelled', async () => {
  selectWatch(DEMO_IDS.nana);
  await renderAt('/device');
  expect(await screen.findByText('Waiting changes', {}, { timeout: 5000 })).toBeTruthy();
  expect(screen.queryByText('Volume')).toBeNull();
  expect(screen.getByText('Low battery alarm')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Cancel'));
  expect(await screen.findByText('Change cancelled.', {}, { timeout: 5000 })).toBeTruthy();
  await waitFor(() => expect(screen.queryByText('Low battery alarm')).toBeNull());
});

it('a change for an offline device is queued, not failed', async () => {
  selectWatch(DEMO_IDS.nana);
  await renderAt('/device');
  const sw = await screen.findByLabelText('Fall alert', {}, { timeout: 5000 });
  await fireEvent(sw, 'valueChange', false);
  expect((await screen.findAllByText('Waiting for device confirmation', {}, { timeout: 5000 })).length).toBeGreaterThan(0);
});

it('Home: beacon position wording and the device name', async () => {
  selectWatch(DEMO_IDS.grandpa);
  await renderAt('/');
  expect(await screen.findByText(/Navi Beacon, about 10 m/, {}, { timeout: 5000 })).toBeTruthy();
});
