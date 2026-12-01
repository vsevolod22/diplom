import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/meetings/meetings-integration-checklist.md');

const requiredScenarios = ['MEET-I1', 'MEET-I2', 'MEET-I3', 'MEET-I4', 'MEET-I5', 'MEET-I6'];
const requiredInvariants = ['MEET-C1', 'MEET-C2', 'MEET-C3', 'MEET-C4', 'MEET-C5', 'MEET-C6'];
const requiredEvidenceTests = [
  'tests/features/meetings/task-078-meetings-boundary.test.ts',
  'tests/features/meetings/modules/MeetingsCard/task-079-meetings-card-decomposition.test.ts',
  'tests/pages/dashboard/meeting/task-080-meetings-integration-contract.test.ts',
];

describe('TASK-080 meetings integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key meetings integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings`');
    expect(checklist).toContain('`/meetings/create`');
    expect(checklist).toContain('`/meetings/upload`');
    expect(checklist).toContain('`/meetings/:id`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`@/features/meetings` + owner-подмодули `src/features/meetings/**`)',
    );
    expect(checklist).toContain('`@/features/meetings`');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-078/079` baseline)');
    expect(checklist).toContain('После (`TASK-080`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Long-running upload + edit-review race conditions');
    expect(checklist).toContain('Large transcript/comment payload performance');
  });
});
