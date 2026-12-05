const { buildPlan } = require('../run-android.cjs');

it.each([
  ['fake', 'com.navi.care', 'com.navi.care.fake'],
  ['prod', 'com.navi.care.fake', 'com.navi.care'],
])('regenerates the native project when switching to %s', (variant, previousId, expectedId) => {
  const plan = buildPlan(variant, `applicationId '${previousId}'`);
  expect(plan.appId).toBe(expectedId);
  expect(plan.commands[0]).toContain('--clean');
  expect(plan.commands[1]).toEqual(['run:android']);
});

it.each([
  ['smart', 'com.navi.care', 'com.navi.smart'],
  ['smart-fake', 'com.navi.smart', 'com.navi.smart.fake'],
])('builds the NaviCare Smart variant %s with its own app ID', (variant, previousId, expectedId) => {
  const plan = buildPlan(variant, `applicationId '${previousId}'`);
  expect(plan.appId).toBe(expectedId);
  expect(plan.commands[0]).toContain('--clean');
});

it('keeps incremental builds for the same app and forwards device/release arguments', () => {
  const plan = buildPlan('fake', 'applicationId "com.navi.care.fake"', ['--variant', 'release', '--device']);
  expect(plan.commands[0]).not.toContain('--clean');
  expect(plan.commands[1]).toEqual(['run:android', '--variant', 'release', '--device']);
});

it('generates a missing native project before running Android', () => {
  expect(buildPlan('fake', '').commands[0]).toEqual(['prebuild', '--platform', 'android', '--no-install']);
});

it('rejects unknown variants before any build runs', () => {
  expect(() => buildPlan('unknown', '')).toThrow('Expected fake or prod');
});

it('builds a real arm64 release APK without installing or starting Metro', () => {
  const plan = buildPlan('prod', 'applicationId "com.navi.care.fake"', ['--apk-only']);
  expect(plan.appId).toBe('com.navi.care');
  expect(plan.commands[0]).toContain('--clean');
  expect(plan.commands[1]).toEqual(['gradle', ':app:assembleRelease', '-PreactNativeArchitectures=arm64-v8a', '--no-daemon', '--console=plain']);
});

it('rejects conflicting installation arguments in APK-only mode', () => {
  expect(() => buildPlan('prod', '', ['--apk-only', '--device'])).toThrow('--apk-only does not accept');
});

it('skips redundant prebuild when native stamp matches the same app ID', () => {
  const plan = buildPlan('safety', "applicationId 'com.navi.safety'", ['--apk-only'], { skipPrebuild: true });
  expect(plan.commands).toEqual([
    ['gradle', ':app:assembleRelease', '-PreactNativeArchitectures=arm64-v8a', '--no-daemon', '--console=plain'],
  ]);
});
