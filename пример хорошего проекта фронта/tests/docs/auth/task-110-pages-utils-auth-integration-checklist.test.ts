import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/auth/pages-utils-auth-integration-checklist.md');

const requiredScenarios = [
  'PAGES-AUTH-I1',
  'PAGES-AUTH-I2',
  'PAGES-AUTH-I3',
  'PAGES-AUTH-I4',
  'PAGES-AUTH-I5',
  'PAGES-AUTH-I6',
];
const requiredInvariants = [
  'PAGES-AUTH-C1',
  'PAGES-AUTH-C2',
  'PAGES-AUTH-C3',
  'PAGES-AUTH-C4',
  'PAGES-AUTH-C5',
  'PAGES-AUTH-C6',
];
const requiredEvidenceTests = [
  'tests/pages/utils/auth/task-108-pages-utils-auth-boundary.test.ts',
  'tests/pages/utils/auth/task-109-pages-utils-auth-internal-decomposition.test.ts',
  'tests/pages/utils/auth/task-110-pages-utils-auth-integration-contract.test.ts',
];

describe('TASK-110 pages/utils/auth integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key pages/utils/auth scenarios and auth route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/auth/login`');
    expect(checklist).toContain('`/auth/register`');
    expect(checklist).toContain('`/auth/forgot-password`');
    expect(checklist).toContain('`/auth/verify-code`');
    expect(checklist).toContain('`/auth/reset-password`');
    expect(checklist).toContain('`/auth/*`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/pages/utils/auth/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-108/109` baseline)');
    expect(checklist).toContain('После (`TASK-110`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('runtime navigation race conditions');
    expect(checklist).toContain("Future direct imports from `@/features/auth`");
  });
});
