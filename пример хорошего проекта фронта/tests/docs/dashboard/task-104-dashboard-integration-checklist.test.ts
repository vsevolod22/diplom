import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/dashboard/dashboard-integration-checklist.md');

const requiredScenarios = ['DASH-I1', 'DASH-I2', 'DASH-I3', 'DASH-I4', 'DASH-I5', 'DASH-I6'];
const requiredInvariants = ['DASH-C1', 'DASH-C2', 'DASH-C3', 'DASH-C4', 'DASH-C5', 'DASH-C6'];
const requiredEvidenceTests = [
  'tests/features/dashboard/task-102-dashboard-boundary.test.ts',
  'tests/features/dashboard/task-103-dashboard-internal-decomposition.test.ts',
  'tests/features/dashboard/task-104-dashboard-integration-contract.test.ts',
];

describe('TASK-104 dashboard integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key dashboard integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings/:id`');
    expect(checklist).toContain('`/projects/:projectId`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/features/dashboard/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-102/103` baseline)');
    expect(checklist).toContain('После (`TASK-104`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('lazy loading timing');
    expect(checklist).toContain('@/shared/ui/DashboardShell');
  });
});
