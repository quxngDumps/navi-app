// Navi Safety: the fall alarm screen is the on/off switch, the sensitivity slider and the call switch. The three presets are gone.
import i18next from 'i18next';
import { fireEvent, screen } from 'expo-router/testing-library';

import { DEMO_IDS } from '@/api/fake/fixtures';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(40_000);
const FIND = { timeout: 15_000 };

beforeAll(async () => { initI18n('vi'); await i18next.changeLanguage('vi'); });
beforeEach(() => {
  setTestProductVariant('safety');
  applyVariantStrings();
  clearProfiles();
  prefsStore().clearAll();
  prefsStore().set(PREF.mode, 'demo');
  prefsStore().set(PREF.onboarded, '1');
  prefsStore().set(PREF.onboardedAt, new Date().toISOString());
  selectWatch(DEMO_IDS.grandpa);
});
afterEach(() => {
  clearProfiles();
  prefsStore().clearAll();
  setTestProductVariant(null);
  applyVariantStrings();
});

it('shows the switch, three named sensitivity presets and the call switch, with the 1 to 9 slider under Nâng cao', async () => {
  await renderFakeApp('/device-setting?key=fall');
  expect(await screen.findByText('Bật cảnh báo ngã', {}, FIND)).toBeTruthy();
  // Presets are named by sensitivity, not by a level number.
  expect(await screen.findByText('Nhạy thấp', {}, FIND)).toBeTruthy();
  expect(screen.getByText('Nhạy trung bình')).toBeTruthy();
  expect(screen.getByText('Nhạy cao')).toBeTruthy();
  expect(screen.queryByText(/mức [258]/)).toBeNull();
  expect(await screen.findByText('Gọi số khẩn cấp khi báo ngã', {}, FIND)).toBeTruthy();
  // The slider is one tap away, not repeated on the page.
  expect(screen.queryByText('Tinh chỉnh độ nhạy')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Nâng cao'));
  expect(await screen.findByText('Tinh chỉnh độ nhạy', {}, FIND)).toBeTruthy();
});
