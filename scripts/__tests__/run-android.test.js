const { buildPlan } = require('../run-android.cjs');

it('regenerates the native project when it was made for another app', () => {
  const plan = buildPlan("applicationId 'com.navi.care'");
  expect(plan.appId).toBe('com.navi.safety');
  expect(plan.commands[0]).toContain('--clean');
  expect(plan.commands[1]).toEqual(['run:android']);
});

it('keeps incremental builds and forwards device/release arguments; generates a missing project', () => {
  const plan = buildPlan('applicationId "com.navi.safety"', ['--variant', 'release', '--device']);
  expect(plan.commands[0]).not.toContain('--clean');
  expect(plan.commands[1]).toEqual(['run:android', '--variant', 'release', '--device']);
  expect(buildPlan('').commands[0]).toEqual(['prebuild', '--platform', 'android', '--no-install']);
});

it('builds an arm64 release APK without installing, and skips prebuild when nothing native changed', () => {
  const apk = ['gradle', ':app:assembleRelease', '-PreactNativeArchitectures=arm64-v8a', '--no-daemon', '--console=plain'];
  expect(buildPlan('', ['--apk-only']).commands[1]).toEqual(apk);
  expect(buildPlan("applicationId 'com.navi.safety'", ['--apk-only'], { skipPrebuild: true }).commands).toEqual([apk]);
  expect(() => buildPlan('', ['--apk-only', '--device'])).toThrow('--apk-only does not accept');
});
