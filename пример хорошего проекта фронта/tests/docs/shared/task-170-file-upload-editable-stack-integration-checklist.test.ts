import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(
  repoRoot,
  'docs/shared/file-upload-editable-stack-integration-checklist.md',
);

const requiredScenarios = [
  'FUESTACK-I1',
  'FUESTACK-I2',
  'FUESTACK-I3',
  'FUESTACK-I4',
  'FUESTACK-I5',
  'FUESTACK-I6',
];

const requiredInvariants = [
  'FUESTACK-C1',
  'FUESTACK-C2',
  'FUESTACK-C3',
  'FUESTACK-C4',
  'FUESTACK-C5',
  'FUESTACK-C6',
];

const requiredEvidenceTests = [
  'tests/shared/ui/task-168-file-upload-editable-stack-boundary.test.ts',
  'tests/shared/ui/task-169-file-upload-editable-stack-internal-decomposition.test.ts',
  'tests/shared/ui/task-170-file-upload-editable-stack-integration-contract.test.ts',
];

describe('TASK-170 file-upload + editable stack integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all S3 integration scenarios and key route/surface coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/help-center`');
    expect(checklist).toContain('`/meetings/upload`');
    expect(checklist).toContain('`/meetings/:id/edit-review`');
    expect(checklist).toContain('meetings form and todo deadline flows');
  });

  test('documents local contracts/invariants and before-after S3 delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/shared/ui/FileUpload/**` + `src/shared/ui/Editable/**`)',
    );

    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-168/169` baseline)');
    expect(checklist).toContain('После (`TASK-170`)');
  });

  test('contains evidence list and residual risks for follow-up validation', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');

    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('DataTransfer');
    expect(checklist).toContain('Editable');
  });
});
