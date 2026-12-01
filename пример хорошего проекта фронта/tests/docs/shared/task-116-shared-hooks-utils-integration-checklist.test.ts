import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/shared/shared-hooks-utils-integration-checklist.md');

const requiredScenarios = ['SHU-I1', 'SHU-I2', 'SHU-I3', 'SHU-I4', 'SHU-I5', 'SHU-I6'];
const requiredInvariants = ['SHU-C1', 'SHU-C2', 'SHU-C3', 'SHU-C4', 'SHU-C5', 'SHU-C6'];
const requiredEvidenceTests = [
  'tests/shared/task-114-shared-hooks-utils-boundary.test.ts',
  'tests/shared/task-115-shared-hooks-utils-internal-decomposition.test.ts',
  'tests/shared/task-116-shared-hooks-utils-integration-contract.test.ts',
];

describe('TASK-116 shared hooks+utils integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains key shared hooks+utils integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/settings`');
    expect(checklist).toContain('`/meetings`');
    expect(checklist).toContain('`/meetings/create`');
    expect(checklist).toContain('`/meetings/upload`');
    expect(checklist).toContain('`/meetings/:id`');
    expect(checklist).toContain('`/projects/:id`');
    expect(checklist).toContain('`/help-center`');
  });

  test('documents local contracts and before-after S1/S2 delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/shared/hooks/** + src/shared/utils/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-114/115` baseline)');
    expect(checklist).toContain('После (`TASK-116`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('matchMedia');
    expect(checklist).toContain('i18n/localStorage');
  });
});
