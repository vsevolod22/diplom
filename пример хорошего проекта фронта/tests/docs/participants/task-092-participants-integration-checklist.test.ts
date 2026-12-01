import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(
  repoRoot,
  'docs/participants/participants-integration-checklist.md',
);

const requiredScenarios = ['PART-I1', 'PART-I2', 'PART-I3', 'PART-I4', 'PART-I5', 'PART-I6'];
const requiredInvariants = ['PART-C1', 'PART-C2', 'PART-C3', 'PART-C4', 'PART-C5', 'PART-C6'];
const requiredEvidenceTests = [
  'tests/features/participants/task-090-participants-boundary.test.ts',
  'tests/features/participants/task-091-participants-internal-decomposition.test.ts',
  'tests/features/participants/task-092-participants-integration-contract.test.ts',
];

describe('TASK-092 participants integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key participants integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/projects`');
    expect(checklist).toContain('`/projects/:projectId`');
    expect(checklist).toContain('`/meetings`');
    expect(checklist).toContain('`/meetings/create`');
    expect(checklist).toContain('`/meetings/upload`');
    expect(checklist).toContain('`/meetings/:id`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/features/participants/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-090/091` baseline)');
    expect(checklist).toContain('После (`TASK-092`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Concurrent participant mutations');
    expect(checklist).toContain('permission matrix');
  });
});
