// Navi Safety: the device settings page reads the device again by itself and has no sync line or reload button.
import i18next from 'i18next';
import { screen } from 'expo-router/testing-library';
import { waitFor } from '@testing-library/react-native';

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

describe('settings page of an EView device', () => {
  it('reads the device by itself when the settings are old, with no sync line and no reload button', async () => {
    view = await renderFakeApp('/device');
    await screen.findByLabelText(/^Cảnh báo ngã/, {}, FIND);
    await waitFor(() => expect(command.mock.calls.map(c => c[1])).toContain('config_read'), FIND);
    expect(screen.queryByText(/Đồng bộ từ thiết bị/)).toBeNull();
    expect(screen.queryByLabelText('Tải lại')).toBeNull();
  });
});
