import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/meetings/meetings-pages-integration-checklist.md');

const requiredScenarios = ['MPAGE-I1', 'MPAGE-I2', 'MPAGE-I3', 'MPAGE-I4', 'MPAGE-I5', 'MPAGE-I6'];
const requiredInvariants = ['MPAGE-C1', 'MPAGE-C2', 'MPAGE-C3', 'MPAGE-C4', 'MPAGE-C5', 'MPAGE-C6'];
const requiredEvidenceTests = [
  'tests/pages/dashboard/meeting/task-135-meetings-pages-boundary.test.ts',
  'tests/pages/dashboard/meeting/task-136-meetings-pages-internal-decomposition.test.ts',
  'tests/pages/dashboard/meeting/task-137-meetings-pages-integration-contract.test.ts',
];

describe('TASK-137 meetings pages integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key meetings pages integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings`');
    expect(checklist).toContain('`/meetings/create`');
    expect(checklist).toContain('`/meetings/upload`');
    expect(checklist).toContain('`/meetings/:id`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/pages/dashboard/meeting/**`)');
    expect(checklist).toContain('`@/features/meetings`');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-135/136` baseline)');
    expect(checklist).toContain('После (`TASK-137`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Slow backend responses');
    expect(checklist).toContain('Very large meeting payloads');
  });
});
