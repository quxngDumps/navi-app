import i18next from 'i18next';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { DEMO_IDS } from '@/api/fake/fixtures';
import { initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';

beforeAll(async () => { initI18n('en'); await i18next.changeLanguage('en'); });
beforeEach(() => {
  clearProfiles();
  prefsStore().clearAll();
  prefsStore().set(PREF.mode, 'demo');
  prefsStore().set(PREF.onboarded, '1');
  selectWatch(DEMO_IDS.room);
});

it('Home shows the room, not a map, battery or Call', async () => {
  await renderRouter('./src/app', { initialUrl: '/' });
  expect(await screen.findByText('Someone is in the room', {}, { timeout: 3000 })).toBeTruthy();
  expect(screen.queryByText('Last reported location')).toBeNull();
  expect(screen.queryByLabelText(/^Call/)).toBeNull();
  expect(screen.getByText('Recent alerts')).toBeTruthy();
  expect(screen.getByText('Alert settings')).toBeTruthy();
  expect(screen.getByText('Installation')).toBeTruthy();
});

it('Device settings shows the radar settings and asks before restarting', async () => {
  await renderRouter('./src/app', { initialUrl: '/device' });
  expect(await screen.findByText('Fall detection mode', {}, { timeout: 3000 })).toBeTruthy();
  expect(screen.getByText('Wait before alerting')).toBeTruthy();
  expect(screen.queryByText('Intruder alert')).toBeNull();
  expect(screen.queryByText('Find the watch')).toBeNull();
  expect(screen.getByText('Mounting height')).toBeTruthy();
  expect(screen.getByText('180 cm')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Advanced'));
  expect(screen.getAllByText('Restart the sensor').length).toBeGreaterThan(0);
});

it('Health says a room sensor has no health data instead of failing', async () => {
  await renderRouter('./src/app', { initialUrl: '/health' });
  expect(await screen.findByText('Not available for a room sensor', {}, { timeout: 3000 })).toBeTruthy();
});

it('Location does not put a room on the map', async () => {
  await renderRouter('./src/app', { initialUrl: '/location' });
  expect(await screen.findByText('A room sensor has no position on the map.', {}, { timeout: 3000 })).toBeTruthy();
});
