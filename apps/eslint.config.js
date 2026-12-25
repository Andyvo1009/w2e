// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/api/**'],
    rules: {
      'no-restricted-globals': ['error', { name: 'fetch', message: 'Add the endpoint to src/api/index.ts.' }],
      'no-restricted-imports': ['error', { paths: [{ name: '@/api/client', message: "Add the endpoint to src/api/index.ts and import it from '@/api'." }] }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/styles/**'],
    rules: {
      'no-restricted-properties': ['error', { object: 'StyleSheet', property: 'create', message: 'Define styles in src/styles/.' }],
    },
  },
]);
