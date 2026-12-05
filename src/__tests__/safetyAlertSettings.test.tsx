import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Notifications from 'expo-notifications';
import i18next from 'i18next';
import { Platform } from 'react-native';

import { DEMO_IDS } from '@/api/fake/fixtures';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(30_000);

describe('Navi Safety: notification categories and ownership', () => {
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

  afterEach(() => {
    if (view && typeof view.unmount === 'function') view.unmount();
    view = undefined;
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('lists each worker-safety alarm as its own switch and no watch-removed switch', async () => {
    view = await renderFakeApp('/alert-settings');
    for (const label of ['Bất động quá lâu', 'Nghiêng người', 'Quá hạn điểm danh', 'Phát hiện ngã']) {
      expect(await screen.findByText(label, {}, { timeout: 15_000 })).toBeTruthy();
    }
    expect(screen.queryByText(/Tháo thiết bị|Tháo đồng hồ/)).toBeNull();
    expect(screen.queryByText(/Có người vào khu vực/)).toBeNull();
  });

  it('shows who owns each incident, with Accept on the unowned one, and no red band on the incidents tab', async () => {
    view = await renderFakeApp('/alerts');
    expect((await screen.findAllByText('Chưa ai tiếp nhận', {}, { timeout: 15_000 })).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('Tiếp nhận')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/sự cố chưa ai tiếp nhận/)).toBeNull();
    expect(screen.queryByText('Cần xử lý')).toBeNull();
  });

  it('uses one word for a fall and drops Man-Down from alarm names', async () => {
    expect(i18next.t('al_fall')).toBe('Phát hiện ngã');
    expect(i18next.t('a_NO_MOTION')).toBe('Cảnh báo bất động');
  });

  it('exposes SOS, Fall and Urgent DND bypass rows on Android and tests the SOS siren channel', async () => {
    const origOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const startActivity = jest.spyOn(IntentLauncher, 'startActivityAsync');
    const schedule = jest.spyOn(Notifications, 'scheduleNotificationAsync');
    try {
      view = await renderFakeApp('/alert-settings');
      expect(await screen.findByText('Bỏ qua Không làm phiền (SOS)', {}, { timeout: 15_000 })).toBeTruthy();
      expect(screen.getByText('Bỏ qua Không làm phiền (Ngã)')).toBeTruthy();
      expect(screen.getByText('Bỏ qua Không làm phiền (Khẩn cấp khác)')).toBeTruthy();

      startActivity.mockClear();
      await fireEvent.press(screen.getByText('Bỏ qua Không làm phiền (SOS)'));
      await waitFor(() =>
        expect(startActivity).toHaveBeenCalledWith(
          'android.settings.CHANNEL_NOTIFICATION_SETTINGS',
          expect.objectContaining({
            extra: expect.objectContaining({ 'android.provider.extra.CHANNEL_ID': 'urgent_sos' }),
          }),
        ),
      );

      schedule.mockClear();
      await fireEvent.press(screen.getByText('Gửi thử'));
      await waitFor(() =>
        expect(schedule).toHaveBeenCalledWith(
          expect.objectContaining({
            content: expect.objectContaining({ sound: 'notice_siren.wav' }),
            trigger: expect.objectContaining({ channelId: 'urgent_sos' }),
          }),
        ),
      );
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    }
  });
});
