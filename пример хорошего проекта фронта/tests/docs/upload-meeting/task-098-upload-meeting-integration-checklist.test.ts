import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(
  repoRoot,
  'docs/upload-meeting/upload-meeting-integration-checklist.md',
);

const requiredScenarios = ['UPLOAD-I1', 'UPLOAD-I2', 'UPLOAD-I3', 'UPLOAD-I4', 'UPLOAD-I5', 'UPLOAD-I6'];
const requiredInvariants = ['UPLOAD-C1', 'UPLOAD-C2', 'UPLOAD-C3', 'UPLOAD-C4', 'UPLOAD-C5', 'UPLOAD-C6'];
const requiredEvidenceTests = [
  'tests/features/upload-meeting/task-096-upload-meeting-boundary.test.ts',
  'tests/features/upload-meeting/task-097-upload-meeting-internal-decomposition.test.ts',
  'tests/features/upload-meeting/task-098-upload-meeting-integration-contract.test.ts',
];

describe('TASK-098 upload-meeting integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key upload-meeting integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings/upload`');
    expect(checklist).toContain('`/meetings`');
    expect(checklist).toContain('`/meetings/:id`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/features/upload-meeting/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-096/097` baseline)');
    expect(checklist).toContain('После (`TASK-098`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('storage-provider behavior');
    expect(checklist).toContain('Large file and unstable-network retries');
  });
});
