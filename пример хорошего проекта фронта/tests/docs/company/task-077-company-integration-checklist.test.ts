import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/company/company-integration-checklist.md');

const requiredScenarios = ['COMP-I1', 'COMP-I2', 'COMP-I3', 'COMP-I4', 'COMP-I5', 'COMP-I6'];
const requiredInvariants = ['COMP-C1', 'COMP-C2', 'COMP-C3', 'COMP-C4', 'COMP-C5', 'COMP-C6'];
const requiredEvidenceTests = [
  'tests/features/company/task-075-company-boundary.test.ts',
  'tests/features/company/task-076-company-internal-decomposition.test.ts',
  'tests/pages/dashboard/company/task-077-company-integration-contract.test.ts',
];

describe('TASK-077 company integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key company integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/company`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/features/company/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-075/076` baseline)');
    expect(checklist).toContain('После (`TASK-077`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Concurrent mutations');
    expect(checklist).toContain('Role/permission regressions');
  });
});
