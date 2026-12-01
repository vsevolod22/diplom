import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/meetings/meetings-recording-integration-checklist.md');

const requiredScenarios = ['MREC-I1', 'MREC-I2', 'MREC-I3', 'MREC-I4', 'MREC-I5', 'MREC-I6'];
const requiredInvariants = ['MREC-C1', 'MREC-C2', 'MREC-C3', 'MREC-C4', 'MREC-C5', 'MREC-C6'];
const requiredEvidenceTests = [
  'tests/features/meetings/task-123-meetings-recording-boundary.test.ts',
  'tests/features/meetings/task-124-meetings-recording-internal-decomposition.test.ts',
  'tests/features/meetings/task-125-meetings-recording-integration-contract.test.ts',
];

describe('TASK-125 meetings recording integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key meetings recording integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings`');
    expect(checklist).toContain('`/meetings/create`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/features/meetings/media/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-123/124` baseline)');
    expect(checklist).toContain('После (`TASK-125`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Unstable network conditions');
    expect(checklist).toContain('Long recording sessions');
  });
});
