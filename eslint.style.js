import { readFileSync } from 'node:fs';
import stylistic from '@stylistic/eslint-plugin';
import tseslint from 'typescript-eslint';

// Keep normal diagnostics on hash-pinned modules while leaving their bytes untouched.
const pinnedSources = readFileSync(new URL('./.prettierignore', import.meta.url), 'utf8')
  .split(/\r?\n/)
  .filter((line) => /^[\w./-]+\.(?:mjs|ts)$/.test(line));

export default [
  {
    ignores: [
      '**/dist/**',
      '**/dist-admin/**',
      '**/coverage/**',
      '**/test-results/**',
      '**/playwright-report/**',
      '**/.local-*/**',
      '**/.venv/**',
      '**/.vitest/**',
      '.playwright-mcp/**',
      '.agents/**',
      'docs/**',
      'review/**',
      'src/shared/api/generated/**',
      'пример хорошего проекта фронта/**',
    ],
  },
  {
    files: ['**/*.{js,jsx,cjs,mjs,ts,tsx,cts,mts}'],
    ignores: pinnedSources,
    languageOptions: { parser: tseslint.parser },
    plugins: { '@stylistic': stylistic },
    rules: {
      curly: ['error', 'all'],
      '@stylistic/padding-line-between-statements': [
        'error',
        { blankLine: 'always', prev: '*', next: ['if', 'return'] },
        { blankLine: 'always', prev: 'if', next: '*' },
        { blankLine: 'always', prev: 'function', next: '*' },
      ],
    },
  },
];
