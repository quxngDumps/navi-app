import { getActiveStrings } from '@/i18n';
import { setTestProductVariant } from '@/config/variant';

import { precision, type T } from '../format';

const tFrom = (lang: 'vi' | 'en'): T => (key, vars) =>
  String(getActiveStrings(lang)[key] ?? key).replace(/\{(\w+)\}/g, (m, k: string) => (vars && k in vars ? String(vars[k]) : m));

describe('Navi Safety wording for a saved Wi-Fi position', () => {
  afterEach(() => setTestProductVariant(null));

  it('says just Wi-Fi at work, not home Wi-Fi', () => {
    setTestProductVariant('safety');
    const p = { source: 'lbs', provider: 'home-wifi', accuracy: 40 } as const;
    expect(precision(tFrom('vi'), p)).toBe('Wi-Fi, khoảng 40 m');
    expect(precision(tFrom('en'), p)).toBe('Wi-Fi, about 40 m');
  });

  it('keeps "home" in the family app', () => {
    setTestProductVariant('smart');
    expect(precision(tFrom('vi'), { source: 'lbs', provider: 'home-wifi', accuracy: 40 })).toBe('Wi-Fi nhà, khoảng 40 m');
  });
});
