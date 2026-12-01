import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(
  repoRoot,
  'docs/upload-meeting/upload-meeting-stack-integration-checklist.md',
);

const requiredScenarios = [
  'UPLOADSTACK-I1',
  'UPLOADSTACK-I2',
  'UPLOADSTACK-I3',
  'UPLOADSTACK-I4',
  'UPLOADSTACK-I5',
  'UPLOADSTACK-I6',
];

const requiredInvariants = [
  'UPLOADSTACK-C1',
  'UPLOADSTACK-C2',
  'UPLOADSTACK-C3',
  'UPLOADSTACK-C4',
  'UPLOADSTACK-C5',
  'UPLOADSTACK-C6',
];

const requiredEvidenceTests = [
  'tests/features/upload-meeting/task-162-upload-meeting-stack-boundary.test.ts',
  'tests/features/upload-meeting/task-163-upload-meeting-stack-internal-decomposition.test.ts',
  'tests/features/upload-meeting/task-164-upload-meeting-stack-integration-contract.test.ts',
];

describe('TASK-164 upload meeting stack integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all S3 integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings/upload`');
    expect(checklist).toContain('`/meetings/:id`');
  });

  test('documents local contracts/invariants and before-after S3 delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/features/upload-meeting/**` + `src/pages/dashboard/meeting/upload/**`)',
    );

    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-162/163` baseline)');
    expect(checklist).toContain('После (`TASK-164`)');
  });

  test('contains evidence list and residual risks for follow-up validation', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');

    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Storage-provider edge cases');
    expect(checklist).toContain('continue-too-early and unsaved dialog transitions');
  });
});
