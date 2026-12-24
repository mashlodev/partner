import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist',
      'dist-server',
      'dist-staging',
      'coverage',
      'playwright-report',
      'test-results',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  { files: ['public/sw.js'], languageOptions: { globals: globals.serviceworker } },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [jsxA11y.flatConfigs.strict],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { globals: globals.browser },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // core/ is pure: no clock, network, storage or DOM, and no imports from outer layers.
    files: ['src/core/**/*.ts'],
    ignores: ['**/*.test.ts', '**/*.perf.ts', 'src/core/sample/**'],
    rules: {
      'no-restricted-globals': ['error', 'window', 'document', 'fetch', 'localStorage', 'Date'],
      'no-restricted-imports': ['error', { patterns: ['**/shell/**', '**/ui/**', 'react*'] }],
    },
  },
  {
    // Pages use selectors; they never do money arithmetic themselves.
    files: ['src/ui/pages/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['**/core/money'] }] },
  },
  {
    files: [
      'e2e/**/*.ts',
      'e2e-staging/**/*.ts',
      'e2e-speed/**/*.ts',
      'supabase/tests/**/*.ts',
      '**/*.test.{ts,tsx}',
      '**/*.perf.ts',
      'src/core/sample/**',
    ],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  prettier,
);
