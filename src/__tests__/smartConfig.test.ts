// The NaviCare Smart build variants: names, IDs, schemes, icons and that it never ships care's Firebase file.
import type { ConfigContext, ExpoConfig } from 'expo/config';

function configFor(variant: string): ExpoConfig {
  const before = process.env.APP_VARIANT;
  const pushBefore = process.env.PUSH_ENABLED;
  process.env.APP_VARIANT = variant;
  // The owner's .env turns push on; Smart must stay off regardless.
  process.env.PUSH_ENABLED = '1';
  try {
    let out: ExpoConfig | undefined;
    jest.isolateModules(() => {
      // app.config.ts reads APP_VARIANT when it loads, so each variant needs a fresh module.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const make = require('../../app.config').default as (c: ConfigContext) => ExpoConfig;
      out = make({ config: {} } as ConfigContext);
    });
    return out!;
  } finally {
    if (before === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = before;
    if (pushBefore === undefined) delete process.env.PUSH_ENABLED;
    else process.env.PUSH_ENABLED = pushBefore;
  }
}

it.each([
  ['smart', 'NaviCare Smart', 'com.navi.smart', 'navismart'],
  ['smart-fake', 'NaviCare Smart Fake', 'com.navi.smart.fake', 'navismart-fake'],
])('%s is its own app that installs next to NaviCare and Navi Safety', (variant, name, id, scheme) => {
  const c = configFor(variant);
  expect(c.name).toBe(name);
  expect(c.android?.package).toBe(id);
  expect(c.ios?.bundleIdentifier).toBe(id);
  expect(c.scheme).toBe(scheme);
  expect(c.extra).toMatchObject({ product: 'smart', isSmart: true, isSafety: false, pushEnabled: false });
});

it('uses NaviCare\'s emblem for the icon, adaptive icon and splash', () => {
  const c = configFor('smart');
  expect(c.icon).toBe('./assets/icon.png');
  expect(c.android?.adaptiveIcon?.foregroundImage).toBe('./assets/android-icon-foreground.png');
  const splash = c.plugins?.find(p => Array.isArray(p) && p[0] === 'expo-splash-screen') as [string, { image: string }];
  expect(splash[1].image).toBe('./assets/splash-icon.png');
});

it('never registers for push until com.navi.smart has its own Firebase app, even with PUSH_ENABLED=1', () => {
  expect(configFor('smart').extra?.pushEnabled).toBe(false);
  expect(configFor('smart-fake').extra?.pushEnabled).toBe(false);
  expect(configFor('prod').extra?.pushEnabled).toBe(true);
});

it('has no Firebase file until push is set up for com.navi.smart', () => {
  expect(configFor('smart').android?.googleServicesFile).toBeUndefined();
  expect(configFor('prod').android?.googleServicesFile).toBe('./google-services.json');
});

it('leaves the NaviCare and Navi Safety variants as they were', () => {
  expect(configFor('prod')).toMatchObject({ name: 'NaviCare', slug: 'navicare', icon: './assets/icon.png', extra: { product: 'care' } });
  expect(configFor('safety')).toMatchObject({ name: 'Navi Safety', slug: 'navisafety', extra: { product: 'safety' } });
  expect(configFor('nonsense').name).toBe('NaviCare');
});

it('includes react-native-ble-manager (neverForLocation) in Smart and Navi Safety, not NaviCare', () => {
  const blePlugin = (variant: string) =>
    configFor(variant).plugins?.find(p => Array.isArray(p) && p[0] === 'react-native-ble-manager') as
      | [string, { neverForLocation?: boolean }]
      | undefined;
  expect(blePlugin('smart')?.[1].neverForLocation).toBe(true);
  expect(blePlugin('safety')?.[1].neverForLocation).toBe(true);
  expect(blePlugin('safety-fake')?.[1].neverForLocation).toBe(true);
  expect(blePlugin('prod')).toBeUndefined();
});
