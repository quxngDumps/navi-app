// Navi Safety: device settings wait for the sticky Lưu bar instead of going to the device as they are changed.
import i18next from 'i18next';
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

jest.setTimeout(60_000);
const FIND = { timeout: 15_000 };

let command: jest.SpyInstance;
let view: { unmount: () => unknown } | undefined;
const open = async (url: string) => { view = await renderFakeApp(url); };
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
});
afterEach(() => {
  view?.unmount();
  view = undefined;
  command.mockRestore();
  clearJobs();
  clearProfiles();
  prefsStore().clearAll();
  setTestProductVariant(null);
  applyVariantStrings();
});

/** The setting commands the screen sent (reading the device's settings is not one). */
/** Flips a switch the way the user does: to the opposite of what it shows now. */
const flip = async (sw: ReturnType<typeof screen.getByLabelText>) => { await fireEvent(sw, 'valueChange', !sw.props.value); };
const sent = () => command.mock.calls.map(c => c[1] as string).filter(name => name !== 'config_read');

const WAITING = '1 thay đổi chờ lưu';
const closeSheet = async () => { await fireEvent.press(screen.getByLabelText('Đóng')); };
const openFallFromOverallPage = async () => {
  await fireEvent.press(await screen.findByLabelText(/^Cảnh báo ngã/, {}, FIND));
  await flip(await screen.findByLabelText('Bật cảnh báo ngã', {}, FIND));
};

// A setting screen opened by a link has no overall page under it, so it carries the bar itself.
describe('a setting screen opened on its own', () => {
  it('shows the Lưu bar itself and Hủy drops the change', async () => {
    await open('/device-setting?key=fall');
    await flip(await screen.findByLabelText('Bật cảnh báo ngã', {}, FIND));
    expect(await screen.findByText(WAITING, {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByText('Hủy'));
    await waitFor(() => expect(screen.queryByText(WAITING)).toBeNull());
    expect(sent()).toEqual([]);
  });
});

// An alarm switches right on its tile on the overall page; the change waits for Lưu like any other.
describe('a quick switch on the overall page', () => {
  it('stages the change on the tile and sends nothing', async () => {
    await open('/device');
    await flip(await screen.findByLabelText('Bật hoặc tắt Cảnh báo ngã', {}, FIND));
    expect(await screen.findByText(WAITING, {}, FIND)).toBeTruthy();
    expect(screen.getByLabelText(/^Cảnh báo ngã: Chờ lưu/)).toBeTruthy();
    expect(sent()).toEqual([]);
    await fireEvent.press(screen.getByText('Hủy'));
    await waitFor(() => expect(screen.queryByText(WAITING)).toBeNull());
    expect(sent()).toEqual([]);
  });
  it('the device card is one short card with the whole IMEI once', async () => {
    await open('/device');
    await screen.findByLabelText(/^Cảnh báo ngã/, {}, FIND);
    expect(screen.getAllByText(/^IMEI: /)).toHaveLength(1);
  });
});

// One render for the whole walk: awaited events only, and Lưu last because it starts the real send, which keeps polling the
// fake device after the assertion.
describe('the Lưu bar on the overall settings page', () => {
  it('collects changes from the setting screens, marks the tile, and sends on Lưu', async () => {
    await open('/device');

    // 1. A change made in a setting sheet: the bar is there too, nothing sent.
    await openFallFromOverallPage();
    expect((await screen.findAllByText('Chờ lưu', {}, FIND)).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(WAITING, {}, FIND)).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Lưu').length).toBeGreaterThan(0);
    expect(sent()).toEqual([]);

    // 2. Closing the sheet returns to the overall page: the bar counts it and the tile says it is waiting.
    await closeSheet();
    expect(await screen.findByText(WAITING, {}, FIND)).toBeTruthy();
    expect(screen.getByLabelText(/^Cảnh báo ngã: Chờ lưu/)).toBeTruthy();
    expect(sent()).toEqual([]);

    // 3. Hủy drops it: the tile shows its own value again and nothing was sent.
    await fireEvent.press(screen.getByText('Hủy'));
    await waitFor(() => expect(screen.queryByText(WAITING)).toBeNull());
    expect(screen.queryByLabelText(/^Cảnh báo ngã: Chờ lưu/)).toBeNull();
    expect(sent()).toEqual([]);

    // 4. Change it again, close the sheet, and Lưu sends it: exactly one command for the setting.
    await openFallFromOverallPage();
    await closeSheet();
    await screen.findByText(WAITING, {}, FIND);
    await fireEvent.press(screen.getByText('Lưu'));
    await waitFor(() => expect(sent()).toEqual(['set_fall']), FIND);
    // The result says Thành công, not that something was sent.
    expect((await screen.findAllByText('Thành công', {}, { timeout: 30_000 })).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Đã gửi/)).toBeNull();
  });
});
