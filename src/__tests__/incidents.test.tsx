import i18next from 'i18next';
import { fireEvent, screen } from 'expo-router/testing-library';

import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { alarmsSchema } from '@/api/schemas';
import { initI18n } from '@/i18n';
import { clearProfiles, markFalseAlarm, markHandled } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

beforeAll(async () => { initI18n('en'); await i18next.changeLanguage('en'); });
beforeEach(() => {
  clearProfiles(); prefsStore().clearAll();
  prefsStore().set(PREF.mode, 'demo'); prefsStore().set(PREF.onboarded, '1');
  selectWatch(DEMO_IDS.grandma);
});
afterEach(() => jest.restoreAllMocks());

it.each(['expired', 'open', 'acknowledged', 'false_alarm'] as const)('shows the shared %s incident state on Home', async state => {
  jest.spyOn(FakeApi.prototype, 'alarms').mockResolvedValue(alarmsSchema.parse([{
    id: 'home-report', device: DEMO_IDS.grandma, kind: 'SOS',
    ts: new Date(Date.now() - (state === 'expired' ? 2 * 24 * 3600_000 : 60_000)).toISOString(),
  }]));
  if (state === 'acknowledged') markHandled('home-report');
  if (state === 'false_alarm') markFalseAlarm('home-report');
  await renderFakeApp('/');
  const title = state === 'open' ? 'Report for Bà nội: SOS button pressed' : state === 'acknowledged' ? 'Report for Bà nội, being handled' : 'No open urgent reports';
  expect(await screen.findByText(title)).toBeTruthy();
});

it('retains an expired SOS in Alerts and opens neutral details without handling actions', async () => {
  await renderFakeApp('/alerts');
  await fireEvent.press(await screen.findByLabelText(/Bà nội pressed the SOS button/));
  expect(await screen.findByText('No end signal received. This report ended automatically after 2 hours.')).toBeTruthy();
  expect(screen.getByText('Ended')).toBeTruthy();
  expect(screen.queryByLabelText('I’m handling it')).toBeNull();
  expect(screen.getByLabelText('Call Bà nội')).toBeTruthy();
});

it('expands a daily routine group inline while keeping emergency reports visible', async () => {
  jest.spyOn(FakeApi.prototype, 'alarms').mockResolvedValue(alarmsSchema.parse([
    { id: 'sos', device: DEMO_IDS.grandma, kind: 'SOS', ts: new Date().toISOString() },
    { id: 'on', device: DEMO_IDS.grandma, kind: 'POWER_ON', ts: new Date().toISOString() },
    { id: 'off', device: DEMO_IDS.grandma, kind: 'POWER_OFF', ts: new Date().toISOString() },
  ]));
  await renderFakeApp('/alerts');
  expect(await screen.findByText('Open')).toBeTruthy();
  expect(screen.queryByText('Bà nội: Device switched on')).toBeNull();
  await fireEvent.press(screen.getByText('Device on/off, 2 events'));
  expect(await screen.findByText('Bà nội: Device switched on')).toBeTruthy();
  expect(screen.getByText('Bà nội: Device switched off')).toBeTruthy();
});
