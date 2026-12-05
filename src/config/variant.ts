// Navi Safety is the only app built from this source (since 2026-12-05). These helpers stay so the code that still
// branches on the product keeps compiling; outside tests they always answer "safety". The NaviCare ("smart") branches
// they guard are dead code, removed screen by screen in the cleanup milestone. Tests can still switch with the overrides.

export type ProductVariant = 'safety' | 'smart';

let testOverride: ProductVariant | null = null;
let testSmartFakeOverride: boolean | null = null;

/** Tests only. */
export function setTestProductVariant(variant: ProductVariant | null) {
  testOverride = variant;
}

/** Tests only. */
export function setTestSmartFake(enabled: boolean | null) {
  testSmartFakeOverride = enabled;
}

export function getProductVariant(): ProductVariant {
  return testOverride ?? 'safety';
}

export const isSafetyVariant = (): boolean => getProductVariant() === 'safety';

/** Retired NaviCare (formerly NaviCare Smart). Always false outside tests. */
export const isSmartVariant = (): boolean => getProductVariant() === 'smart';

/** Retired NaviCare Fake build (offline BLE settings testing). Always false outside tests. */
export function isSmartFakeVariant(): boolean {
  return testSmartFakeOverride ?? false;
}
