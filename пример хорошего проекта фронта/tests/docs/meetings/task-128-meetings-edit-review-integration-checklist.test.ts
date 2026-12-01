import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/meetings/meetings-edit-review-integration-checklist.md');

const requiredScenarios = ['MEDIT-I1', 'MEDIT-I2', 'MEDIT-I3', 'MEDIT-I4', 'MEDIT-I5', 'MEDIT-I6'];
const requiredInvariants = ['MEDIT-C1', 'MEDIT-C2', 'MEDIT-C3', 'MEDIT-C4', 'MEDIT-C5', 'MEDIT-C6'];
const requiredEvidenceTests = [
  'tests/features/meetings/task-126-meetings-edit-review-boundary.test.ts',
  'tests/features/meetings/task-127-meetings-edit-review-internal-decomposition.test.ts',
  'tests/features/meetings/task-128-meetings-edit-review-integration-contract.test.ts',
];

describe('TASK-128 meetings edit-review integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key meetings edit-review scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings/:id`');
    expect(checklist).toContain('`/meetings/create`');
    expect(checklist).toContain('`/meetings/upload`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/features/meetings/review/index.ts` -> edit-review runtime internals)',
    );
    expect(checklist).toContain('`src/features/meetings/review/index.ts`');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-126/127` baseline)');
    expect(checklist).toContain('После (`TASK-128`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Clipboard and selection APIs');
    expect(checklist).toContain('Very large transcripts/todo lists');
  });
});
