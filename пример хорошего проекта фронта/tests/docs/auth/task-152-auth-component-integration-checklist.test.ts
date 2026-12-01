import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/auth/auth-component-integration-checklist.md');

const requiredScenarios = [
  'AUTHCOMP-I1',
  'AUTHCOMP-I2',
  'AUTHCOMP-I3',
  'AUTHCOMP-I4',
  'AUTHCOMP-I5',
  'AUTHCOMP-I6',
];
const requiredInvariants = [
  'AUTHCOMP-C1',
  'AUTHCOMP-C2',
  'AUTHCOMP-C3',
  'AUTHCOMP-C4',
  'AUTHCOMP-C5',
  'AUTHCOMP-C6',
];
const requiredEvidenceTests = [
  'tests/features/auth/task-150-auth-component-boundary.test.ts',
  'tests/features/auth/task-151-auth-component-internal-decomposition.test.ts',
  'tests/features/auth/task-152-auth-component-integration-contract.test.ts',
  'tests/pages/utils/auth/task-110-pages-utils-auth-integration-contract.test.ts',
];

describe('TASK-152 auth component integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all S3 integration scenarios and key auth route coverage', () => {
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

  test('documents local contracts and before-after S3 delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/features/auth/**` + `src/pages/utils/auth/**`)',
    );
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-150/151` baseline)');
    expect(checklist).toContain('После (`TASK-152`)');
  });

  test('contains evidence list and residual risks for follow-up validation', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Concurrent-tab recovery actions');
    expect(checklist).toContain('Cookie/session refresh timing');
  });
});
