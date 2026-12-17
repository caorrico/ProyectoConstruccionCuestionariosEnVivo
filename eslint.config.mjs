// ESLint del monorepositorio: TypeScript en los microservicios (NestJS) y React en las interfaces.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', '**/test-results/**', '**/playwright-report/**', 'evidencias/**', 'docs/**', '.scannerwork/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['equipos/*/src/**/*.ts', 'equipos/a/api/src/**/*.ts', 'scripts/**/*.mjs', 'equipos/*/simulator/**/*.js', 'equipos/**/test/**/*.js'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['equipos/**/test/**/*.js', 'equipos/*/simulator/**/*.js'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    files: ['equipos/*/web/src/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' },
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
);
