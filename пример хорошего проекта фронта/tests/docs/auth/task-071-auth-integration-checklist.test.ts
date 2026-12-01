import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/auth/auth-integration-checklist.md');

const requiredScenarios = ['AUTH-I1', 'AUTH-I2', 'AUTH-I3', 'AUTH-I4', 'AUTH-I5', 'AUTH-I6'];
const requiredInvariants = ['AUTH-C1', 'AUTH-C2', 'AUTH-C3', 'AUTH-C4', 'AUTH-C5', 'AUTH-C6'];
const requiredEvidenceTests = [
  'tests/features/auth/modules/reset-password/task-069-auth-boundary.test.ts',
  'tests/features/auth/modules/task-070-auth-internal-decomposition.test.ts',
  'tests/app/providers/Router/task-015-auth-session-contract.test.ts',
  'tests/app/session/task-012-session-boundary.test.ts',
];

describe('TASK-071 auth integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key auth integration scenarios and route coverage', () => {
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
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/features/auth/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-069/070` baseline)');
    expect(checklist).toContain('После (`TASK-071`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual E2E in real browser');
    expect(checklist).toContain('Concurrent-tab auth state race conditions');
    expect(checklist).toContain('Cookie refresh edge cases');
  });
});
