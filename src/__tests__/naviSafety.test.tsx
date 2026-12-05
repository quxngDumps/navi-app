// Unit and integration test suite for Navi Safety (Lone Worker & Industrial Dispatch variant).
import { screen } from 'expo-router/testing-library';
import i18next from 'i18next';

import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { initialSafetyData } from '@/api/fake/safetyFixtures';
import { getFeaturePolicy } from '@/config/featurePolicy';
import { getProductVariant, isSafetyVariant, setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { profileCompleteness } from '@/lib/profile';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';
import { BRAND_GREEN, palettes } from '@/theme';

describe('Navi Safety: Variant Detection & Theme Tokens', () => {
  beforeEach(() => {
    setTestProductVariant('safety');
  });

  afterEach(() => {
    setTestProductVariant(null);
  });

  it('detects the active safety variant correctly', () => {
    expect(isSafetyVariant()).toBe(true);
    expect(getProductVariant()).toBe('safety');

    setTestProductVariant('smart');
    expect(isSafetyVariant()).toBe(false);
    expect(getProductVariant()).toBe('smart');
  });

  it('builds the palette from the logo: navy does the work, green is brand-only, both readable', () => {
    const lum = (hex: string) => {
      const [r = 0, g = 0, b = 0] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: string, b: string) => { const [x = 0, y = 0] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const L = palettes.safetyLight, D = palettes.safetyDark;
    expect(L.title).toBe('#10284C'); // the logo's navy
    expect(L.accent).toBe('#10284C');
    expect(ratio(L.onAccent, L.accent)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(L.link, L.surface)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(D.onAccent, D.accent)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(D.link, D.bg)).toBeGreaterThanOrEqual(4.5);
    // The wordmark and the active tab use the logo green; it must read on its background.
    expect(ratio(BRAND_GREEN.light, L.surface)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(BRAND_GREEN.dark, D.bg)).toBeGreaterThanOrEqual(4.5);
    expect(L.bg).toBe('#F5F7FA');
    expect(D.title).toBe('#F8FAFC');
    expect(D.bg).toBe('#090D16');
  });
});

describe('Navi Safety: Localization & Terminology Overrides', () => {
  beforeAll(() => {
    initI18n('vi');
  });

  beforeEach(() => {
    setTestProductVariant('safety');
    applyVariantStrings();
  });

  afterEach(async () => {
    setTestProductVariant(null);
    applyVariantStrings();
    await i18next.changeLanguage('vi');
  });

  it('applies lone-worker and industrial terminology in Vietnamese', () => {
    expect(i18next.t('app_name')).toBe('Navi Safety');
    expect(i18next.t('slogan')).toBe('Giám sát an toàn lao động & điều phối ca trực');
    expect(i18next.t('tab_care')).toBe('Vận hành');
    expect(i18next.t('tab_alerts')).toBe('Sự cố');
    expect(i18next.t('tab_zones')).toBe('Khu vực làm việc');
    expect(i18next.t('choose_wearer')).toBe('Chọn nhân sự');
    expect(i18next.t('a_NO_MOTION')).toBe('Cảnh báo bất động');
    expect(i18next.t('a_TILT')).toBe('Cảnh báo nghiêng người');
    expect(i18next.t('a_WELFARE')).toBe('Quá hạn điểm danh an toàn');
    expect(i18next.t('fleet_title')).toBe('Tổng quan đội ngũ');
    expect(i18next.t('ops_title')).toBe('Vận hành & an toàn lao động');
  });

  it('applies lone-worker terminology in English', async () => {
    await i18next.changeLanguage('en');
    expect(i18next.t('app_name')).toBe('Navi Safety');
    expect(i18next.t('slogan')).toBe('Lone worker safety & dispatch');
    expect(i18next.t('tab_care')).toBe('Operations');
    expect(i18next.t('tab_alerts')).toBe('Incidents');
    expect(i18next.t('tab_zones')).toBe('Work zones');
    expect(i18next.t('choose_wearer')).toBe('Select worker');
    expect(i18next.t('a_NO_MOTION')).toBe('Worker immobile');
    expect(i18next.t('fleet_title')).toBe('Fleet overview');
  });

  it('restores NaviCare translations when reset to default variant', async () => {
    setTestProductVariant('smart');
    applyVariantStrings();
    await i18next.changeLanguage('vi');

    expect(i18next.t('app_name')).toBe('NaviCare');
    expect(i18next.t('tab_care')).toBe('Chăm sóc');
    expect(i18next.t('tab_alerts')).toBe('Cảnh báo');
  });
});

describe('Navi Safety: Fake Fixtures & Man-Down Settings', () => {
  beforeEach(() => {
    setTestProductVariant('safety');
  });

  afterEach(() => {
    setTestProductVariant(null);
  });

  it('generates synthetic lone-worker data for the fake API', async () => {
    const fake = new FakeApi({ latency: 0 });
    const devices = await fake.devices();

    // The older g601x watches are gone: Navi Safety is EView-only.
    expect(devices.map(d => d.name)).not.toContain('KS. Minh');
    expect(devices.map(d => d.name)).not.toContain('KTV. Tuấn');
    expect(devices.every(d => d.protocol === 'eview')).toBe(true);

    const hung = devices.find(d => d.id === DEMO_IDS.grandpa);
    expect(hung).toBeDefined();
    expect(hung?.name).toBe('BV. Hùng');
    expect(hung?.protocol).toBe('eview');

    // No AeroSense room sensor, and nothing named after one.
    expect(devices.find(d => d.id === DEMO_IDS.room)).toBeUndefined();
    expect(devices.map(d => d.name)).not.toContain('Trạm biến áp Ngầm B2');
  });

  it('includes worksite geofences and man-down configurations', () => {
    const data = initialSafetyData(Date.now());
    expect(data.zones.some(z => z.name === 'Công trường Tây Hồ')).toBe(true);
    expect(data.zones.some(z => z.name === 'Kho vật tư A')).toBe(true);

    const grandpaSettings = data.eview[DEMO_IDS.grandpa]?.settings as { no_motion?: { on: number; minutes: number } };
    expect(grandpaSettings?.no_motion?.on).toBe(1);
    expect(grandpaSettings?.no_motion?.minutes).toBe(15);
  });
});

describe('Navi Safety: Worker Profile Completeness', () => {
  beforeEach(() => {
    setTestProductVariant('safety');
  });

  afterEach(() => {
    setTestProductVariant(null);
  });

  it('requires role and site instead of birthYear in safety mode', () => {
    // In safety mode, complete profile requires phone, fullName, role, and site
    const incomplete = profileCompleteness({ phone: '0901234567', fullName: 'Minh' });
    expect(incomplete.missing).toContain('role');
    expect(incomplete.missing).toContain('site');
    expect(incomplete.missing).not.toContain('birthYear');

    const complete = profileCompleteness({
      phone: '0901234567',
      fullName: 'Minh',
      role: 'Kỹ sư trạm',
      site: 'Trạm 110kV',
    });
    expect(complete.missing).toEqual([]);
    expect(complete.blocksCall).toBe(false);
  });

  it('checks birthYear in default care mode', () => {
    setTestProductVariant('smart');
    const incomplete = profileCompleteness({ phone: '0901234567', fullName: 'Bà' });
    expect(incomplete.missing).toContain('birthYear');
    expect(incomplete.missing).not.toContain('role');
    expect(incomplete.missing).not.toContain('site');
  });
});

describe('Navi Safety: Feature Policy & Server Settings Exposure', () => {
  beforeAll(() => {
    initI18n('vi');
  });

  beforeEach(() => {
    setTestProductVariant('safety');
    applyVariantStrings();
    prefsStore().clearAll();
    prefsStore().set(PREF.mode, 'demo');
    clearProfiles();
  });

  let view: { unmount: () => Promise<void> | void } | undefined;

  afterEach(async () => {
    if (view) {
      await view.unmount();
      view = undefined;
    }
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('returns streamlined feature policies for safety vs care variants', () => {
    const safetyPolicy = getFeaturePolicy();
    expect(safetyPolicy.showVitalsMeasurements).toBe(false);
    expect(safetyPolicy.showSedentaryReminder).toBe(false);
    expect(safetyPolicy.promoteNoMotionManDown).toBe(true);
    expect(safetyPolicy.showTiltManDown).toBe(true);
    expect(safetyPolicy.showOverspeedAlert).toBe(true);
    expect(safetyPolicy.promotePowerTamper).toBe(true);

    setTestProductVariant('smart');
    const carePolicy = getFeaturePolicy();
    expect(carePolicy.showVitalsMeasurements).toBe(true);
    expect(carePolicy.showSedentaryReminder).toBe(true);
    expect(carePolicy.promoteNoMotionManDown).toBe(false);
    expect(carePolicy.showTiltManDown).toBe(false);
    expect(carePolicy.showOverspeedAlert).toBe(false);
    expect(carePolicy.promotePowerTamper).toBe(false);
  });

  it('lists a tile per reported EView setting, with the quick fall and contacts tiles on top', async () => {
    await i18next.changeLanguage('vi');
    prefsStore().set(PREF.onboarded, '1');
    prefsStore().set(PREF.onboardedAt, new Date().toISOString());
    selectWatch(DEMO_IDS.grandpa);

    view = await renderFakeApp('/device');

    expect(await screen.findByLabelText(/^Cảnh báo ngã/, {}, { timeout: 5000 })).toBeTruthy();
    expect(await screen.findByLabelText(/^Liên hệ khẩn cấp/)).toBeTruthy();
    for (const label of ['Bất động lâu', 'Nghiêng người', 'Pin và nguồn', 'Quá tốc độ', 'Không làm phiền', 'Đèn, rung và tính năng']) {
      expect(await screen.findByLabelText(new RegExp(`^${label}`))).toBeTruthy();
    }
    // every tile that has a setting shows its current value, so the page can be audited without opening each form
    expect(await screen.findByLabelText(/^Bất động lâu: (Bật, \d+ phút|Tắt)/)).toBeTruthy();
    expect(await screen.findByLabelText(/^Pin và nguồn: (Bật, \d+%|Tắt)/)).toBeTruthy();
    expect(screen.queryByText(/Man-Down/)).toBeNull();
    expect(screen.queryByText('Nâng cao')).toBeNull(); // no long page behind a fold
  });

  it('has no AeroSense room sensor anywhere: not in the Overview, not as a device to open', async () => {
    await i18next.changeLanguage('vi');
    prefsStore().set(PREF.onboarded, '1');
    prefsStore().set(PREF.onboardedAt, new Date().toISOString());
    selectWatch(DEMO_IDS.room);

    view = await renderFakeApp('/');
    expect(await screen.findByText(/BV\. Hùng/, {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.queryByText('Cảm biến khu vực')).toBeNull();
    expect(screen.queryByText(/Đang có \d+ người/)).toBeNull();
  });

  it('Safety has no Vận hành tab: personnel lives on Nhân sự and team tools live in Cài đặt', async () => {
    await i18next.changeLanguage('vi');
    prefsStore().set(PREF.onboarded, '1');
    prefsStore().set(PREF.onboardedAt, new Date().toISOString());
    selectWatch(DEMO_IDS.room);

    view = await renderFakeApp('/team');
    expect(await screen.findByText('Nhân sự', {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.queryByText(/Nhân sự đang chọn/)).toBeNull();
    expect(screen.queryByLabelText(/^Thông số lắp đặt/)).toBeNull();
    await view.unmount();
    view = await renderFakeApp('/settings');
    expect(await screen.findByText('Khu vực làm việc', {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.queryByText('Lịch sử lộ trình')).toBeNull();
  });

  it('opens one setting on its own screen', async () => {
    await i18next.changeLanguage('vi');
    prefsStore().set(PREF.onboarded, '1');
    prefsStore().set(PREF.onboardedAt, new Date().toISOString());
    selectWatch(DEMO_IDS.grandpa);

    view = await renderFakeApp('/device-setting?key=power');
    expect(await screen.findByText('Cảnh báo tắt nguồn thiết bị', {}, { timeout: 5000 })).toBeTruthy();
    view.unmount();
    view = await renderFakeApp('/device-setting?key=overspeed');
    expect(await screen.findByText('Bật cảnh báo vượt tốc độ', {}, { timeout: 5000 })).toBeTruthy();
  });
});
