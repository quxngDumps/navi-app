import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import i18next from 'i18next';

import { FakeApi } from '@/api/fake/fakeApi';
import { ApiError } from '@/api/errors';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { clearServerIncidents } from '@/state/serverIncidents';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(30_000);
const FIND = { timeout: 15_000 };

describe('Navi Safety: incident rules shared with the website', () => {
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
    if (view && typeof view.unmount === 'function') await view.unmount();
    view = undefined;
    jest.restoreAllMocks();
    clearServerIncidents();
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('shows how long an unaccepted incident has waited, and offers nothing but accept', async () => {
    view = await renderFakeApp('/sos?id=105&device=860000000000001');
    expect(await screen.findByText(/^Chờ /, {}, FIND)).toBeTruthy();
    expect(screen.queryByText(/Quá hạn/)).toBeNull();
    expect(screen.queryByText('Thêm ghi chú')).toBeNull();
    expect(screen.queryByText('Đóng sự cố')).toBeNull();
  });

  it('names who got there first when two people accept at once', async () => {
    jest.spyOn(FakeApi.prototype, 'incidentAck').mockRejectedValue(
      new ApiError('http', 'already_accepted', 409, null, { error: 'already_accepted', owner: 'bao.dieuhanh' }),
    );
    view = await renderFakeApp('/sos?id=105&device=860000000000001');
    await fireEvent.press(await screen.findByText('Tiếp nhận sự cố', {}, FIND));
    expect(await screen.findByText('bao.dieuhanh đã tiếp nhận sự cố này rồi.', {}, FIND)).toBeTruthy();
    // Not a generic failure.
    expect(screen.queryByText(i18next.t('inc_failed'))).toBeNull();
  });

  it('offers four outcomes, wants a note for "Khác", and can record a dispatch', async () => {
    const event = jest.spyOn(FakeApi.prototype, 'incidentEvent');
    view = await renderFakeApp('/sos?id=105&device=860000000000001');
    await fireEvent.press(await screen.findByText('Tiếp nhận sự cố', {}, FIND));

    await fireEvent.press(await screen.findByText('Ghi nhận điều động', {}, FIND));
    await fireEvent.changeText(screen.getByLabelText('Ghi chú'), 'Cử tổ trực');
    await fireEvent.press(screen.getByText('Lưu'));
    await waitFor(() => expect(event).toHaveBeenCalledWith('105', { type: 'response_start', category: 'dispatch', note: 'Cử tổ trực' }), FIND);

    await waitFor(() => expect(screen.queryByText(i18next.t('inc_dispatch_hint'))).toBeNull(), FIND);

    await fireEvent.press(await screen.findByText('Đóng sự cố', {}, FIND));
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    expect(screen.queryByText('Trùng lặp')).toBeNull();
    expect(screen.getByText('Đóng sự cố là kết thúc theo dõi.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Khác'));
    expect(screen.getByText('Chọn "Khác" thì cần ghi chú.')).toBeTruthy();
    expect(screen.getByLabelText('Nhấn giữ để xác nhận: Đóng sự cố').props.accessibilityState.disabled).toBe(true);
  });
});
