import { screen } from 'expo-router/testing-library';
import i18next from 'i18next';

import { DEMO_IDS } from '@/api/fake/fixtures';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(30_000);

describe('Navi Safety Home', () => {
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
    if (view && typeof view.unmount === 'function') await view.unmount();
    view = undefined;
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('shows unassigned emergency band with separate Accept and Call actions', async () => {
    view = await renderFakeApp('/');

    expect(await screen.findByLabelText('Dữ liệu mẫu', {}, { timeout: 15_000 })).toBeTruthy();
    expect(await screen.findByText('BV. Hùng')).toBeTruthy();
    expect(await screen.findByText(/CẢNH BÁO BẤT ĐỘNG/i)).toBeTruthy();
    expect(await screen.findByText('Tiếp nhận')).toBeTruthy();
    expect(await screen.findByLabelText('Gọi')).toBeTruthy();
    expect(screen.queryByText('BÁO ĐỘNG KHẨN CẤP')).toBeNull();
    expect(screen.queryByText(/Chạm để mở bản đồ/)).toBeNull();
    expect(screen.queryByLabelText(/^Hồ sơ nhân sự/)).toBeNull();
    expect(screen.getByLabelText(/thiết bị mới chờ thiết lập/)).toBeTruthy();
  });

  it('shows inline 4-metric KPI bar, exceptions queue, excludes AeroSense radars, and has no emoji', async () => {
    view = await renderFakeApp('/');

    // The open incidents are listed in full above, so the deck no longer repeats them as counts.
    expect(await screen.findByLabelText(/^Quá hạn điểm danh: \d+$/, {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.queryByLabelText(/^Chưa nhận: \d+$/)).toBeNull();
    // The proportional bar says in words what its colours mean, and its parts add up to the team.
    expect(await screen.findByLabelText(/Bình thường: 2/)).toBeTruthy();
    expect(await screen.findByLabelText(/^Pin yếu: \d+$/)).toBeTruthy();
    expect(await screen.findByLabelText(/^Mất kết nối: \d+$/)).toBeTruthy();
    expect(await screen.findByText(/Cần chú ý \(\d+\)/)).toBeTruthy();
    // An overdue check-in is a person who needs attention, so it is a row in that list (and a count in the deck).
    expect((await screen.findAllByText(/Quá hạn điểm danh/)).length).toBeGreaterThan(1);
    // AeroSense room radars are excluded from Navi Safety.
    expect(screen.queryByText('Trạm biến áp Ngầm B2')).toBeNull();
    expect(screen.queryByText(/⚡|🧪/)).toBeNull();
  });

  it('orders the unowned emergency card ahead of the readiness deck in the tree', async () => {
    view = await renderFakeApp('/');
    expect(await screen.findByText('BV. Hùng', {}, { timeout: 15_000 })).toBeTruthy();
    const labels = screen.getAllByRole('button').map(node => String(node.props.accessibilityLabel ?? ''));
    const emergencyIdx = labels.findIndex(label => label.includes('BV. Hùng'));
    const deckIdx = labels.findIndex(label => label.startsWith('Quá hạn điểm danh:'));
    expect(emergencyIdx).toBeGreaterThan(-1);
    expect(deckIdx).toBeGreaterThan(-1);
    expect(emergencyIdx).toBeLessThan(deckIdx);
  });

  it('has no dashboard layout switch in Settings any more', async () => {
    view = await renderFakeApp('/settings');
    expect((await screen.findAllByText('Cài đặt ứng dụng', {}, { timeout: 15_000 })).length).toBeGreaterThan(0);
    expect(screen.queryByText('Bảng điều khiển Trang chủ')).toBeNull();
    expect(screen.queryByText('Giao diện & Điều hành')).toBeNull();
  });
});
