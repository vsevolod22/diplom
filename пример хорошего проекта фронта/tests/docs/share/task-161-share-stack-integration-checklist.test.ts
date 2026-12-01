import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/share/share-stack-integration-checklist.md');

const requiredScenarios = [
  'SHARESTACK-I1',
  'SHARESTACK-I2',
  'SHARESTACK-I3',
  'SHARESTACK-I4',
  'SHARESTACK-I5',
  'SHARESTACK-I6',
];

const requiredInvariants = [
  'SHARESTACK-C1',
  'SHARESTACK-C2',
  'SHARESTACK-C3',
  'SHARESTACK-C4',
  'SHARESTACK-C5',
  'SHARESTACK-C6',
];

const requiredEvidenceTests = [
  'tests/features/share/task-159-share-stack-boundary.test.ts',
  'tests/features/share/task-160-share-stack-internal-decomposition.test.ts',
  'tests/features/share/task-161-share-stack-integration-contract.test.ts',
];

describe('TASK-161 share stack integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all S3 integration scenarios and key route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings`');
    expect(checklist).toContain('`/meetings/:id`');
  });

  test('documents local contracts/invariants and before-after S3 delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/features/share/**` + share entrypoints in meetings list/details)',
    );

    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-159/160` baseline)');
    expect(checklist).toContain('После (`TASK-161`)');
  });

  test('contains evidence list and residual risks for follow-up validation', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');

    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Browser-specific download behavior');
    expect(checklist).toContain('backend share endpoint responses');
  });
});
