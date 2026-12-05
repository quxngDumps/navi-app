// Navi Safety: a device's settings can be sent over Bluetooth. A switch on the device's settings page sends every change that way,
// and when the server could not get a change to the device, the Lưu bar offers Bluetooth once for all of them.
import i18next from 'i18next';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { Alert } from 'react-native';

import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { clearJobs } from '@/commands/jobs';
import { clearStaged } from '@/commands/staged';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

const mockSendOver = jest.fn(async () => 'ok' as const);
const mockSendStaged = jest.fn(async (..._args: unknown[]) => ({ sent: 1, failed: 0, reason: null }));
jest.mock('@/commands/bluetooth', () => {
  const actual = jest.requireActual('@/commands/bluetooth');
  return {
    ...actual,
    sendOverBluetooth: (...args: unknown[]) => (mockSendOver as (...a: unknown[]) => unknown)(...args),
    sendStagedOverBluetooth: (...args: unknown[]) => (mockSendStaged as (...a: unknown[]) => unknown)(...args),
    nudgeServerRead: async () => undefined,
  };
});

jest.setTimeout(60_000);
const FIND = { timeout: 15_000 };

let command: jest.SpyInstance;
let view: { unmount: () => unknown } | undefined;
beforeAll(async () => { initI18n('vi'); await i18next.changeLanguage('vi'); });
beforeEach(() => {
  setTestProductVariant('safety');
  applyVariantStrings();
  clearJobs();
  clearStaged();
  clearProfiles();
  prefsStore().clearAll();
  prefsStore().set(PREF.mode, 'demo');
  prefsStore().set(PREF.onboarded, '1');
  prefsStore().set(PREF.onboardedAt, new Date().toISOString());
  selectWatch(DEMO_IDS.grandpa);
  command = jest.spyOn(FakeApi.prototype, 'command');
  mockSendOver.mockClear();
  mockSendStaged.mockClear();
});
afterEach(() => {
  view?.unmount();
  view = undefined;
  command.mockRestore();
  jest.restoreAllMocks();
  clearJobs();
  clearStaged();
  clearProfiles();
  prefsStore().clearAll();
  setTestProductVariant(null);
  applyVariantStrings();
});

const flip = async (sw: ReturnType<typeof screen.getByLabelText>) => { await fireEvent(sw, 'valueChange', !sw.props.value); };
const stageFall = async () => {
  await fireEvent.press(await screen.findByLabelText(/^Cảnh báo ngã/, {}, FIND));
  await flip(await screen.findByLabelText('Bật cảnh báo ngã', {}, FIND));
  await fireEvent.press(await screen.findByLabelText('Đóng'));
};
const settingCommands = () => command.mock.calls.map(c => c[1] as string).filter(name => name !== 'config_read');

describe('the Bluetooth toggle in the corner of a device\'s settings', () => {
  it('is off until it is turned on, says which Bluetooth name to look for, and turns off again', async () => {
    view = await renderFakeApp('/device');
    const toggle = await screen.findByLabelText('Cài đặt qua Bluetooth', {}, FIND);
    expect(toggle.props.accessibilityState).toMatchObject({ checked: false });
    await fireEvent.press(toggle);
    expect(prefsStore().getString(`bt_mode.${DEMO_IDS.grandpa}`)).toBe('1');
    expect(screen.getByLabelText('Cài đặt qua Bluetooth').props.accessibilityState).toMatchObject({ checked: true });
    expect(await screen.findByText(/EV\*\*_0001/, {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Cài đặt qua Bluetooth'));
    expect(prefsStore().getString(`bt_mode.${DEMO_IDS.grandpa}`)).toBeUndefined();
  });

  it('sends a saved change over Bluetooth and not through the server', async () => {
    prefsStore().set(`bt_mode.${DEMO_IDS.grandpa}`, '1');
    view = await renderFakeApp('/device');
    await stageFall();
    await fireEvent.press(await screen.findByText('Lưu', {}, FIND));
    await waitFor(() => expect(mockSendOver).toHaveBeenCalledWith(DEMO_IDS.grandpa, 'set_fall', expect.objectContaining({ on: expect.any(Boolean) }), expect.any(String)));
    expect(settingCommands()).toEqual([]);
  });
});

describe('when the server could not get a change to the device', () => {
  it('offers Bluetooth once, and sends nothing over Bluetooth unless the person agrees', async () => {
    command.mockResolvedValue({ sent: false, queued: true, after_event: null });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    view = await renderFakeApp('/device');
    await stageFall();
    await fireEvent.press(await screen.findByText('Lưu', {}, FIND));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const [title, body, buttons] = alert.mock.calls[0] as unknown as [string, string, { text: string; onPress?: () => void }[]];
    expect(title).toBe('Gửi qua Bluetooth?');
    expect(body).toContain('1 thay đổi');
    expect(body).toContain('xếp hàng');
    expect(mockSendStaged).not.toHaveBeenCalled();
    const send = buttons!.find(b => b.text === 'Gửi qua Bluetooth')!;
    await act(async () => { send.onPress!(); });
    await waitFor(() => expect(mockSendStaged).toHaveBeenCalledTimes(1));
    expect(mockSendStaged.mock.calls[0]![2]).toHaveLength(1);
  });

  it('does not ask when the server confirmed the change', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    view = await renderFakeApp('/device');
    await stageFall();
    await fireEvent.press(await screen.findByText('Lưu', {}, FIND));
    await waitFor(() => expect(settingCommands()).toContain('set_fall'));
    expect(alert).not.toHaveBeenCalled();
  });
});
