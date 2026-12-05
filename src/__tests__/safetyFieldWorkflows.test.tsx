import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import i18next from 'i18next';
import { Share } from 'react-native';

import { FakeApi } from '@/api/fake/fakeApi';
import { HOLD_MS } from '@/components/HoldToConfirm';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { clearServerIncidents } from '@/state/serverIncidents';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(60_000);
const FIND = { timeout: 15_000 };

describe('Navi Safety field workflows', () => {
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
    prefsStore().set(PREF.demoRole, 'admin');
    prefsStore().set(PREF.onboarded, '1');
  });

  afterEach(async () => {
    jest.useRealTimers();
    if (view && typeof view.unmount === 'function') await view.unmount();
    view = undefined;
    jest.restoreAllMocks();
    clearServerIncidents();
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('hands over only to a listed colleague with a reason, and offers a sensitivity shortcut after a false-alarm close', async () => {
    view = await renderFakeApp('/sos?id=105&device=860000000000001');
    await fireEvent.press(await screen.findByText('Tiếp nhận sự cố', {}, FIND));
    await fireEvent.press(await screen.findByText('Bàn giao', {}, FIND));

    // The server's list, never free text, and never yourself.
    const person = await screen.findByRole('radio', { name: 'Lê Quốc Bảo (bao.dieuhanh)' }, FIND);
    expect(screen.queryByRole('radio', { name: /ha\.quantri/ })).toBeNull();
    await fireEvent.press(person);
    expect(screen.getByRole('radio', { name: 'Lê Quốc Bảo (bao.dieuhanh)' }).props.accessibilityState.checked).toBe(true);
    await fireEvent.press(screen.getByLabelText('Hủy'));

    await fireEvent.press(await screen.findByText('Đóng sự cố', {}, FIND));
    await fireEvent.press(await screen.findByText('Báo nhầm', {}, FIND));
    const holdBtn = screen.getByLabelText('Nhấn giữ để xác nhận: Đóng sự cố');
    jest.useFakeTimers();
    await act(async () => {
      fireEvent(holdBtn, 'pressIn');
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(HOLD_MS + 50);
    });
    jest.useRealTimers();

    expect(await screen.findByText('Chỉnh độ nhạy', {}, FIND)).toBeTruthy();
  });

  it('supports emergency roll call and roster sharing on a site screen', async () => {
    const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    view = await renderFakeApp('/site?id=2');
    expect(await screen.findByText('Kho vật tư A', {}, FIND)).toBeTruthy();
    expect(await screen.findByText(/Báo trong khu vực \(2\)/, {}, FIND)).toBeTruthy();

    await fireEvent.press(screen.getByText('Điểm danh'));
    expect(await screen.findByText('Đã điểm danh 0/2', {}, FIND)).toBeTruthy();

    await fireEvent.press(screen.getByLabelText(/^BV\. Hùng, Chưa rõ$/));
    expect(await screen.findByText('Đã điểm danh 1/2', {}, FIND)).toBeTruthy();

    await fireEvent.press(screen.getByText('Chia sẻ danh sách điểm danh'));
    await waitFor(() => expect(shareSpy).toHaveBeenCalledTimes(1));
    const msg = (shareSpy.mock.calls[0]![0] as { message: string }).message;
    expect(msg).toContain('Kho vật tư A');
    expect(msg).toContain('Đã xác nhận an toàn (1):');
    expect(msg).toContain('BV. Hùng');
  });

  it('allows updating an existing work zone radius from Zones', async () => {
    const saveZone = jest.spyOn(FakeApi.prototype, 'saveZone');
    const deleteZone = jest.spyOn(FakeApi.prototype, 'deleteZone');
    view = await renderFakeApp('/zones');
    await fireEvent.press(await screen.findByLabelText('Sửa khu vực: Kho vật tư A', {}, FIND));
    expect(await screen.findByText('Sửa khu vực', {}, FIND)).toBeTruthy();
    await waitFor(() => expect(screen.getByLabelText('Tên khu vực').props.value).toBe('Kho vật tư A'));

    await fireEvent.changeText(screen.getByLabelText('Tên khu vực'), 'Kho vật tư A1');
    await fireEvent.press(screen.getByText('Lưu'));

    await waitFor(() => expect(saveZone).toHaveBeenCalledWith(expect.objectContaining({ name: 'Kho vật tư A1' })), FIND);
    await waitFor(() => expect(deleteZone).toHaveBeenCalledWith('2'), FIND);
  });

  it('updates a single SOS contact slot across selected workers via Bulk settings', async () => {
    const cmdSpy = jest.spyOn(FakeApi.prototype, 'command');
    view = await renderFakeApp('/bulk');
    expect(await screen.findByText('0 đã chọn', {}, FIND)).toBeTruthy();
    await fireEvent.press(await screen.findByText('KS. Quân', {}, FIND));
    await fireEvent.press(screen.getByText('Đổi một cài đặt cho 1 nhân sự'));
    await fireEvent.press(screen.getByText('Liên hệ khẩn cấp'));
    await fireEvent.press(screen.getByText('Số 2'));
    await fireEvent.changeText(screen.getByLabelText('Số điện thoại'), '0912345678');
    await fireEvent.press(screen.getByText('Gửi cho 1 nhân sự'));

    await waitFor(
      () =>
        expect(cmdSpy).toHaveBeenCalledWith('860000000000003', 'set_contact', {
          slot: 2,
          number: '0912345678',
          call: true,
          sms: true,
        }),
      FIND,
    );
  });
});
