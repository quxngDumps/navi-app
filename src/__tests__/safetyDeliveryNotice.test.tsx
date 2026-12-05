import { screen, fireEvent } from 'expo-router/testing-library';
import i18next from 'i18next';

import { DEMO_IDS } from '@/api/fake/fixtures';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(30_000);

let mockPerm: 'granted' | 'denied' = 'denied';
jest.mock('@/hooks/useAlertHealth', () => ({
  useAlertHealth: () => ({ perm: mockPerm, lastCheck: null, lastBackground: null, lastError: null, backgroundStale: false, refresh: () => undefined }),
}));

describe('Navi Safety Overview: alert delivery', () => {
  let view: any;

  beforeAll(async () => {
    initI18n('vi');
    await i18next.changeLanguage('vi');
  });

  beforeEach(() => {
    setTestProductVariant('safety');
    applyVariantStrings();
    clearProfiles();
    prefsStore().clearAll();
    prefsStore().set(PREF.mode, 'demo');
    prefsStore().set(PREF.onboarded, '1');
    selectWatch(DEMO_IDS.grandpa);
  });

  afterEach(async () => {
    if (view && typeof view.unmount === 'function') view.unmount();
    view = undefined;
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('says so first when notifications are off, and opens the fix', async () => {
    mockPerm = 'denied';
    view = await renderFakeApp('/');
    const notice = await screen.findByLabelText(/Thông báo đang tắt\. Khắc phục/, {}, { timeout: 15_000 });
    expect(notice).toBeTruthy();
    await fireEvent.press(notice);
    expect(await screen.findByText('Kiểm tra nhận thông báo', {}, { timeout: 15_000 })).toBeTruthy();
  });

  it('shows nothing when alerts can reach the phone', async () => {
    mockPerm = 'granted';
    view = await renderFakeApp('/');
    expect(await screen.findByLabelText(/^Quá hạn điểm danh: \d+$/, {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.queryByLabelText(/Thông báo đang tắt/)).toBeNull();
  });
});
