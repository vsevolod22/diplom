import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(
  repoRoot,
  'docs/notifications/notifications-component-integration-checklist.md',
);

const requiredScenarios = [
  'NOTIFCOMP-I1',
  'NOTIFCOMP-I2',
  'NOTIFCOMP-I3',
  'NOTIFCOMP-I4',
  'NOTIFCOMP-I5',
  'NOTIFCOMP-I6',
];
const requiredInvariants = [
  'NOTIFCOMP-C1',
  'NOTIFCOMP-C2',
  'NOTIFCOMP-C3',
  'NOTIFCOMP-C4',
  'NOTIFCOMP-C5',
  'NOTIFCOMP-C6',
];
const requiredEvidenceTests = [
  'tests/features/notifications/task-141-notifications-component-boundary.test.ts',
  'tests/features/notifications/task-142-notifications-component-internal-decomposition.test.ts',
  'tests/features/notifications/task-143-notifications-component-integration-contract.test.ts',
];

describe('TASK-143 notifications component integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all S3 integration scenarios and key dashboard route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings`');
    expect(checklist).toContain('`/projects`');
    expect(checklist).toContain('`/company`');
    expect(checklist).toContain('`/settings#notifications`');
  });

  test('documents local contracts and before-after S3 delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/features/notifications/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-141/142` baseline)');
    expect(checklist).toContain('После (`TASK-143`)');
  });

  test('contains evidence list and residual risks for follow-up validation', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('High-frequency notification streams');
    expect(checklist).toContain('Route transitions during async notification actions');
  });
});
