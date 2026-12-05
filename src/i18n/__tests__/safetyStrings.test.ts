// Navi Safety speaks to supervisors about workers and devices. Guards against NaviCare wording creeping back in.
import { setTestProductVariant } from '@/config/variant';

import { getActiveStrings } from '../index';
import { SAFETY_STRINGS_EN, SAFETY_STRINGS_VI } from '../safetyStrings';
import { STRINGS } from '../strings';

const VIETNAMESE = /[àáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ]/i;

describe('Navi Safety wording', () => {
  it('overrides only keys that exist in the base strings', () => {
    const base = new Set(Object.keys(STRINGS.vi));
    // Alarm names (a_*) come from the ported web strings, which are part of the same table.
    expect(Object.keys(SAFETY_STRINGS_VI).filter(k => !base.has(k) && !k.startsWith('a_'))).toEqual([]);
  });

  it('Vietnamese overrides use worker, device and "khu vực" wording, not NaviCare or retired wording', () => {
    const banned = /người thân|gia đình|cha mẹ|đồng hồ|vùng an toàn|vành đai|NaviCare/i;
    const offenders = Object.entries(SAFETY_STRINGS_VI).filter(([, v]) => banned.test(v)).map(([k]) => k);
    expect(offenders).toEqual([]);
  });

  it('English overrides are English and avoid family or watch wording', () => {
    const entries = Object.entries(SAFETY_STRINGS_EN);
    expect(entries.filter(([, v]) => VIETNAMESE.test(v)).map(([k]) => k)).toEqual([]);
    expect(entries.filter(([, v]) => /\bwatch(es)?\b|loved one|family|NaviCare|safe zone/i.test(v)).map(([k]) => k)).toEqual([]);
  });

  it('keeps explanatory strings short', () => {
    const tooLong = Object.entries(SAFETY_STRINGS_VI).filter(([, v]) => v.length > 110).map(([k, v]) => `${k} (${v.length})`);
    expect(tooLong).toEqual([]);
  });

  it('has an English override for every Vietnamese one', () => {
    expect(Object.keys(SAFETY_STRINGS_VI).sort()).toEqual(Object.keys(SAFETY_STRINGS_EN).sort());
  });

  it('leaves zero NaviCare references in active Navi Safety strings (VI and EN)', () => {
    setTestProductVariant('safety');
    try {
      const viOffenders = Object.entries(getActiveStrings('vi')).filter(([, v]) => /NaviCare/i.test(v)).map(([k]) => k);
      const enOffenders = Object.entries(getActiveStrings('en')).filter(([, v]) => /NaviCare/i.test(v)).map(([k]) => k);
      expect(viOffenders).toEqual([]);
      expect(enOffenders).toEqual([]);
    } finally {
      setTestProductVariant(null);
    }
  });
});
