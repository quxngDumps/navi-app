// Navi Safety: emergency contacts wait for the Lưu bar too. Add, remove and reorder change a draft; Lưu sends only what differs.
import i18next from 'i18next';
import { Alert } from 'react-native';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { clearJobs } from '@/commands/jobs';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(90_000);
const FIND = { timeout: 15_000 };

let command: jest.SpyInstance;
let view: { unmount: () => unknown } | undefined;

beforeAll(async () => { initI18n('vi'); await i18next.changeLanguage('vi'); });
beforeEach(() => {
  setTestProductVariant('safety');
  applyVariantStrings();
  clearJobs();
  clearProfiles();
  prefsStore().clearAll();
  prefsStore().set(PREF.mode, 'demo');
  prefsStore().set(PREF.onboarded, '1');
  prefsStore().set(PREF.onboardedAt, new Date().toISOString());
  selectWatch(DEMO_IDS.grandpa);
  command = jest.spyOn(FakeApi.prototype, 'command');
  // The confirm dialog for a removal: press its destructive button.
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find(b => b.style === 'destructive')?.onPress?.());
});
afterEach(() => {
  view?.unmount();
  view = undefined;
  command.mockRestore();
  jest.restoreAllMocks();
  clearJobs();
  clearProfiles();
  prefsStore().clearAll();
  setTestProductVariant(null);
  applyVariantStrings();
});

const sent = () => command.mock.calls.filter(c => c[1] !== 'config_read').map(c => c[1] as string);

const WAITING = '1 thay đổi chờ lưu';
const openContacts = async () => { await fireEvent.press(await screen.findByLabelText(/^Liên hệ khẩn cấp/, {}, FIND)); };
const back = async () => { await fireEvent.press(screen.getByLabelText('Quay lại')); };

it('a removal waits as a draft on the overall page, Hủy brings the contact back, and Lưu clears the slot on the device', async () => {
  view = await renderFakeApp('/device');
  await openContacts();
  // The contact the fake device reports.
  expect(await screen.findByText('0901234567', {}, FIND)).toBeTruthy();

  // Remove it: it leaves the list and shows as waiting; the bar is on this screen too and nothing is sent.
  await fireEvent.press(screen.getAllByLabelText('Xóa')[0]!);
  await waitFor(() => expect(screen.queryByText('0901234567')).toBeNull());
  expect(screen.getAllByText('Lưu').length).toBeGreaterThan(0);
  expect(sent()).toEqual([]);

  // Back on the overall page: the bar counts it, and Hủy puts the contact back.
  await back();
  expect(await screen.findByText(WAITING, {}, FIND)).toBeTruthy();
  await fireEvent.press(screen.getByText('Hủy'));
  await waitFor(() => expect(screen.queryByText(WAITING)).toBeNull());
  await openContacts();
  expect(await screen.findByText('0901234567', {}, FIND)).toBeTruthy();
  expect(sent()).toEqual([]);

  // Remove again, go back, Lưu: exactly one clear for that slot.
  await fireEvent.press(screen.getAllByLabelText('Xóa')[0]!);
  await waitFor(() => expect(screen.queryByText('0901234567')).toBeNull());
  await back();
  await screen.findByText(WAITING, {}, FIND);
  await fireEvent.press(screen.getByText('Lưu'));
  // The other number moves up to slot 1, then the old last slot is cleared.
  await waitFor(() => expect(sent()).toEqual(['set_contact', 'clear_contact']), FIND);
  // Slot 1 now holds the number that was in slot 2, and slot 2 is the one cleared.
  const slots = command.mock.calls.filter(c => c[1] !== 'config_read').map(c => [c[1], (c[2] as { slot: number }).slot]);
  expect(slots).toEqual([['set_contact', 1], ['clear_contact', 2]]);
});

it('reordering contacts moves the second number to slot 1 in draft and Lưu sends both updated slots', async () => {
  selectWatch(DEMO_IDS.nana);
  view = await renderFakeApp('/device');
  await openContacts();
  expect(await screen.findByText('0901234567', {}, FIND)).toBeTruthy();

  await fireEvent.press(screen.getByLabelText('Thêm số khẩn cấp'));
  await fireEvent.changeText(await screen.findByLabelText('Số điện thoại', {}, FIND), '0907654321');
  await fireEvent.press(screen.getByText('Lưu'));
  expect((await screen.findAllByText('0907654321', {}, FIND)).length).toBeGreaterThan(0);

  const upButtons = screen.getAllByLabelText('Lên');
  await fireEvent.press(upButtons[1]!);
  expect(screen.getAllByText('0907654321').length).toBeGreaterThan(0);
  expect(screen.getAllByText('0901234567').length).toBeGreaterThan(0);
  expect(screen.getByLabelText('Đổi vị trí số khẩn cấp 2')).toBeTruthy();
  expect(sent()).toEqual([]);

  await back();
  await screen.findByText(WAITING, {}, FIND);
  await fireEvent.press(screen.getByText('Lưu'));
  await waitFor(() => expect(sent()).toEqual(['set_contact', 'set_contact']), FIND);
  const calls = command.mock.calls.filter(c => c[1] === 'set_contact').map(c => c[2] as { slot: number; number: string });
  expect(calls).toEqual([
    { slot: 1, number: '0907654321', sms: true, call: true },
    { slot: 2, number: '0901234567', sms: true, call: true },
  ]);
});

it('lets Gọi and SMS be switched on a contact, and Lưu sends the change', async () => {
  view = await renderFakeApp('/device');
  await openContacts();
  await fireEvent.press(await screen.findByLabelText('Sửa số khẩn cấp 1', {}, FIND));
  const sms = await screen.findByLabelText('Nhắn SMS', {}, FIND);
  // Both switches must be usable while nothing is being sent (they were disabled by an inverted check).
  expect(sms.props.disabled).toBeFalsy();
  expect(screen.getByLabelText('Gọi điện').props.disabled).toBeFalsy();
  const wasSms = sms.props.value as boolean;
  const wasCall = screen.getByLabelText('Gọi điện').props.value as boolean;
  // One of the two has to stay on, so only SMS is switched here.
  await fireEvent(sms, 'valueChange', !wasSms);
  await fireEvent.press(screen.getByText('Lưu'));
  await back();
  await screen.findByText(WAITING, {}, FIND);
  await fireEvent.press(screen.getByText('Lưu'));
  await waitFor(() => expect(sent()).toEqual(['set_contact']), FIND);
  const args = command.mock.calls.find(c => c[1] === 'set_contact')![2] as { slot: number; sms: boolean; call: boolean };
  expect(args).toMatchObject({ slot: 1, sms: !wasSms, call: wasCall });
});

it('shows the name the device holds, ahead of the label typed in the app', async () => {
  const original = FakeApi.prototype.settings;
  jest.spyOn(FakeApi.prototype, 'settings').mockImplementation(function (this: FakeApi, ...args: Parameters<FakeApi['settings']>) {
    return original.apply(this, args).then(r => ({ ...r, settings: { ...r.settings, contacts: (r.settings.contacts ?? []).map(c => (c.number ? { ...c, name: 'Bác Hai' } : c)) } }));
  });
  selectWatch(DEMO_IDS.nana);
  view = await renderFakeApp('/device');
  expect(await screen.findByText('Bác Hai', {}, FIND)).toBeTruthy();
  expect(screen.queryByText('Con gái')).toBeNull();
  await openContacts();
  expect(await screen.findByText('Bác Hai', {}, FIND)).toBeTruthy();
});
