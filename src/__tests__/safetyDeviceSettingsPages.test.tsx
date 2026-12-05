// Review fixes for the Navi Safety device settings pages (.ui-review/2026-11-21-device-settings.md).
import { fireEvent, screen } from 'expo-router/testing-library';
import i18next from 'i18next';

import { DEMO_IDS } from '@/api/fake/fixtures';
import { setTestProductVariant } from '@/config/variant';
import { segmentColumns, sliderTrackColor } from '@/components/parts';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(40_000);
const FIND = { timeout: 15_000 };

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
afterEach(() => {
  clearProfiles();
  prefsStore().clearAll();
  setTestProductVariant(null);
  applyVariantStrings();
});

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi! + 0.05) / (lo! + 0.05); };

describe('shared pieces', () => {
  it('keeps the unfilled slider track at 3:1 against its card in both themes', () => {
    expect(contrast(sliderTrackColor({ text2: '#6B7280', surface: '#FFFFFF' }), '#FFFFFF')).toBeGreaterThanOrEqual(3);
    expect(contrast(sliderTrackColor({ text2: '#9AA6B8', surface: '#16213A' }), '#16213A')).toBeGreaterThanOrEqual(3);
  });

  it('never leaves one option alone on a row', () => {
    expect(segmentColumns(6, 7)).toBe(3); // 15 phút ... 8 giờ: three and three
    expect(segmentColumns(5, 7)).toBe(5); // 5 phút ... 2 giờ: one row
    expect(segmentColumns(4, 8)).toBe(4);
    expect(segmentColumns(2, 9)).toBe(2);
    for (const [n, longest] of [[5, 11], [6, 11], [7, 9], [8, 7]] as const) {
      const cols = segmentColumns(n, longest);
      expect(n % cols === 1).toBe(false);
    }
  });
});

describe('device setting pages', () => {
  it('names the alarm each call switch belongs to', async () => {
    await renderFakeApp('/device-setting?key=no_motion');
    expect(await screen.findByLabelText('Gọi số khẩn cấp khi bất động', {}, FIND)).toBeTruthy();
    expect(screen.queryByLabelText(/khi báo ngã/)).toBeNull();
  });

  it('shows what each segmented control sets, and writes hours as words', async () => {
    await renderFakeApp('/device-setting?key=welfare');
    expect(await screen.findByText('Chu kỳ điểm danh', {}, FIND)).toBeTruthy();
    expect(screen.getByText('Thời gian nhắc trước khi báo động')).toBeTruthy();
    expect(screen.getByText('8 giờ')).toBeTruthy();
    expect(screen.queryByText('8h')).toBeNull();
  });

  it('does not repeat the page title as a section label or a row title', async () => {
    await renderFakeApp('/device-setting?key=dnd');
    expect(await screen.findByText('Bật không làm phiền', {}, FIND)).toBeTruthy();
    expect(screen.queryByText('Khung giờ Không làm phiền')).toBeNull();
    expect(screen.getAllByText('Không làm phiền')).toHaveLength(1);
  });

  it('gives the hub a fall value in words, not a level number', async () => {
    await renderFakeApp('/device');
    expect(await screen.findByLabelText(/^Cảnh báo ngã: Bật, nhạy trung bình/, {}, FIND)).toBeTruthy();
    expect(screen.queryByText(/Bật, mức/)).toBeNull();
  });

  it('opens the fall slider from Nâng cao and keeps the page to one title', async () => {
    await renderFakeApp('/device-setting?key=fall');
    expect(await screen.findByText('Bật cảnh báo ngã', {}, FIND)).toBeTruthy();
    expect(screen.getAllByText('Cảnh báo ngã')).toHaveLength(1);
    await fireEvent.press(screen.getByLabelText('Nâng cao'));
    expect(await screen.findByText('Từ 1 (ít nhạy nhất) đến 9 (nhạy nhất).', {}, FIND)).toBeTruthy();
  });

  it('shows the navy command card, protection count, inline SOS contacts, and opens settings in a bottom sheet', async () => {
    await renderFakeApp('/device');
    expect(await screen.findByText('BV. Hùng', {}, FIND)).toBeTruthy();
    expect(screen.getByText('Tìm thiết bị')).toBeTruthy();
    expect(await screen.findByText('4/4 đang bật', {}, FIND)).toBeTruthy();
    expect(screen.getByText('0901234567')).toBeTruthy();
    expect(screen.getByText('Chỉnh sửa')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/^Bất động lâu/));
    expect(await screen.findByText('Báo sau khi bất động', {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Đóng'));
    expect(screen.queryByText('Báo sau khi bất động')).toBeNull();
  });
});
