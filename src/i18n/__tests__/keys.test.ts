/// <reference types="node" />
import { usedKeys } from '@/test/usedKeys';

import { SMART_STRINGS_EN, SMART_STRINGS_VI } from '../smartStrings';
import { STRINGS } from '../strings';

it('every t("key") used in the app exists in both languages', () => {
  const { exact, prefixes } = usedKeys(`${__dirname}/../..`);
  // NaviCare Smart adds its own `sm_*` keys on top of the base strings.
  const vi = new Set([...Object.keys(STRINGS.vi), ...Object.keys(SMART_STRINGS_VI)]);
  const en = new Set([...Object.keys(STRINGS.en), ...Object.keys(SMART_STRINGS_EN)]);
  expect([...exact].filter(k => !vi.has(k) || !en.has(k))).toEqual([]);
  // Keys built at runtime (t(`signal_${…}`)) need at least one entry with that prefix.
  for (const p of prefixes) expect([...vi].some(k => k.startsWith(p))).toBe(true);
});
