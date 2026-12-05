import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import i18next from 'i18next';

import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { clearServerIncidents } from '@/state/serverIncidents';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(40_000);
const FIND = { timeout: 15_000 };

describe('Navi Safety full-screen incident popup and SafetyIncident screen', () => {
  let view: any;

  beforeAll(async () => {
    initI18n('vi');
    await i18next.changeLanguage('vi');
  });

  beforeEach(() => {
    clearServerIncidents();
    setTestProductVariant('safety');
    applyVariantStrings();
    clearProfiles();
    prefsStore().clearAll();
    prefsStore().set(PREF.mode, 'demo');
    prefsStore().set(PREF.onboarded, '1');
  });

  afterEach(() => {
    if (view && typeof view.unmount === 'function') view.unmount();
    view = undefined;
    clearServerIncidents();
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('pops full-screen on a new issue and lets the manager dismiss or accept into /sos', async () => {
    view = await renderFakeApp('/simulate');
    await fireEvent.press(await screen.findByLabelText('KS. Quân', {}, FIND));
    await fireEvent.press(await screen.findByLabelText('Té ngã', {}, FIND));
    await fireEvent.press(screen.getByText('Tạo sự cố'));

    expect(await screen.findByText('Sự cố khẩn cấp', {}, FIND)).toBeTruthy();
    expect(screen.getByText('Xem chi tiết')).toBeTruthy();
    // The phone rings while the takeover is up, on a loop.
    const { __player: ring } = jest.requireMock('expo-audio');
    await waitFor(() => expect(ring.play).toHaveBeenCalled());
    expect(ring.loop).toBe(true);
    // It starts at half gain; the louder steps come after 30 s and 60 s.
    expect(ring.volume).toBe(0.5);

    // Mute stops the sound but leaves the incident on screen.
    ring.pause.mockClear();
    await fireEvent.press(screen.getByLabelText('Tắt tiếng'));
    expect(ring.pause).toHaveBeenCalled();
    expect(screen.getByText('Sự cố khẩn cấp')).toBeTruthy();
    expect(screen.getByLabelText('Đã tắt tiếng')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Để sau'));
    await waitFor(() => expect(screen.queryByText('Sự cố khẩn cấp')).toBeNull());
  });

  it('accepts from the popup straight into the updated SafetyIncident screen', async () => {
    view = await renderFakeApp('/simulate');
    await fireEvent.press(await screen.findByLabelText('KS. Quân', {}, FIND));
    await fireEvent.press(await screen.findByLabelText('Bấm nút SOS', {}, FIND));
    await fireEvent.press(screen.getByText('Tạo sự cố'));

    expect(await screen.findByText('Sự cố khẩn cấp', {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Tiếp nhận sự cố'));

    expect(await screen.findByText('Ghi kết quả liên hệ', {}, FIND)).toBeTruthy();
    expect(screen.getByText('Thêm ghi chú')).toBeTruthy();
    expect(screen.getByText('Bàn giao')).toBeTruthy();
    expect(screen.getByText('Đóng sự cố')).toBeTruthy();
  });

  it('shows telemetry, site context, sticky actions and timeline on unowned SafetyIncident', async () => {
    view = await renderFakeApp('/sos?id=105&device=860000000000001');

    expect(await screen.findByText('BV. Hùng', {}, FIND)).toBeTruthy();
    expect(screen.getByText('Cảnh báo bất động')).toBeTruthy();
    expect(screen.getAllByText(/Kho vật tư A/).length).toBeGreaterThan(0);
    expect(screen.getByText('Pin 72%')).toBeTruthy();
    // The profile opens from the name row; the header no longer has a second button for it.
    expect(screen.getByLabelText('BV. Hùng. Hồ sơ nhân sự')).toBeTruthy();
    expect(screen.getByText('Tiếp nhận sự cố')).toBeTruthy();
    expect(screen.getByText('Gọi cấp cứu 115')).toBeTruthy();
    expect(screen.getByText('Diễn biến')).toBeTruthy();
  });
});
