import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/dashboard/pages-dashboard-integration-checklist.md');

const requiredScenarios = [
  'PAGES-DASH-I1',
  'PAGES-DASH-I2',
  'PAGES-DASH-I3',
  'PAGES-DASH-I4',
  'PAGES-DASH-I5',
  'PAGES-DASH-I6',
];
const requiredInvariants = [
  'PAGES-DASH-C1',
  'PAGES-DASH-C2',
  'PAGES-DASH-C3',
  'PAGES-DASH-C4',
  'PAGES-DASH-C5',
  'PAGES-DASH-C6',
];
const requiredEvidenceTests = [
  'tests/pages/dashboard/task-105-dashboard-boundary.test.ts',
  'tests/pages/dashboard/task-106-dashboard-internal-decomposition.test.ts',
  'tests/pages/dashboard/task-107-pages-dashboard-integration-contract.test.ts',
];

describe('TASK-107 pages/dashboard integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key pages/dashboard scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings`');
    expect(checklist).toContain('`/projects/:projectId`');
    expect(checklist).toContain('`/company`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/pages/dashboard/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-105/106` baseline)');
    expect(checklist).toContain('После (`TASK-107`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Infinite-scroll behavior');
    expect(checklist).toContain('Future direct deep imports');
  });
});
