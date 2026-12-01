import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(
  repoRoot,
  'docs/participants/participants-stack-integration-checklist.md',
);

const requiredScenarios = [
  'PARTCOMP-I1',
  'PARTCOMP-I2',
  'PARTCOMP-I3',
  'PARTCOMP-I4',
  'PARTCOMP-I5',
  'PARTCOMP-I6',
];
const requiredInvariants = [
  'PARTCOMP-C1',
  'PARTCOMP-C2',
  'PARTCOMP-C3',
  'PARTCOMP-C4',
  'PARTCOMP-C5',
  'PARTCOMP-C6',
];
const requiredEvidenceTests = [
  'tests/features/participants/task-156-participants-stack-boundary.test.ts',
  'tests/features/participants/task-157-participants-stack-internal-decomposition.test.ts',
  'tests/features/participants/task-158-participants-stack-integration-contract.test.ts',
];

describe('TASK-158 participants stack integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all S3 integration scenarios and key route coverage', () => {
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

  test('documents local contracts and before-after S3 delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/features/participants/**` + participants entrypoints in projects/meetings)',
    );
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-156/157` baseline)');
    expect(checklist).toContain('После (`TASK-158`)');
  });

  test('contains evidence list and residual risks for follow-up validation', () => {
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
