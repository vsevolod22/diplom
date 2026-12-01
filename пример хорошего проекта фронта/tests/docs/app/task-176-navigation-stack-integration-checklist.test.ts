import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/app/navigation-stack-integration-checklist.md');

const requiredScenarios = [
  'NAVSTACK-I1',
  'NAVSTACK-I2',
  'NAVSTACK-I3',
  'NAVSTACK-I4',
  'NAVSTACK-I5',
  'NAVSTACK-I6',
];

const requiredInvariants = [
  'NAVSTACK-C1',
  'NAVSTACK-C2',
  'NAVSTACK-C3',
  'NAVSTACK-C4',
  'NAVSTACK-C5',
  'NAVSTACK-C6',
];

const requiredEvidenceTests = [
  'tests/app/providers/layout/task-174-navigation-stack-boundary.test.ts',
  'tests/app/providers/layout/task-175-navigation-stack-internal-decomposition.test.ts',
  'tests/app/providers/layout/task-176-navigation-stack-integration-contract.test.ts',
  'tests/docs/app/task-176-navigation-stack-integration-checklist.test.ts',
];

describe('TASK-176 navigation stack integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all navigation-stack integration scenarios and key route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/`');
    expect(checklist).toContain('`/projects`');
    expect(checklist).toContain('`/meetings`');
    expect(checklist).toContain('`/company`');
    expect(checklist).toContain('`/settings`');
    expect(checklist).toContain('`/help-center`');
  });

  test('documents local contracts/invariants and before-after S3 delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/app/providers/layout/**`)',
    );

    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-174/175` baseline)');
    expect(checklist).toContain('После (`TASK-176`)');
  });

  test('contains automated evidence and residual risks for follow-up validation', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');

    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('responsive sidebar behavior');
    expect(checklist).toContain('Localization');
    expect(checklist).toContain('backend latency');
  });
});
