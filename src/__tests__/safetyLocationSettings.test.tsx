// Navi Safety, Vị trí: the worker card has one tap to the device settings for admins and team leads, and none for operators.
import i18next from 'i18next';
import { fireEvent, screen } from 'expo-router/testing-library';

import { DEMO_IDS } from '@/api/fake/fixtures';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

let mockCan = true;
jest.mock('@/session/session', () => {
  const actual = jest.requireActual('@/session/session');
  return { ...actual, useAccount: () => ({ ...actual.useAccount(), canConfigure: mockCan }) };
});

jest.setTimeout(40_000);
const FIND = { timeout: 15_000 };
let view: { unmount: () => unknown } | undefined;

beforeAll(async () => { initI18n('vi'); await i18next.changeLanguage('vi'); });
beforeEach(() => {
  setTestProductVariant('safety');
  applyVariantStrings();
  clearProfiles();
  prefsStore().clearAll();
  prefsStore().set(PREF.mode, 'demo');
  prefsStore().set(PREF.onboarded, '1');
  selectWatch(DEMO_IDS.grandpa);
});
afterEach(() => {
  view?.unmount();
  view = undefined;
  mockCan = true;
  clearProfiles();
  prefsStore().clearAll();
  setTestProductVariant(null);
  applyVariantStrings();
});

it('an admin or team lead opens the device settings from the card with one tap', async () => {
  view = await renderFakeApp('/worker?id=' + DEMO_IDS.grandpa);
  await fireEvent.press(await screen.findByLabelText(/^Cài đặt thiết bị/, {}, FIND));
  // The overall settings page of that worker.
  expect(await screen.findByLabelText(/^Cảnh báo ngã/, {}, FIND)).toBeTruthy();
});

it('an operator gets no settings action on the card', async () => {
  mockCan = false;
  view = await renderFakeApp('/worker?id=' + DEMO_IDS.grandpa);
  expect(await screen.findByText('Gọi', {}, FIND)).toBeTruthy();
  expect(screen.queryByLabelText(/^Cài đặt thiết bị/)).toBeNull();
  expect(screen.queryByText('Cài đặt')).toBeNull();
});
