// https://docs.expo.dev/develop/unit-testing/
const preset = require('jest-expo/jest-preset');

const scripts = '\\.[jt]sx?$';
const [babelJest, babelOptions] = preset.transform[scripts];

module.exports = {
  preset: 'jest-expo',
  // Metro handles `import()` in the app. Jest needs it turned into `require`.
  transform: {
    ...preset.transform,
    [scripts]: [babelJest, { ...babelOptions, plugins: [require.resolve('@babel/plugin-transform-dynamic-import')] }],
  },
  // The preset only transforms Sentry's React Native package, not the ones below it.
  transformIgnorePatterns: preset.transformIgnorePatterns.map((pattern) => pattern.replace('@sentry/react-native', '@sentry(-internal)?')),
  // Loads the parts of Reanimated that work without its native module.
  resolver: 'react-native-reanimated/jest/resolver',
  // tsconfig.json has two places for `@/assets`, and the preset only uses the first `@`.
  moduleNameMapper: { '^@/assets/(.*)$': '<rootDir>/assets/$1' },
  setupFiles: ['<rootDir>/src/testing/env.ts'],
  setupFilesAfterEnv: ['<rootDir>/src/testing/setup.ts'],
  testMatch: ['**/__tests__/**/*-test.ts?(x)'],
  // The first test in a file also loads the screen, which is slow on a busy computer.
  testTimeout: 20_000,
  // Every test starts at this time and moves the clock itself.
  fakeTimers: { enableGlobally: true, now: Date.parse('2026-12-23T03:00:00Z') },
};
