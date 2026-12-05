// Screen-level command flows against the fake watch (demo mode): immediate save with confirmation, revert when the
// watch is offline, and the locate flow on Home. Real timers: the fake watch answers after ~3 s.
import i18next from 'i18next';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(30_000);

beforeAll(async () => {
  initI18n('en');
  await i18next.changeLanguage('en');
});

beforeEach(() => {
  clearProfiles();
  prefsStore().clearAll();
  prefsStore().set(PREF.mode, 'demo');
  prefsStore().set(PREF.onboarded, '1');
  prefsStore().set(PREF.onboardedAt, new Date().toISOString());
});

const renderAt = (url: string) => renderRouter('./src/app', { initialUrl: url });

it('saves a switch immediately and shows the watch confirmed it', async () => {
  selectWatch(DEMO_IDS.grandma);
  await renderAt('/device');
  await fireEvent.press(await screen.findByLabelText('Advanced'));
  const safe = await screen.findByLabelText('Safe mode', {}, { timeout: 5000 });
  expect(screen.getAllByText('Current state unknown').length).toBeGreaterThan(0);

  await fireEvent(safe, 'valueChange', true);
  expect(await screen.findByText('Waiting for device confirmation')).toBeTruthy();
  expect(await screen.findByText('Saved', {}, { timeout: 10_000 })).toBeTruthy();
});

it('reverts the switch and explains when the watch is offline', async () => {
  selectWatch(DEMO_IDS.child);
  await renderAt('/device');
  expect(await screen.findByText(/The watch is not connected, so settings cannot be changed/, {}, { timeout: 5000 })).toBeTruthy();
  const removed = screen.getByLabelText('Watch taken off');

  await fireEvent(removed, 'valueChange', true);
  expect(await screen.findByText('The watch is not connected right now. Try again later.', {}, { timeout: 5000 })).toBeTruthy();
  await waitFor(() => expect(screen.getByLabelText('Watch taken off').props.value).toBe(false));
});

it('"Update location" asks the watch and reports a fresh position', async () => {
  selectWatch(DEMO_IDS.grandma);
  await renderAt('/');
  await fireEvent.press(await screen.findByLabelText('Update location', {}, { timeout: 5000 }));
  expect(await screen.findByText('Asking the watch where it is…', {}, { timeout: 5000 })).toBeTruthy();
  expect(await screen.findByText('Location updated.', {}, { timeout: 15_000 })).toBeTruthy();
});

it('"Ring" on an offline watch says so', async () => {
  selectWatch(DEMO_IDS.child);
  await renderAt('/');
  await fireEvent.press(await screen.findByLabelText('Device status'));
  await fireEvent.press(await screen.findByLabelText('Ring', {}, { timeout: 5000 }));
  expect(await screen.findByText('The watch is not connected right now. Try again later.', {}, { timeout: 5000 })).toBeTruthy();
});

it('Alerts tab lists the alarms in personal words; SOS opens the emergency screen', async () => {
  const original = FakeApi.prototype.alarms;
  const spy = jest.spyOn(FakeApi.prototype, 'alarms').mockImplementation(async function (this: FakeApi, id) {
    return (await original.call(this, id)).map(a => a.id === '40' ? { ...a, ts: new Date().toISOString() } : a);
  });
  selectWatch(DEMO_IDS.grandma);
  await renderFakeApp('/alerts');
  expect(await screen.findByText('Bà nội took the watch off', {}, { timeout: 5000 })).toBeTruthy();
  await fireEvent.press(screen.getByText(/Bà nội pressed the SOS button/));
  expect(await screen.findByText('Emergency alert', {}, { timeout: 5000 })).toBeTruthy();
  expect(screen.getByText('Call 115')).toBeTruthy();
  await fireEvent.press(await screen.findByText('I’m handling it'));
  expect(await screen.findByText('Marked as being handled')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('False alarm'));
  expect(await screen.findByText('False alarm')).toBeTruthy();
  expect(screen.queryByLabelText('I’m handling it')).toBeNull();
  spy.mockRestore();
});

it('"Call" without a saved number asks for it in place, saves it and dials', async () => {
  const { Linking } = jest.requireActual('react-native') as typeof import('react-native');
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  selectWatch(DEMO_IDS.grandma);
  await renderAt('/');
  await fireEvent.press(await screen.findByLabelText('Call', {}, { timeout: 5000 }));
  expect(await screen.findByText('Bà nội’s phone number')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Phone number'), '0900 000 009');
  await fireEvent.press(screen.getByText('Save and call'));
  expect(open).toHaveBeenCalledWith('tel:0900000009');
  open.mockRestore();
});
