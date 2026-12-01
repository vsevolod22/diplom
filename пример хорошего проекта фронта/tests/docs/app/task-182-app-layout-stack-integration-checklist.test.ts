import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/app/app-layout-stack-integration-checklist.md');

const requiredScenarios = [
  'APPLAYOUT-I1',
  'APPLAYOUT-I2',
  'APPLAYOUT-I3',
  'APPLAYOUT-I4',
  'APPLAYOUT-I5',
  'APPLAYOUT-I6',
];

const requiredInvariants = [
  'APPLAYOUT-C1',
  'APPLAYOUT-C2',
  'APPLAYOUT-C3',
  'APPLAYOUT-C4',
  'APPLAYOUT-C5',
  'APPLAYOUT-C6',
];

const requiredEvidenceTests = [
  'tests/app/providers/task-180-app-layout-stack-boundary.test.ts',
  'tests/app/providers/task-181-app-layout-stack-internal-decomposition.test.ts',
  'tests/app/providers/task-182-app-layout-stack-integration-contract.test.ts',
  'tests/docs/app/task-182-app-layout-stack-integration-checklist.test.ts',
];

describe('TASK-182 app/layout stack integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all app/layout integration scenarios and key routes', () => {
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

  test('documents local contracts and before-after S3 delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/app/providers/** + src/app/styles/**`)',
    );

    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-180/181` baseline)');
    expect(checklist).toContain('После (`TASK-182`)');
  });

  test('contains evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');

    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Theme switching');
    expect(checklist).toContain('localized labels');
  });
});
