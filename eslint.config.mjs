import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  globalIgnores([
    '**/node_modules/**',
    '**/.next/**',
    '**/out/**',
    '**/dist/**',
    '**/coverage/**',
    '.local/**',
    '.kilo/**',
    'assets/**',
    'test-results/**',
    'playwright-report/**',
    'packages/db/src/generated/**',
    'packages/db/.seed-out/**',
    'apps/web/next-env.d.ts',
  ]),
  js.configs.recommended,
  ...nextVitals,
  ...nextTs,
  {
    settings: { next: { rootDir: 'apps/web/' }, react: { version: '19.3' } },
    rules: {
      // TRD / IMPLEMENTATION_PLAN: no `any` without a documented exception.
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      // SEC-05: parameterized queries only. Tagged templates ($queryRaw`...`) are parameterized;
      // the *Unsafe variants take raw strings and are banned.
      'no-restricted-properties': [
        'error',
        {
          property: '$queryRawUnsafe',
          message: 'Use the parameterized $queryRaw tagged template (SEC-05).',
        },
        {
          property: '$executeRawUnsafe',
          message: 'Use the parameterized $executeRaw tagged template (SEC-05).',
        },
      ],
      // SEC-04: React escapes output by default; never render user input as HTML.
      'react/no-danger': 'error',
      eqeqeq: ['error', 'always'],
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  {
    // Command-line scripts and test setup may print.
    files: ['**/scripts/**', '**/test/**', '**/*.config.{ts,mjs,js}'],
    rules: { 'no-console': 'off' },
  },
]);
