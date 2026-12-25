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
      'no-restricted-globals': ['error', { name: 'fetch', message: "Use `api` in the feature's api.ts." }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/api/**', 'src/features/*/api.ts'],
    rules: {
      'no-restricted-imports': ['error', { paths: [{ name: '@/api/client', importNames: ['api', 'publicAPI'], message: "Add the call to the feature's api.ts." }] }],
    },
  },
  {
    files: ['src/features/*/api.ts'],
    rules: {
      'no-restricted-syntax': ['error', { selector: 'ExportNamedDeclaration > :matches(TSTypeAliasDeclaration, TSInterfaceDeclaration)', message: "Define request and response types in the feature's dto.ts." }],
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
