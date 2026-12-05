import i18next from 'i18next';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import * as RN from 'react-native';

import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { clearJobs, getJob, jobKey } from '@/commands/jobs';
import { initI18n } from '@/i18n';
import { clearProfiles, getProfiles, setContactLabels } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(30_000);
beforeAll(async () => { initI18n('en'); await i18next.changeLanguage('en'); });
beforeEach(() => {
  clearJobs(); clearProfiles(); prefsStore().clearAll();
  prefsStore().set(PREF.mode, 'demo'); prefsStore().set(PREF.onboarded, '1');
  selectWatch(DEMO_IDS.grandma);
});
afterEach(() => { clearJobs(); jest.restoreAllMocks(); });

it('keeps Call in Location peek and completes a missing number through the existing phone sheet', async () => {
  const dial = jest.spyOn(RN.Linking, 'openURL').mockResolvedValue(undefined);
  await renderFakeApp('/location');
  await screen.findByLabelText('Call');
  expect(screen.getByLabelText('Update location')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Call'));
  await fireEvent.changeText(await screen.findByLabelText('Phone number'), '0900 000 009');
  await fireEvent.press(screen.getByLabelText('Save and call'));
  expect(dial).toHaveBeenCalledWith('tel:0900000009');
});

it('keeps common settings visible and advanced controls/reminders out of the main Device surface', async () => {
  await renderFakeApp('/device');
  await screen.findByLabelText('Move reminder');
  expect(screen.queryByLabelText('Safe mode')).toBeNull();
  expect(screen.queryByLabelText('Step counting')).toBeNull();
  expect(screen.queryByText('Alarm clock')).toBeNull();
  expect(screen.queryByLabelText('Save')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Advanced'));
  expect(screen.getByLabelText('Step counting')).toBeTruthy();
  expect(screen.getByLabelText('Safe mode')).toBeTruthy();
});

it('edits one ReachFar contact while preserving other numbers, then reorders labels and slots accessibly', async () => {
  const command = jest.spyOn(FakeApi.prototype, 'command');
  await renderFakeApp('/device');
  await fireEvent.press(await screen.findByLabelText('Edit contact 2'));
  await fireEvent.changeText(screen.getByLabelText('Contact label'), 'Son');
  await fireEvent.changeText(screen.getByLabelText('Phone number'), '0900000009');
  await fireEvent.press(screen.getByLabelText('Save'));
  await waitFor(() => expect(getProfiles().labels?.[DEMO_IDS.grandma]?.contacts?.['2']).toMatchObject({ label: 'Son', number: '0900000009' }), { timeout: 15_000 });
  const first = command.mock.calls.filter(call => call[1] === 'sos');
  expect(first).toHaveLength(1);
  expect(first[0]?.[2]).toEqual({ n1: '0900000001', n2: '0900000009', n3: '' });
  await fireEvent(await screen.findByLabelText('Reorder contact 2'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  await waitFor(() => expect(getProfiles().labels?.[DEMO_IDS.grandma]?.contacts?.['1']).toMatchObject({ label: 'Son', number: '0900000009' }), { timeout: 15_000 });
  expect(command.mock.calls.filter(call => call[1] === 'sos')).toHaveLength(2);
  expect(command.mock.calls.filter(call => call[1] === 'sos')[1]?.[2]).toEqual({ n1: '0900000009', n2: '0900000001', n3: '' });
});

it('rewrites EView contacts sequentially with their SMS/call flags and phone-local labels', async () => {
  selectWatch(DEMO_IDS.grandpa);
  setContactLabels(DEMO_IDS.grandpa, [{ slot: 1, number: '0900000001', label: 'Son' }, { slot: 2, number: '0900000002', label: 'Daughter' }]);
  const command = jest.spyOn(FakeApi.prototype, 'command');
  await renderFakeApp('/device');
  await fireEvent(await screen.findByLabelText('Reorder contact 2'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  await waitFor(() => expect(getProfiles().labels?.[DEMO_IDS.grandpa]?.contacts?.['1']?.label).toBe('Daughter'), { timeout: 15_000 });
  expect(command.mock.calls.filter(call => call[1] === 'set_contact').map(call => call[2])).toEqual([
    { slot: 1, number: '0900000002', sms: false, call: true },
    { slot: 2, number: '0900000001', sms: true, call: true },
  ]);
});

it('keeps an offline EView change pending and restores its desired value from the queue after local jobs clear', async () => {
  selectWatch(DEMO_IDS.nana);
  await renderFakeApp('/device');
  await fireEvent(await screen.findByLabelText('Fall alert'), 'valueChange', false);
  await waitFor(() => expect(getJob(jobKey(DEMO_IDS.nana, 'set_fall'))).toMatchObject({ state: 'done', result: 'queued' }));
  await act(() => clearJobs());
  expect(screen.getByLabelText('Fall alert').props.value).toBe(false);
  expect(screen.getByLabelText('Fall alert').props.disabled).toBe(true);
  expect(screen.getAllByText('Waiting for device confirmation').length).toBeGreaterThan(0);
});

it('never sends a weekly reminder with zero days, and stores a suggested reminder name locally', async () => {
  const original = FakeApi.prototype.state;
  jest.spyOn(FakeApi.prototype, 'state').mockImplementation(async function (this: FakeApi, id) {
    const state = await original.call(this, id);
    return { ...state, latest: { ...state.latest, REMIND: { args: ['07:00-0-1', '12:00-0-2', '19:00-1-3-1000000'], ts: new Date().toISOString(), source: 'fake' } } };
  });
  const command = jest.spyOn(FakeApi.prototype, 'command');
  await renderFakeApp('/reminders?slot=2');
  await fireEvent.press(await screen.findByLabelText('Su'));
  expect(await screen.findByText('Choose at least one weekday. This change has not been sent.')).toBeTruthy();
  expect(command.mock.calls.filter(call => call[1] === 'alarms')).toHaveLength(0);
  await fireEvent.press(screen.getByLabelText('Mo'));
  await waitFor(() => expect(command.mock.calls.filter(call => call[1] === 'alarms')).toHaveLength(1));
  expect(command.mock.calls.find(call => call[1] === 'alarms')?.[2]).toMatchObject({ mask: '0100000', t1: '07:00', t2: '12:00' });
  await waitFor(() => expect(getJob(jobKey(DEMO_IDS.grandma, 'alarms'))).toMatchObject({ state: 'done', result: 'ok' }), { timeout: 10_000 });
  await fireEvent.press(screen.getByLabelText('Name this reminder'));
  await fireEvent.press(screen.getByLabelText('Evening medicine'));
  await fireEvent.press(screen.getByLabelText('Save'));
  expect(getProfiles().labels?.[DEMO_IDS.grandma]?.alarms?.['2']).toBe('Evening medicine');
});

it('keeps Health data-only and frames steps against a typical day rather than a target', async () => {
  await renderFakeApp('/health');
  expect(await screen.findByText(/Usually about/)).toBeTruthy();
  expect(screen.queryByLabelText('Move reminder')).toBeNull();
  expect(screen.queryByLabelText('Step counting')).toBeNull();
  expect(screen.queryByText('Reminders')).toBeNull();
  expect(screen.queryByText(/Goal:/)).toBeNull();
});

it('routes Care’s incomplete-profile row to the selected wearer and explains the phone-number feature', async () => {
  await renderFakeApp('/care');
  await fireEvent.press(await screen.findByLabelText(/^Complete profile/));
  expect(await screen.findByText('Call uses this watch’s SIM phone number.')).toBeTruthy();
  expect(screen.getByLabelText('Short name').props.value).toBe('Bà nội');
});

it.each([1.3, 2])('keeps Home status labels available without truncation at %s× system text', async fontScale => {
  jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({ width: 320, height: 640, scale: 1, fontScale });
  await renderFakeApp('/');
  expect((await screen.findByText('Connected to server')).props.numberOfLines).toBeUndefined();
  await fireEvent.press(screen.getByLabelText('Device status'));
  expect(screen.getByLabelText(/^Signal: (Strong|Fair|Weak|Unknown)$/)).toBeTruthy();
  expect(screen.getByLabelText('Call')).toBeTruthy();
});

it('labels the emergency shortcut as 115 and opens that number in the phone dialer', async () => {
  const dial = jest.spyOn(RN.Linking, 'openURL').mockResolvedValue(undefined);
  await renderFakeApp('/');
  await fireEvent.press(await screen.findByLabelText('Call 115'));
  expect(dial).toHaveBeenCalledWith('tel:115');
  expect(screen.getByLabelText('Call')).toBeTruthy();
});
