import Constants from 'expo-constants';

export type ProductVariant = 'safety' | 'smart';

let testOverride: ProductVariant | null = null;
let testSmartFakeOverride: boolean | null = null;

export function setTestProductVariant(variant: ProductVariant | null) {
  testOverride = variant;
}

export function setTestSmartFake(enabled: boolean | null) {
  testSmartFakeOverride = enabled;
}

export function getProductVariant(): ProductVariant {
  if (testOverride) return testOverride;
  const extra = Constants.expoConfig?.extra;
  if (extra?.product === 'safety' || extra?.isSafety === true) return 'safety';
  if (extra?.product === 'smart') return 'smart';
  const v = extra?.variant ?? process.env.EXPO_PUBLIC_APP_VARIANT ?? process.env.APP_VARIANT;
  return v === 'safety' || v === 'safety-fake' ? 'safety' : 'smart';
}

export const isSafetyVariant = (): boolean => getProductVariant() === 'safety';

/** NaviCare (formerly NaviCare Smart): the EView locator hub + stack (no tabs). */
export const isSmartVariant = (): boolean => getProductVariant() === 'smart';

/** True only for the NaviCare fake build variant (used to test BLE settings offline). */
export function isSmartFakeVariant(): boolean {
  if (testSmartFakeOverride !== null) return testSmartFakeOverride;
  const extra = Constants.expoConfig?.extra;
  const v = extra?.variant ?? process.env.EXPO_PUBLIC_APP_VARIANT ?? process.env.APP_VARIANT;
  return v === 'fake' || v === 'smart-fake';
}
