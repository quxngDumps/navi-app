import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import i18next from 'i18next';

import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { clearServerIncidents } from '@/state/serverIncidents';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(40_000);
const FIND = { timeout: 15_000 };

describe('Navi Safety targeted UI redesign', () => {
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
    selectWatch(DEMO_IDS.grandpa);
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

  it('shows 4-column Readiness Deck, compact handled rows ahead/below deck, multi-kind badge, and missing-phone footer on Overview', async () => {
    const origDevices = FakeApi.prototype.devices;
    jest.spyOn(FakeApi.prototype, 'devices').mockImplementation(async function (this: FakeApi) {
      const list = await origDevices.call(this);
      return list.map(d => (d.id === DEMO_IDS.grandpa ? { ...d, phone: null } : d));
    });

    view = await renderFakeApp('/');
    expect(await screen.findByLabelText(/^Sự cố đang mở: \d+$/, {}, FIND)).toBeTruthy();
    expect(screen.getByLabelText(/^Quá hạn điểm danh: \d+$/)).toBeTruthy();
    expect(screen.getByLabelText(/^Pin yếu: \d+$/)).toBeTruthy();
    expect(screen.getByLabelText(/^Mất kết nối: \d+$/)).toBeTruthy();
    expect(await screen.findByText(/nhân sự chưa lưu SĐT/, {}, FIND)).toBeTruthy();

    // Accept the unowned incident so 0 unowned remain: Readiness Deck leads ahead of compact handled rows.
    await fireEvent.press(await screen.findByText('Tiếp nhận', {}, FIND));
    await waitFor(() => expect(screen.queryByText('Chưa ai tiếp nhận')).toBeNull(), FIND);

    const labels = screen.getAllByRole('button').map(n => String(n.props.accessibilityLabel ?? ''));
    const deckIdx = labels.findIndex(l => l.startsWith('Sự cố đang mở:'));
    const handledRowIdx = labels.findIndex(l => l.startsWith('BV. Hùng,'));
    expect(deckIdx).toBeGreaterThan(-1);
    expect(handledRowIdx).toBeGreaterThan(deckIdx);
  });

  it('shows multi-kind +1 badge on multi-alarm incidents', async () => {
    const origAlarms = FakeApi.prototype.alarms;
    jest.spyOn(FakeApi.prototype, 'alarms').mockImplementation(async function (this: FakeApi, id) {
      const list = await origAlarms.call(this, id);
      if (id !== DEMO_IDS.grandpa) return list;
      return [{ id: 'multi-1', device: DEMO_IDS.grandpa, kind: 'FALL,SOS', ts: new Date().toISOString(), lat: null, lon: null, historical: false }, ...list];
    });

    view = await renderFakeApp('/');
    expect(await screen.findByText('+1', {}, FIND)).toBeTruthy();
  });

  it('exposes Open/History tabs, persistent owner chips and 1-tap Summary shortcut on Incidents tab', async () => {
    view = await renderFakeApp('/alerts');
    expect(await screen.findByText(/^Đang mở \([1-9]\d*\)$/, {}, FIND)).toBeTruthy();
    expect(screen.getByText('Lịch sử')).toBeTruthy();
    expect(await screen.findByText(/^Tất cả \(\d+\)$/, {}, FIND)).toBeTruthy();
    expect(screen.getByText(/^Chưa ai tiếp nhận \(\d+\)$/)).toBeTruthy();
    expect(screen.getByText(/^Của tôi \(\d+\)$/)).toBeTruthy();
    // Four views only: Active, Unaccepted, Mine and History.
    expect(screen.queryByRole('radio', { name: /^Đang xử lý \(\d+\)$/ })).toBeNull();

    await fireEvent.press(screen.getByText('Lịch sử'));
    await waitFor(() => expect(screen.queryByText(/^Chưa ai tiếp nhận \(\d+\)$/)).toBeNull(), FIND);

    await fireEvent.press(screen.getByLabelText('Tổng kết an toàn'));
    expect(await screen.findByText('Chia sẻ tổng kết', {}, FIND)).toBeTruthy();
  });

  it('deduplicates Directions and compacts secondary actions above Timeline on Incident Console', async () => {
    view = await renderFakeApp('/sos?id=105&device=860000000000001');
    expect(await screen.findByText('BV. Hùng', {}, FIND)).toBeTruthy();
    expect(screen.getAllByLabelText('Chỉ đường')).toHaveLength(1);

    await fireEvent.press(screen.getByText('Tiếp nhận sự cố'));
    expect(await screen.findByText('Thêm ghi chú', {}, FIND)).toBeTruthy();
    expect(screen.getByText('Bàn giao')).toBeTruthy();
    expect(screen.getByText('Gọi cấp cứu 115')).toBeTruthy();
    expect(screen.getByText('Đóng sự cố')).toBeTruthy();
    expect(screen.getAllByLabelText('Chỉ đường')).toHaveLength(1);
  });
});
