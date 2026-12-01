import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/meetings/meetings-chat-integration-checklist.md');

const requiredScenarios = ['MCHAT-I1', 'MCHAT-I2', 'MCHAT-I3', 'MCHAT-I4', 'MCHAT-I5', 'MCHAT-I6'];
const requiredInvariants = ['MCHAT-C1', 'MCHAT-C2', 'MCHAT-C3', 'MCHAT-C4', 'MCHAT-C5', 'MCHAT-C6'];
const requiredEvidenceTests = [
  'tests/features/meetings/task-129-meetings-chat-boundary.test.ts',
  'tests/features/meetings/task-130-meetings-chat-internal-decomposition.test.ts',
  'tests/features/meetings/task-131-meetings-chat-integration-contract.test.ts',
];

describe('TASK-131 meetings chat integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key meetings chat integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings/:id`');
    expect(checklist).toContain('`/meetings/:id?targetCommentId=...&targetReplyToId=...`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/features/meetings/comments/** + chat hooks/ui`)',
    );
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-129/130` baseline)');
    expect(checklist).toContain('После (`TASK-131`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Unstable network conditions');
    expect(checklist).toContain('Large comment trees');
  });
});
