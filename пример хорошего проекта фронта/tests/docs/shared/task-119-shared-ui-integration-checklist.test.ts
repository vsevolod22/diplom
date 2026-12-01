import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/shared/shared-ui-integration-checklist.md');

const requiredScenarios = ['SUI-I1', 'SUI-I2', 'SUI-I3', 'SUI-I4', 'SUI-I5', 'SUI-I6'];
const requiredInvariants = ['SUI-C1', 'SUI-C2', 'SUI-C3', 'SUI-C4', 'SUI-C5', 'SUI-C6'];
const requiredEvidenceTests = [
  'tests/shared/task-117-shared-ui-boundary.test.ts',
  'tests/shared/task-118-shared-ui-internal-decomposition.test.ts',
  'tests/shared/task-119-shared-ui-integration-contract.test.ts',
];

describe('TASK-119 shared ui integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains key shared ui integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/help-center`');
    expect(checklist).toContain('`/meetings/upload`');
    expect(checklist).toContain('`/meetings/:id`');
    expect(checklist).toContain('`/meetings/:id/edit-review`');
    expect(checklist).toContain('`/settings`');
  });

  test('documents local shared ui contracts and S1/S2 -> S3 scenario delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/shared/ui/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-117/118` baseline)');
    expect(checklist).toContain('После (`TASK-119`)');
  });

  test('contains automated evidence links and residual risks section', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Media playback controls');
    expect(checklist).toContain('Responsive editable behavior');
  });
});
