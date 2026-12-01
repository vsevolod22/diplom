import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/notifications/notifications-integration-checklist.md');

const requiredScenarios = ['NOTIF-I1', 'NOTIF-I2', 'NOTIF-I3', 'NOTIF-I4', 'NOTIF-I5', 'NOTIF-I6'];
const requiredInvariants = ['NOTIF-C1', 'NOTIF-C2', 'NOTIF-C3', 'NOTIF-C4', 'NOTIF-C5', 'NOTIF-C6'];
const requiredEvidenceTests = [
  'tests/features/notifications/task-084-notifications-boundary.test.ts',
  'tests/features/notifications/task-085-notifications-internal-decomposition.test.ts',
  'tests/app/providers/layout/task-086-notifications-integration-contract.test.ts',
];

describe('TASK-086 notifications integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key notifications integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings`');
    expect(checklist).toContain('`/projects`');
    expect(checklist).toContain('`/company`');
    expect(checklist).toContain('`/settings#notifications`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/features/notifications/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-084/085` baseline)');
    expect(checklist).toContain('После (`TASK-086`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Multi-tab notification interaction');
    expect(checklist).toContain('Real backend/network instability');
  });
});
