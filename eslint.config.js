import unusedImports from 'eslint-plugin-unused-imports';

const browser = { window: 'readonly', document: 'readonly', console: 'readonly', localStorage: 'readonly', sessionStorage: 'readonly', navigator: 'readonly', location: 'readonly', fetch: 'readonly', AbortController: 'readonly', URL: 'readonly', URLSearchParams: 'readonly', Blob: 'readonly', Node: 'readonly', Event: 'readonly', DOMException: 'readonly', Intl: 'readonly', crypto: 'readonly', TextEncoder: 'readonly', TextDecoder: 'readonly', btoa: 'readonly', atob: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly', globalThis: 'readonly' };

export default [
  { ignores: ['dist/**', 'coverage/**', 'node_modules/**'] },
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: browser },
    plugins: { 'unused-imports': unusedImports },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': 'off',
      'unused-imports/no-unused-imports': 'error',
      'unused-imports/no-unused-vars': ['warn', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
    },
  },
  {
    files: ['public/sw.js'],
    languageOptions: { globals: { self: 'readonly', caches: 'readonly', fetch: 'readonly', URL: 'readonly' } },
  },
  {
    files: ['vite.config.js', 'vitest.config.js', 'eslint.config.js', 'scripts/**/*.js', 'tests/unit/schema.test.js'],
    languageOptions: { globals: { process: 'readonly' } },
  },
];
