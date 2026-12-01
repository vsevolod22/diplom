import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/share/share-integration-checklist.md');

const requiredScenarios = ['SHARE-I1', 'SHARE-I2', 'SHARE-I3', 'SHARE-I4', 'SHARE-I5', 'SHARE-I6'];
const requiredInvariants = ['SHARE-C1', 'SHARE-C2', 'SHARE-C3', 'SHARE-C4', 'SHARE-C5', 'SHARE-C6'];
const requiredEvidenceTests = [
  'tests/features/share/task-093-share-boundary.test.ts',
  'tests/features/share/task-094-share-internal-decomposition.test.ts',
  'tests/features/share/task-095-share-integration-contract.test.ts',
];

describe('TASK-095 share integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key share integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings`');
    expect(checklist).toContain('`/meetings/:id`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/features/share/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-093/094` baseline)');
    expect(checklist).toContain('После (`TASK-095`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Browser-specific download behavior');
    expect(checklist).toContain('Backend share endpoint variations');
  });
});
