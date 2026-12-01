import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/shared/shared-api-integration-checklist.md');

const requiredScenarios = ['SAP-I1', 'SAP-I2', 'SAP-I3', 'SAP-I4', 'SAP-I5', 'SAP-I6'];
const requiredInvariants = ['SAP-C1', 'SAP-C2', 'SAP-C3', 'SAP-C4', 'SAP-C5', 'SAP-C6'];
const requiredEvidenceTests = [
  'tests/shared/task-120-shared-api-boundary.test.ts',
  'tests/shared/task-121-shared-api-internal-decomposition.test.ts',
  'tests/shared/task-122-shared-api-integration-contract.test.ts',
  'tests/docs/shared/task-122-shared-api-integration-checklist.test.ts',
];

describe('TASK-122 shared api integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains key shared api integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/auth/login`');
    expect(checklist).toContain('`/settings`');
    expect(checklist).toContain('`/company`');
    expect(checklist).toContain('`/projects/:id`');
    expect(checklist).toContain('`/meetings/:id`');
  });

  test('documents local shared api contracts and S1/S2 -> S3 scenario delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/shared/api/** (manual only)`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-120/121` baseline)');
    expect(checklist).toContain('После (`TASK-122`)');
  });

  test('contains automated evidence and residual risks for manual verification', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('WebSocket reconnect behavior');
    expect(checklist).toContain('kubb/**');
  });
});
