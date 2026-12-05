const fs = require('fs');
const path = require('path');

// Swift 6.4.2 (Xcode 27.2) crashes in SILGen compiling expo-modules-core 58.0.22 from source
// (we build from source because app.config.ts sets usePrecompiledModules: false).
// The trigger is the redundant `as any Error` cast inside a consuming switch over
// Result<~Copyable JavaScriptValue, Exception>. Exception already conforms to Error and
// JavaScriptPromise.reject only takes `any Error`, so dropping the cast keeps the same behaviour.
const file = path.join(__dirname, '..', 'node_modules', 'expo-modules-core', 'ios', 'Core', 'Functions', 'AsyncFunctionDefinition.swift');
if (!fs.existsSync(file)) process.exit(0);
const src = fs.readFileSync(file, 'utf8');
const bad = '        case .failure(let error as any Error):\n          promise.reject(error)';
const fixed = '        case .failure(let error):\n          promise.reject(error)';
if (src.includes(bad)) {
  fs.writeFileSync(file, src.replace(bad, fixed));
  console.log('Patched expo-modules-core AsyncFunctionDefinition.swift (Swift 6.4 SILGen crash)');
} else if (!src.includes(fixed)) {
  console.warn('fix-expo-modules-core-swift: pattern not found; expo-modules-core changed, check whether the iOS Release build still compiles');
}
