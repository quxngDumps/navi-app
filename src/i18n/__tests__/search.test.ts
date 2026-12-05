import { readFileSync } from 'fs';
import { join } from 'path';

import { SAFETY_STRINGS_EN, SAFETY_STRINGS_VI } from '../safetyStrings';
import { compareVi, foldVi, matchesSearch } from '../search';
import { SMART_STRINGS_EN, SMART_STRINGS_VI } from '../smartStrings';
import { STRINGS } from '../strings';

describe('Vietnamese search & collation', () => {
  it('folds Vietnamese diacritics and đ/Đ to ASCII', () => {
    expect(foldVi('Phạm Minh Đức')).toBe('pham minh duc');
    expect(foldVi('Bà nội — Tây Hồ')).toBe('ba noi — tay ho');
  });

  it('matches unaccented queries against accented Vietnamese names, sites and roles', () => {
    expect(matchesSearch('BV. Hùng Công trường Tây Hồ', 'hung')).toBe(true);
    expect(matchesSearch('BV. Hùng Công trường Tây Hồ', 'tay ho')).toBe(true);
    expect(matchesSearch('Phạm Minh Đức', 'duc')).toBe(true);
    expect(matchesSearch('Bà nội', 'ba noi')).toBe(true);
  });

  it('preserves diacritic specificity when the query includes diacritics', () => {
    expect(matchesSearch('BV. Hùng', 'hùng')).toBe(true);
    expect(matchesSearch('BV. Hưng', 'hùng')).toBe(false);
    expect(matchesSearch('Phạm Minh Đức', 'đức')).toBe(true);
    expect(matchesSearch('Phạm Minh Dức', 'đức')).toBe(false);
    // Decomposed (NFD) keyboard input still matches precomposed (NFC) names.
    expect(matchesSearch('Bà nội', 'Ba\u0300 no\u0323\u0302i')).toBe(true);
  });

  it('orders Đ between D and E and sorts numeric suffixes naturally', () => {
    const names = ['Hạnh', 'Đức', 'Dũng', 'An'];
    expect([...names].sort(compareVi)).toEqual(['An', 'Dũng', 'Đức', 'Hạnh']);
    expect(['Team 10', 'Team 2'].sort(compareVi)).toEqual(['Team 2', 'Team 10']);
  });
});

describe('Vietnamese locale hygiene', () => {
  it('keeps every Vietnamese string in NFC precomposed Unicode', () => {
    const iosVi = JSON.parse(readFileSync(join(__dirname, '../../../assets/locales/vi.json'), 'utf8')) as { ios: Record<string, string> };
    const buckets: [string, Record<string, string>][] = [
      ['STRINGS.vi', STRINGS.vi],
      ['SAFETY_STRINGS_VI', SAFETY_STRINGS_VI],
      ['SMART_STRINGS_VI', SMART_STRINGS_VI],
      ['assets/locales/vi.json', iosVi.ios],
    ];
    for (const [label, table] of buckets) {
      const nonNfc = Object.entries(table)
        .filter(([, v]) => v !== v.normalize('NFC'))
        .map(([k]) => `${label}.${k}`);
      expect(nonNfc).toEqual([]);
    }
  });

  it('uses one consistent tone-mark convention across Vietnamese tables', () => {
    // Open syllables with oa/oe/uy (excluding qu- where u is part of the onset, e.g. quý).
    const kieuMoi = /(?<![\p{L}])(?!qu)[\p{L}]*?(?:oà|oá|oả|oã|oạ|oè|oé|oẻ|oẽ|oẹ|uỳ|uý|uỷ|uỹ|uỵ)(?![\p{L}])/iu;
    for (const [label, table] of [
      ['STRINGS.vi', STRINGS.vi],
      ['SAFETY_STRINGS_VI', SAFETY_STRINGS_VI],
      ['SMART_STRINGS_VI', SMART_STRINGS_VI],
    ] as const) {
      const mixed = Object.entries(table)
        .filter(([, v]) => kieuMoi.test(v))
        .map(([k]) => `${label}.${k}`);
      expect(mixed).toEqual([]);
    }
  });

  it('keeps identical interpolation placeholders between Vietnamese and English in variant tables', () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const [k, v] of Object.entries(SAFETY_STRINGS_VI)) {
      expect([`safety.${k}`, ph(v)]).toEqual([`safety.${k}`, ph(SAFETY_STRINGS_EN[k as keyof typeof SAFETY_STRINGS_EN])]);
    }
    for (const [k, v] of Object.entries(SMART_STRINGS_VI)) {
      expect([`smart.${k}`, ph(v)]).toEqual([`smart.${k}`, ph(SMART_STRINGS_EN[k as keyof typeof SMART_STRINGS_EN])]);
    }
  });
});
