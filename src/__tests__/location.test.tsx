import i18next from 'i18next';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { AppState, BackHandler, Linking } from 'react-native';
import * as PhoneLocation from 'expo-location';
import { act } from '@testing-library/react-native';

import { renderFakeApp } from '@/test/renderFakeApp';
import { alarmsSchema } from '@/api/schemas';
import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { clearJobs } from '@/commands/jobs';
import { initI18n } from '@/i18n';
import { clearProfiles, markFalseAlarm, markHandled, setWearer } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';

beforeAll(async () => { initI18n('en'); await i18next.changeLanguage('en'); });

it('consumes Back to collapse Location details, then lets navigation handle the next Back', async () => {
  const listen = jest.spyOn(BackHandler, 'addEventListener');
  await renderFakeApp('/location');
  await fireEvent.press(await screen.findByLabelText('Details'));
  await screen.findByLabelText('Show less');
  const latest = () => listen.mock.calls.filter(call => call[0] === 'hardwareBackPress').at(-1)![1];
  let consumed: boolean | null | undefined;
  await act(async () => { consumed = latest()({ type: 'hardwareBackPress', timeStamp: Date.now() }); });
  expect(consumed).toBe(true);
  expect(await screen.findByLabelText('Details')).toBeTruthy();
  expect(latest()({ type: 'hardwareBackPress', timeStamp: Date.now() })).toBe(false);
});
beforeEach(() => {
  prefsStore().clearAll(); clearProfiles(); clearJobs();
  prefsStore().set(PREF.mode, 'demo'); prefsStore().set(PREF.onboarded, '1');
  prefsStore().set(PREF.onboardedAt, new Date().toISOString());
  selectWatch(DEMO_IDS.grandma);
});
afterEach(() => { clearJobs(); jest.restoreAllMocks(); });

it('defers secondary history, then keeps list selection and calls scoped to the chosen wearer', async () => {
  const positions = jest.spyOn(FakeApi.prototype, 'positions');
  const dial = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  setWearer(DEMO_IDS.grandpa, { phone: '0900000003' });
  await renderRouter('./src/app', { initialUrl: '/location' });
  await screen.findByLabelText('Call', {}, { timeout: 5000 });
  expect(positions).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText('People'));
  await fireEvent.press(screen.getByRole('button', { name: /^Ông nội,/ }));
  await fireEvent.press(await screen.findByLabelText('Call'));
  expect(dial).toHaveBeenCalledWith('tel:0900000003');
  await fireEvent.press(screen.getByLabelText('Details'));
  await waitFor(() => expect(positions).toHaveBeenCalledWith(DEMO_IDS.grandpa, expect.anything()));
});

it('keeps an in-flight locate attached to its invocation target after another wearer is selected', async () => {
  const command = jest.spyOn(FakeApi.prototype, 'command');
  await renderRouter('./src/app', { initialUrl: '/location' });
  await fireEvent.press(await screen.findByLabelText('Details'));
  await fireEvent.press(await screen.findByLabelText('Update location', {}, { timeout: 5000 }));
  await screen.findByText('Asking the watch where it is…');
  await fireEvent.press(screen.getByLabelText('People'));
  await fireEvent.press(screen.getByRole('button', { name: /^Ông nội,/ }));
  expect(command.mock.calls.filter(call => call[1] === 'locate').map(call => call[0])).toEqual([DEMO_IDS.grandma]);
  await fireEvent.press(screen.getByLabelText('Details'));
  expect(screen.getByLabelText('Update location').props.accessibilityState?.busy).not.toBe(true);
});


it('centers the optional phone fix without changing the wearer or the next watch command target', async () => {
  const before = AppState.currentState;
  AppState.currentState = 'active';
  const command = jest.spyOn(FakeApi.prototype, 'command');
  try {
    await renderRouter('./src/app', { initialUrl: '/location' });
    await screen.findByLabelText('Call', {}, { timeout: 5000 });
    await fireEvent.press(screen.getByLabelText('My location'));
    await screen.findByText(/Phone,/);
    expect(prefsStore().getString(PREF.device)).toBe(DEMO_IDS.grandma);
    await fireEvent.press(screen.getByLabelText('Update location'));
    await waitFor(() => expect(command).toHaveBeenCalledWith(DEMO_IDS.grandma, 'locate', expect.anything()));
  } finally { AppState.currentState = before; }
});

it('discards a phone result after Everyone takes precedence', async () => {
  const before = AppState.currentState;
  AppState.currentState = 'active';
  let finish!: (position: PhoneLocation.LocationObject) => void;
  jest.mocked(PhoneLocation.getCurrentPositionAsync).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  try {
    await renderRouter('./src/app', { initialUrl: '/location' });
    await screen.findByLabelText('Call', {}, { timeout: 5000 });
    await fireEvent.press(screen.getByLabelText('My location'));
    await waitFor(() => expect(finish).toBeDefined());
    await fireEvent.press(screen.getByLabelText('Everyone'));
    await act(async () => finish({ coords: { latitude: 21, longitude: 105, accuracy: 20, altitude: null, altitudeAccuracy: null, speed: null, heading: null }, timestamp: Date.now() }));
    expect(screen.queryByText(/Phone,/)).toBeNull();
    expect(prefsStore().getString(PREF.device)).toBe(DEMO_IDS.grandma);
  } finally { AppState.currentState = before; }
});


it.each(['expired', 'open', 'acknowledged', 'false_alarm'] as const)('shows the shared %s incident state in Location', async state => {
  const rows = alarmsSchema.parse([{ id: 'lifecycle', device: DEMO_IDS.grandma, kind: 'SOS', ts: new Date(Date.now() - (state === 'expired' ? 2 * 24 * 3600_000 : 60_000)).toISOString() }]);
  jest.spyOn(FakeApi.prototype, 'alarms').mockResolvedValue(rows);
  if (state === 'acknowledged') markHandled('lifecycle');
  if (state === 'false_alarm') markFalseAlarm('lifecycle');
  await renderFakeApp('/location');
  await screen.findByLabelText('Call', {}, { timeout: 5000 });
  if (state === 'open') {
    expect(await screen.findByLabelText(/Report for Bà nội: SOS/, {}, { timeout: 5000 })).toBeTruthy();
  } else if (state === 'acknowledged') {
    expect(await screen.findByText('Report for Bà nội, being handled')).toBeTruthy();
    expect(screen.queryByLabelText(/Report for Bà nội: SOS/)).toBeNull();
  } else {
    await waitFor(() => expect(FakeApi.prototype.alarms).toHaveBeenCalled());
    expect(screen.queryByLabelText(/Report for Bà nội: SOS/)).toBeNull();
    expect(screen.queryByText('Report for Bà nội, being handled')).toBeNull();
  }
});
