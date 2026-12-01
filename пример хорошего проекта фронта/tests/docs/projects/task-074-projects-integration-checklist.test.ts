import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/projects/projects-integration-checklist.md');

const requiredScenarios = ['PROJ-I1', 'PROJ-I2', 'PROJ-I3', 'PROJ-I4', 'PROJ-I5', 'PROJ-I6'];
const requiredInvariants = ['PROJ-C1', 'PROJ-C2', 'PROJ-C3', 'PROJ-C4', 'PROJ-C5', 'PROJ-C6'];
const requiredEvidenceTests = [
  'tests/features/projects/task-072-projects-boundary.test.ts',
  'tests/features/projects/task-073-projects-internal-decomposition.test.ts',
  'tests/pages/dashboard/projects/task-074-projects-integration-contract.test.ts',
];

describe('TASK-074 projects integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key projects integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/projects`');
    expect(checklist).toContain('`/projects/:projectId`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/features/projects/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-072/073` baseline)');
    expect(checklist).toContain('После (`TASK-074`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Mobile-specific visibility toggling');
    expect(checklist).toContain('Backend timing and partial API failures');
  });
});
