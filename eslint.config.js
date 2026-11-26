import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist', 'dist-e2e', 'dev-dist', 'coverage', 'node_modules', 'logs'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
    },
  },
  {
    // src/core is pure domain logic: no React, no DOM, no storage, no PDF, no clock (CLAUDE.md §6).
    files: ['src/core/**/*.ts'],
    languageOptions: { globals: {} },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-*', 'react/*', 'dexie', 'dexie*', 'pdfmake', 'pdfmake/*'],
              message: 'src/core must stay pure TypeScript (CLAUDE.md §6).',
            },
            {
              group: ['**/ui/**', '**/storage/**', '**/pdf/**'],
              message: 'src/core must not depend on ui, storage or pdf (CLAUDE.md §6).',
            },
            {
              group: ['node:*', 'fs', 'path', 'os', 'child_process', 'http', 'https', 'net'],
              message: 'src/core runs in the browser; no Node APIs outside tests (CLAUDE.md §6).',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'No DOM in src/core.' },
        { name: 'document', message: 'No DOM in src/core.' },
        { name: 'localStorage', message: 'No storage in src/core.' },
        { name: 'indexedDB', message: 'No storage in src/core.' },
        { name: 'fetch', message: 'No network in src/core.' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
          message: 'No clock in src/core; pass dates in explicitly.',
        },
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: 'No clock in src/core; pass dates in explicitly.',
        },
        {
          selector: "MemberExpression[object.name='Math'][property.name='random']",
          message: 'No randomness in src/core.',
        },
      ],
    },
  },
  {
    // Tests may read files (e.g. docs/LEGAL_RULES.md) and use Date as an independent oracle.
    files: ['src/core/**/*.test.ts', 'tests/**/*.ts'],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      'no-restricted-syntax': 'off',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'react',
                'react-*',
                'dexie',
                'dexie*',
                '**/ui/**',
                '**/storage/**',
                '**/pdf/**',
              ],
              message: 'Core tests must not depend on ui, storage or pdf.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['*.config.{js,ts}', 'scripts/**/*.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },
  prettier,
);
