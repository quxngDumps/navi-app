// Navi Safety is the only app: one name, one ID, whatever APP_VARIANT says, with the camera, Bluetooth and Firebase it needs.
import type { ConfigContext, ExpoConfig } from 'expo/config';

function loadConfig(env: Record<string, string | undefined>): ExpoConfig {
  const saved = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]));
  Object.assign(process.env, env);
  try {
    let out: ExpoConfig | undefined;
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const make = require('../../app.config').default as (c: ConfigContext) => ExpoConfig;
      out = make({ config: {} } as ConfigContext);
    });
    return out!;
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

const plugin = (c: ExpoConfig, name: string) => c.plugins?.find(p => (Array.isArray(p) ? p[0] : p) === name);

it('builds Navi Safety whatever APP_VARIANT says', () => {
  for (const variant of [undefined, 'prod', 'fake', 'safety-fake']) {
    const c = loadConfig({ APP_VARIANT: variant, PUSH_ENABLED: '1' });
    expect([c.name, c.android?.package, c.ios?.bundleIdentifier, c.scheme]).toEqual(['Navi Safety', 'com.navi.safety', 'com.navi.safety', 'navisafety']);
    expect(c.extra).toMatchObject({ variant: 'safety', product: 'safety', isSafety: true, isSmart: false, pushEnabled: true });
  }
});

it('ships the camera (QR scan), Bluetooth and Firebase it needs', () => {
  const c = loadConfig({});
  expect(c.ios?.infoPlist?.NSCameraUsageDescription).toBeTruthy();
  expect(plugin(c, 'expo-camera')).toBeTruthy();
  expect((plugin(c, 'react-native-ble-manager') as [string, { neverForLocation: boolean }])[1].neverForLocation).toBe(true);
  expect(c.android?.googleServicesFile).toBe('./google-services.json');
  expect(c.icon).toBe('./assets/safety/icon.png');
});
