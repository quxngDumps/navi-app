// Direction A: Navi Safety uses 3 tabs (Overview, Team, Incidents). Team -> Bản đồ opens the single clean campus map
// with one pull-up sheet (summary, then the picked worker), while /worker holds the worker's map, Call, Directions, and Settings.
import { fireEvent, screen } from 'expo-router/testing-library';
import i18next from 'i18next';

import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { isRadar } from '@/lib/family';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(40_000);
const FIND = { timeout: 15_000 };

describe('Navi Safety: Team Map view and Worker Detail (/worker)', () => {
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
    jest.restoreAllMocks();
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('opens the Team tab as one map with one pull-up sheet: a summary first, a worker\'s essentials on the first tap', async () => {
    view = await renderFakeApp('/team');
    // The map arrives with the overview sheet and nothing picked: no card, no avatar rail.
    expect(await screen.findByTestId('map-sheet-overview', {}, FIND)).toBeTruthy();
    expect(screen.queryByTestId('map-worker-panel')).toBeNull();
    expect(screen.queryByTestId('map-avatar-rail')).toBeNull();
    expect(screen.queryByTestId('map-inspect-card')).toBeNull();
    expect(screen.queryByText('Bản đồ khu vực')).toBeNull();
    // More than one person is listed from the start, redundant calm header & group headers stay hidden while collapsed, and +{n} nhân sự shows more people below.
    expect((await screen.findAllByTestId(/^map-sheet-row-/, {}, FIND)).length).toBeGreaterThan(1);
    expect(screen.queryByText('Không ai cần chú ý')).toBeNull();
    expect(screen.queryByText(/^Đang kết nối \(\d+\)$/)).toBeNull();
    expect(screen.getByText(/^\d+ cần chú ý$/)).toBeTruthy();
    expect(screen.getByLabelText(/^\+\d+ nhân sự$/)).toBeTruthy();
    // One tap on a name in the sheet picks the worker: their status, position and actions are all there at once.
    await fireEvent.press(await screen.findByTestId(`map-sheet-row-${DEMO_IDS.grandpa}`, {}, FIND));
    expect(await screen.findByTestId('map-worker-panel', {}, FIND)).toBeTruthy();
    expect((await screen.findAllByText('BV. Hùng', {}, FIND)).length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Gọi')).toBeTruthy();
    expect(screen.getByLabelText('Chỉ đường')).toBeTruthy();
    expect(screen.getByLabelText('Hồ sơ')).toBeTruthy();
    // Closing puts the worker away and returns to the overview.
    await fireEvent.press(screen.getByLabelText('Đóng thẻ'));
    expect(screen.queryByTestId('map-worker-panel')).toBeNull();
    expect(await screen.findByTestId('map-sheet-overview', {}, FIND)).toBeTruthy();
  });

  it('keeps filters, search and Sites roll-call unified in the floating top bar above the slim sheet', async () => {
    view = await renderFakeApp('/team');
    await screen.findByTestId('map-sheet-overview', {}, FIND);
    // Filter chips and search share the unified floating top bar above the slim resting sheet.
    expect(screen.getByLabelText(/^Tất cả \(\d+\)$/)).toBeTruthy();
    expect(screen.getByLabelText(/^Cần chú ý \(\d+\)$/)).toBeTruthy();
    expect(screen.getByLabelText(/^Mất kết nối \(\d+\)$/)).toBeTruthy();
    expect(screen.getByLabelText(/^Khu vực \(\d+\)$/)).toBeTruthy();
    expect(screen.getByLabelText('Gọi BV. Hùng')).toBeTruthy();
    expect(screen.queryByLabelText('Xem bản đồ')).toBeNull();
    expect(screen.queryByLabelText(/^Thiếu hồ sơ/)).toBeNull();
    // Tapping the pinned bottom bar expands the sheet and shows group headers + Collapse button.
    await fireEvent.press(await screen.findByLabelText(/^\+\d+ nhân sự$/, {}, FIND));
    expect((await screen.findAllByLabelText('Thu gọn', {}, FIND)).length).toBeGreaterThan(0);
    expect(await screen.findByText(/^Đang kết nối \(\d+\)$/, {}, FIND)).toBeTruthy();
    // The map behind is dimmed while the sheet is up; tapping it puts the sheet back down.
    await fireEvent.press(screen.getByTestId('map-scrim'));
    expect(await screen.findByLabelText(/^\+\d+ nhân sự$/, {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/^\+\d+ nhân sự$/));
    expect(screen.getByLabelText(/^Cần chú ý \(\d+\)$/)).toBeTruthy();
    // Typing in the unified search bar narrows the list while keeping filter controls accessible, and Cancel clears search.
    await fireEvent.changeText(await screen.findByLabelText('Tìm theo tên, mã hoặc công trường', {}, FIND), 'Hùng');
    expect((await screen.findAllByLabelText(/^BV\. Hùng/, {}, FIND)).length).toBeGreaterThan(0);
    expect(screen.queryAllByLabelText(/^KS\. Quân/)).toHaveLength(0);
    expect(screen.getByText('Xóa bộ lọc')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Hủy'));
    expect((await screen.findAllByLabelText(/^KS\. Quân/, {}, FIND)).length).toBeGreaterThan(0);

    // Sites chip opens the work sites sheet with direct Điểm danh roll-call entry into /site.
    await fireEvent.press(screen.getByLabelText(/^Khu vực \(\d+\)$/));
    expect(await screen.findByTestId('map-sites-sheet', {}, FIND)).toBeTruthy();
    const rollBtn = await screen.findByLabelText('Điểm danh: Kho vật tư A', {}, FIND);
    await fireEvent.press(rollBtn);
    expect(await screen.findByText(/^Đã điểm danh 0\//, {}, FIND)).toBeTruthy();
  });

  it('shows the incident, Accept, Call, Directions, location info and device settings on the worker page', async () => {
    view = await renderFakeApp(`/worker?id=${DEMO_IDS.grandpa}`);
    expect(await screen.findByText('BV. Hùng', {}, FIND)).toBeTruthy();
    expect(await screen.findByText(/Cảnh báo bất động/, {}, FIND)).toBeTruthy();
    expect(await screen.findByLabelText('Tiếp nhận', {}, FIND)).toBeTruthy();
    expect(screen.getByLabelText('Gọi')).toBeTruthy();
    expect(screen.getByLabelText('Chỉ đường')).toBeTruthy();
    expect(screen.getByLabelText(/^Cài đặt thiết bị/)).toBeTruthy();
    expect(await screen.findByText(/Kho vật tư A/, {}, FIND)).toBeTruthy();
  });

  it('opens the dedicated Sự kiện stack screen with a working Back button from /worker', async () => {
    view = await renderFakeApp(`/worker?id=${DEMO_IDS.grandpa}`);
    await fireEvent.press(await screen.findByLabelText('Sự kiện', {}, FIND));
    expect((await screen.findAllByText('Sự kiện', {}, FIND)).length).toBeGreaterThan(0);
    expect(await screen.findByLabelText('Quay lại', {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Quay lại'));
    expect(await screen.findByLabelText(/^Cài đặt thiết bị/, {}, FIND)).toBeTruthy();
  });

  it('hides the resting sheet header when calm & unfiltered and shows +{n} nhân sự until expanded', async () => {
    const origDevices = FakeApi.prototype.devices;
    jest.spyOn(FakeApi.prototype, 'devices').mockImplementation(async function (this: FakeApi) {
      const list = await origDevices.call(this);
      return list.filter(d => !isRadar(d) && d.person_id !== null).slice(0, 3).map(d => ({ ...d, online: true, battery: 90 }));
    });
    jest.spyOn(FakeApi.prototype, 'alarms').mockResolvedValue([]);

    view = await renderFakeApp('/team');
    expect(await screen.findByLabelText('+1 nhân sự', {}, FIND)).toBeTruthy();
    expect(screen.queryByText('Không ai cần chú ý')).toBeNull();
    expect(screen.queryByText(/^Nhân sự \(/)).toBeNull();
    expect(screen.queryByText(/cần chú ý/)).toBeNull();

    await fireEvent.press(screen.getByLabelText('+1 nhân sự'));
    expect(await screen.findByText('Nhân sự (3)', {}, FIND)).toBeTruthy();
    expect(screen.getByLabelText('Thu gọn')).toBeTruthy();
  });
});
