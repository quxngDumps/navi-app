import i18next from 'i18next';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { StyleSheet } from 'react-native';

import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { initI18n } from '@/i18n';
import { clearProfiles, setWearer } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';

beforeAll(async () => { initI18n('en'); await i18next.changeLanguage('en'); });
beforeEach(() => {
  clearProfiles();
  prefsStore().clearAll();
  prefsStore().set(PREF.mode, 'demo');
  prefsStore().set(PREF.onboarded, '1');
  selectWatch(DEMO_IDS.grandma);
});
afterEach(() => jest.restoreAllMocks());

it('keeps alert and history rows padded and horizontal with static layout styles', async () => {
  const view = await renderRouter('./src/app', { initialUrl: '/alerts' });
  const alert = await screen.findByLabelText(/Bà nội pressed the SOS button/);
  expect(StyleSheet.flatten(alert.props.style)).toMatchObject({ flexDirection: 'row', paddingHorizontal: 16, minHeight: 64 });
  await view.unmount();
  await renderRouter('./src/app', { initialUrl: '/history' });
  const rows = await screen.findAllByRole('link');
  expect(StyleSheet.flatten(rows[0]!.props.style)).toMatchObject({ flexDirection: 'row', paddingHorizontal: 16, minHeight: 48 });
});

it('switches the wearer inside Alerts, keeping the user in the selected-person inbox', async () => {
  const view = await renderRouter('./src/app', { initialUrl: '/alerts' });
  await fireEvent.press(await screen.findByLabelText('Bà nội. Change loved one'));
  await fireEvent.press(screen.getByLabelText('Ông nội, 0001'));
  expect(await screen.findByLabelText('Ông nội. Change loved one')).toBeTruthy();
  expect(await screen.findByLabelText(/Ông nội pressed the SOS button/)).toBeTruthy();
  expect(screen.queryByText('Bà nội took the watch off')).toBeNull();
  expect(view.getPathname()).toBe('/alerts');
});

it('Care opens the chosen reminder editor directly and offers health without a More tab', async () => {
  const view = await renderRouter('./src/app', { initialUrl: '/care' });
  await fireEvent.press(await screen.findByLabelText(/^Reminders/));
  expect(await screen.findByText('Once')).toBeTruthy();
  expect(screen.queryByText('Every day')).toBeNull();
  expect(screen.queryByLabelText('Fall alert')).toBeNull();
  expect(view.getPathname()).toBe('/reminders');
});

it('a missing urgent event shows recovery and retains the target person and saved call number', async () => {
  setWearer(DEMO_IDS.grandma, { phone: '0900000009' });
  await renderRouter('./src/app', { initialUrl: `/sos?id=missing&device=${DEMO_IDS.grandma}` });
  expect(await screen.findByText('Full alert details are unavailable')).toBeTruthy();
  expect(screen.getByLabelText('Call Bà nội')).toBeTruthy();
  expect(screen.getByLabelText('Try again')).toBeTruthy();
  expect(screen.getByText('Call 115')).toBeTruthy();
  expect(screen.getByText('Demo mode (sample data)')).toBeTruthy();
  const { Linking } = jest.requireActual('react-native') as typeof import('react-native');
  const dial = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await fireEvent.press(screen.getByLabelText('Call Bà nội'));
  expect(dial).toHaveBeenCalledWith('tel:0900000009');
});

it('an urgent fetch failure has retry instead of an endless loading message', async () => {
  const device = 'synthetic-uncached-watch';
  setWearer(device, { nickname: 'Test loved one', phone: '0900000009' });
  jest.spyOn(FakeApi.prototype, 'device').mockRejectedValue(new Error('Synthetic network failure'));
  jest.spyOn(FakeApi.prototype, 'alarms').mockRejectedValue(new Error('Synthetic network failure'));
  await renderRouter('./src/app', { initialUrl: `/sos?id=missing&device=${device}` });
  expect(await screen.findByText('Full alert details are unavailable', {}, { timeout: 5000 })).toBeTruthy();
  await waitFor(() => expect(screen.getByLabelText('Try again').props.accessibilityState?.disabled).not.toBe(true));
  expect(screen.getByLabelText('Call Test loved one')).toBeTruthy();
});
