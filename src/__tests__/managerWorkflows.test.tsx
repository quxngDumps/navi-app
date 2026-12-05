import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import i18next from 'i18next';

import { DEMO_IDS } from '@/api/fake/fixtures';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { missingPhoneIds } from '@/lib/profile';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(30_000);

describe('Navi Safety: manager workflows', () => {
  let view: any;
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
  afterEach(async () => {
    if (view && typeof view.unmount === 'function') await view.unmount();
    view = undefined;
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('counts the server phone, so a worker with a number on the server is not missing one', () => {
    expect(missingPhoneIds(['a', 'b'], {}, [{ id: 'a', phone: '0901234567' }, { id: 'b', phone: null }])).toEqual(['b']);
  });

  it('keeps individual history and activity out of global Settings', async () => {
    view = await renderFakeApp('/team');
    expect(await screen.findByText('Nhân sự', {}, { timeout: 15_000 })).toBeTruthy();
    await view.unmount();
    view = await renderFakeApp('/settings');
    expect(await screen.findByText('Khu vực làm việc', {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.queryByText('Lịch sử lộ trình')).toBeNull();
    expect(screen.queryByText('Sức khỏe và bước chân')).toBeNull();
  });

  it('filters the incident list by owner and keeps every row tappable', async () => {
    // The owner row only shows with more than one case or a filter already on; the Home tiles open Alerts with one on.
    view = await renderFakeApp('/alerts?entry=1&owner=open');
    expect((await screen.findAllByText(/^Chưa ai tiếp nhận$/, {}, { timeout: 15_000 })).length).toBeGreaterThan(0);
    await fireEvent.press(await screen.findByText(/^Của tôi \(/));
    await waitFor(() => expect(screen.queryByText(/^Chưa ai tiếp nhận$/)).toBeNull(), { timeout: 10_000 });
    await fireEvent.press(screen.getByText(/^Chưa ai tiếp nhận \(/));
    expect((await screen.findAllByText(/^Chưa ai tiếp nhận$/, {}, { timeout: 10_000 })).length).toBeGreaterThan(0);
  });

  it('explains a dashboard filter and lets the manager restore the entire personnel list', async () => {
    view = await renderFakeApp('/team?filter=lowbat&entry=1');
    expect(await screen.findByText('Xóa bộ lọc', {}, { timeout: 15_000 })).toBeTruthy();
    // The sheet's header counts what is shown out of everyone, and the Overview's low-battery filter is still on.
    expect(await screen.findByText('Hiện 2/7 nhân sự')).toBeTruthy();
    await fireEvent.press(screen.getByText('Xóa bộ lọc'));
    await waitFor(() => expect(screen.queryByText('Xóa bộ lọc')).toBeNull());
    expect(await screen.findByText(/^\d+ cần chú ý$/)).toBeTruthy();
    expect((await screen.findAllByLabelText(/BV\. Hùng/)).length).toBeGreaterThan(0);
  });

  it('filters Team to overdue check-in workers and surfaces 7-day HSE summary from Settings', async () => {
    view = await renderFakeApp('/team?filter=overdue&entry=1');
    expect(await screen.findByText('Xóa bộ lọc', {}, { timeout: 15_000 })).toBeTruthy();
    expect(await screen.findByText('Hiện 1/7 nhân sự')).toBeTruthy();
    expect(screen.getByLabelText(/^Quá hạn điểm danh \(1\)/)).toBeTruthy();
    expect((await screen.findAllByLabelText(/KT\. Phúc/)).length).toBeGreaterThan(0);

    await view.unmount();
    view = await renderFakeApp('/settings');
    expect(await screen.findByText('Tổng kết an toàn', {}, { timeout: 15_000 })).toBeTruthy();
  });
});
