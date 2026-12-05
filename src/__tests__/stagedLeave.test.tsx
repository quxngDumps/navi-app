// Navi Safety: leaving a settings screen with changes waiting asks first, and what is not saved is dropped.
import i18next from 'i18next';
import { router } from 'expo-router';
import { Alert } from 'react-native';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { DEMO_IDS } from '@/api/fake/fixtures';
import { clearJobs } from '@/commands/jobs';
import { stagedFor } from '@/commands/staged';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { sessionSnoozed } from '@/lib/deviceSetup';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(60_000);
const FIND = { timeout: 15_000 };
let view: { unmount: () => unknown } | undefined;
let choice: 'keep' | 'discard' = 'keep';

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
  ['860000000000099', '860000000000097', '860000000000096'].forEach(id => sessionSnoozed.add(id));
  selectWatch(DEMO_IDS.grandpa);
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, buttons) => {
    const pick = choice === 'keep' ? buttons?.find(b => b.style === 'cancel') : buttons?.find(b => b.style === 'destructive');
    pick?.onPress?.();
  });
});
afterEach(() => {
  view?.unmount();
  view = undefined;
  jest.restoreAllMocks();
  clearJobs();
  clearProfiles();
  prefsStore().clearAll();
  setTestProductVariant(null);
  applyVariantStrings();
});

it('going back from a setting screen asks nothing; leaving the overall page with a change waiting asks, and Bỏ thay đổi drops it', async () => {
  view = await renderFakeApp('/team');
  await screen.findByText('Nhân sự', {}, FIND);
  await act(async () => { router.push('/device'); });
  await fireEvent.press(await screen.findByLabelText(/^Cảnh báo ngã/, {}, FIND));
  const sw = await screen.findByLabelText('Bật cảnh báo ngã', {}, FIND);
  await fireEvent(sw, 'valueChange', !sw.props.value);
  await screen.findAllByText('Chờ lưu', {}, FIND);

  // Closing the setting sheet asks nothing; the change stays waiting on the overall page.
  await fireEvent.press(screen.getByLabelText('Đóng'));
  await screen.findByText('1 thay đổi chờ lưu', {}, FIND);
  expect(Alert.alert).not.toHaveBeenCalled();

  // Leaving that page: asked, and Ở lại keeps the page and the change.
  choice = 'keep';
  await fireEvent.press(screen.getByLabelText('Quay lại'));
  await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Bỏ thay đổi chưa lưu?', expect.any(String), expect.any(Array)));
  expect(screen.getByText('1 thay đổi chờ lưu')).toBeTruthy();

  // Again, and discard: the page closes and nothing stays staged for the device.
  choice = 'discard';
  await fireEvent.press(screen.getByLabelText('Quay lại'));
  await waitFor(() => expect(screen.queryByText('1 thay đổi chờ lưu')).toBeNull());
  expect(stagedFor(DEMO_IDS.grandpa)).toHaveLength(0);
});
