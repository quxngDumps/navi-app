// Expo skips prebuild when android/ exists. Keep the generated app ID in sync when switching variants,
// and skip redundant prebuild runs when native inputs are unchanged so Gradle reuses compiled C++ (.cxx) artifacts.
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { readdirSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');

function buildPlan(variant, gradle, args = [], opts = {}) {
  if (!['fake', 'prod', 'safety', 'safety-fake'].includes(variant)) throw new Error('Expected fake, prod, safety, or safety-fake app variant');
  const forceClean = args.includes('--clean');
  const cleanArgs = args.filter(arg => arg !== '--clean');
  const apkOnly = cleanArgs.includes('--apk-only');
  if (apkOnly && cleanArgs.some(arg => arg !== '--apk-only')) throw new Error('--apk-only does not accept device or run arguments');
  const appIds = {
    prod: 'com.navi.care',
    fake: 'com.navi.care.fake',
    safety: 'com.navi.safety',
    'safety-fake': 'com.navi.safety.fake',
  };
  const appId = appIds[variant] || 'com.navi.care';
  const generatedId = gradle.match(/\bapplicationId\s+['"]([^'"]+)['"]/)?.[1];
  const needsClean = forceClean || (!!generatedId && generatedId !== appId);
  const skipPrebuild = !needsClean && !!opts.skipPrebuild && generatedId === appId;
  const commands = [];
  if (!skipPrebuild) {
    commands.push(['prebuild', '--platform', 'android', '--no-install', ...(needsClean ? ['--clean'] : [])]);
  }
  commands.push(
    apkOnly
      ? ['gradle', ':app:assembleRelease', '-PreactNativeArchitectures=arm64-v8a', '--no-daemon', '--console=plain']
      : ['run:android', ...cleanArgs],
  );
  return { appId, commands };
}

function prebuildFingerprint(root, variant, appId) {
  const hash = createHash('sha256').update(`${variant}:${appId}\n`);
  const files = ['app.config.ts', 'package.json', 'google-services.json', '.env'];
  for (const dir of ['plugins', 'assets/locales', 'assets/safety/locales']) {
    try {
      for (const name of readdirSync(path.join(root, dir)).sort()) files.push(path.join(dir, name));
    } catch {
      // Optional folder.
    }
  }
  for (const rel of files) {
    try {
      hash.update(rel).update('\0').update(readFileSync(path.join(root, rel))).update('\0');
    } catch {
      hash.update(rel).update('\0missing\0');
    }
  }
  return hash.digest('hex');
}

function main() {
  const [variant, ...args] = process.argv.slice(2);
  const root = path.resolve(__dirname, '..');
  let gradle = '';
  try {
    gradle = readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const stampPath = path.join(root, 'android/.prebuild-stamp');
  let previousStamp = '';
  try {
    previousStamp = readFileSync(stampPath, 'utf8').trim();
  } catch {
    previousStamp = '';
  }
  const initialPlan = buildPlan(variant, gradle, args);
  const nextStamp = prebuildFingerprint(root, variant, initialPlan.appId);
  const plan = buildPlan(variant, gradle, args, { skipPrebuild: previousStamp === nextStamp });
  const cli = path.join(path.dirname(require.resolve('expo/package.json')), 'bin/cli');
  const androidHome = process.env.ANDROID_HOME || path.join(process.env.HOME || '', 'Library/Android/sdk');
  const env = { ...process.env, APP_VARIANT: variant, ANDROID_HOME: androidHome };
  const skipped = plan.commands[0][0] !== 'prebuild';
  console.log(`Building ${plan.appId}${args.includes('release') || args.includes('--apk-only') ? ' (release)' : ''}${skipped ? ' (reusing android/)' : ''}`);
  for (const command of plan.commands) {
    // A cancelled prebuild may exit successfully. Never compile an older, different variant afterward.
    if (command[0] !== 'prebuild') {
      const generated = readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8');
      const generatedId = generated.match(/\bapplicationId\s+['"]([^'"]+)['"]/)?.[1];
      if (generatedId !== plan.appId) throw new Error(`Prebuild did not generate ${plan.appId}; stopping before compilation.`);
    }
    const result = command[0] === 'gradle'
      ? spawnSync(path.join(root, 'android/gradlew'), command.slice(1), { cwd: path.join(root, 'android'), env, stdio: 'inherit' })
      : spawnSync(process.execPath, [cli, ...command], { cwd: root, env, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      process.exitCode = result.status ?? 1;
      return;
    }
    if (command[0] === 'prebuild') {
      try { writeFileSync(stampPath, `${nextStamp}\n`); } catch { /* non-fatal */ }
    }
  }
  if (args.includes('--apk-only')) console.log(`APK: ${path.join(root, 'android/app/build/outputs/apk/release/app-release.apk')}`);
}

module.exports = { buildPlan, prebuildFingerprint };
if (require.main === module) main();
