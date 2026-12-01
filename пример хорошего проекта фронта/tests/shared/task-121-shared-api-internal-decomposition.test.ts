import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../');
const parseFacadePath = path.resolve(repoRoot, 'src/shared/api/parse-api-error-detail.ts');
const detailModulePath = path.resolve(
  repoRoot,
  'src/shared/api/model/modules/parse-api-error-detail/detail.ts',
);
const messageModulePath = path.resolve(
  repoRoot,
  'src/shared/api/model/modules/parse-api-error-detail/message.ts',
);
const statusModulePath = path.resolve(
  repoRoot,
  'src/shared/api/model/modules/parse-api-error-detail/status.ts',
);

describe('TASK-121 shared api internal decomposition', () => {
  test('parse-api-error-detail facade delegates implementation to model/modules helpers', () => {
    const source = fs.readFileSync(parseFacadePath, 'utf8');

    expect(source).toContain("from './model/modules/parse-api-error-detail/detail'");
    expect(source).toContain("from './model/modules/parse-api-error-detail/message'");
    expect(source).toContain("from './model/modules/parse-api-error-detail/status'");
    expect(source).toContain("from './model/modules/parse-api-error-detail/is-api-error-like'");

    expect(source).not.toContain('const normalizeDetail =');
    expect(source).not.toContain('const pickStatus =');
    expect(source).not.toContain('const pickMessage =');
  });

  test('model/modules expose reusable parse helpers', () => {
    const detailSource = fs.readFileSync(detailModulePath, 'utf8');
    const messageSource = fs.readFileSync(messageModulePath, 'utf8');
    const statusSource = fs.readFileSync(statusModulePath, 'utf8');

    expect(detailSource).toContain('export const normalizeDetail =');
    expect(detailSource).toContain('export const pickDetail =');
    expect(messageSource).toContain('export const pickMessage =');
    expect(statusSource).toContain('export const pickStatus =');
  });
});
