// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'android/*', 'ios/*'],
  },
  {
    // The app uses i18next's default instance on purpose (i18next.t, i18next.use…).
    rules: { 'import/no-named-as-default-member': 'off' },
  },
]);
