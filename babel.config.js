module.exports = function (api) {
  const test = api.env('test');
  api.cache.using(() => String(test));
  return {
    // Jest renders className as a plain prop (no CSS pipeline), which also keeps jest.mock factories valid.
    presets: test ? ['babel-preset-expo'] : [['babel-preset-expo', { jsxImportSource: 'nativewind' }], 'nativewind/babel'],
  };
};
