import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    files: ['src/domain/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/*', '../*', 'react', 'react-*', 'react/**', 'next', 'next/**', 'zod'],
              message: 'Domain code must stay pure: no I/O, framework or app imports.',
            },
            {
              group: ['node:*', 'fs', 'fs/*', 'path', 'http', 'https', 'net', 'child_process', 'os', 'crypto', 'process'],
              message: 'Domain code must stay pure: no I/O, framework or app imports.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/lib/asana/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/domain',
                '@/domain/**',
                '@/server',
                '@/server/**',
                '@/adapters',
                '@/adapters/**',
                '@/components',
                '@/components/**',
                '@/app',
                '@/app/**',
                '**/domain',
                '**/domain/**',
                '**/server',
                '**/server/**',
                '**/adapters',
                '**/adapters/**',
                '**/components',
                '**/components/**',
                '**/app',
                '**/app/**',
                'react',
                'next',
                'next/**',
              ],
              message: 'The API client must not depend on domain or UI code.',
            },
          ],
        },
      ],
    },
  },
  {
    // UI components end up in client bundles: they may use types from the server and API client, but no
    // runtime code (it would pull fetch logic, and with it the token handling, toward the browser).
    // Server components in src/app legitimately call @/server, so the rule covers src/components only.
    files: ['src/components/**'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(@/|(\\.\\./)+)(server|lib/asana)(/|$)',
              allowTypeImports: true,
              message: 'UI components may only import types from server or lib/asana code.',
            },
          ],
        },
      ],
    },
  },
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts', 'coverage/**']),
]);

export default eslintConfig;
