import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/app/app-layer-integration-checklist.md');

const requiredScenarios = ['APP-I1', 'APP-I2', 'APP-I3', 'APP-I4', 'APP-I5', 'APP-I6'];
const requiredInvariants = ['APP-C1', 'APP-C2', 'APP-C3', 'APP-C4', 'APP-C5', 'APP-C6'];
const requiredEvidenceTests = [
  'tests/app/task-111-app-layer-boundary.test.ts',
  'tests/app/task-112-app-layer-internal-decomposition.test.ts',
  'tests/app/task-113-app-layer-integration-contract.test.ts',
];

describe('TASK-113 app layer integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains key app-layer integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/auth/login`');
    expect(checklist).toContain('`/settings`');
    expect(checklist).toContain('`/meetings`');
    expect(checklist).toContain('`/projects`');
    expect(checklist).toContain('`/company`');
    expect(checklist).toContain('`/help-center`');
  });

  test('documents local app contracts and before-after S1/S2 delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/app/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-111/112` baseline)');
    expect(checklist).toContain('После (`TASK-113`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Async refresh timing');
    expect(checklist).toContain('CompanyGuard');
  });
});
