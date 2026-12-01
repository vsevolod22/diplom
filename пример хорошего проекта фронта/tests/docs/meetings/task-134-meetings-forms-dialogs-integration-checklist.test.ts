import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(
  repoRoot,
  'docs/meetings/meetings-forms-dialogs-integration-checklist.md',
);

const requiredScenarios = ['MFDLG-I1', 'MFDLG-I2', 'MFDLG-I3', 'MFDLG-I4', 'MFDLG-I5', 'MFDLG-I6'];
const requiredInvariants = ['MFDLG-C1', 'MFDLG-C2', 'MFDLG-C3', 'MFDLG-C4', 'MFDLG-C5', 'MFDLG-C6'];
const requiredEvidenceTests = [
  'tests/features/meetings/task-132-meetings-forms-dialogs-boundary.test.ts',
  'tests/features/meetings/task-133-meetings-forms-dialogs-internal-decomposition.test.ts',
  'tests/features/meetings/task-134-meetings-forms-dialogs-integration-contract.test.ts',
];

describe('TASK-134 meetings forms/dialogs integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key meetings forms/dialogs scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings/create`');
    expect(checklist).toContain('`/meetings/upload`');
    expect(checklist).toContain('`/meetings/:id`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/features/meetings/form/**` + `src/features/meetings/members/**`)',
    );
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-132/133` baseline)');
    expect(checklist).toContain('После (`TASK-134`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Asynchronous query timing differences');
    expect(checklist).toContain('Very large participant datasets');
  });
});
