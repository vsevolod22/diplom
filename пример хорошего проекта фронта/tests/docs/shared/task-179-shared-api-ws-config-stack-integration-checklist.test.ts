import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(
  repoRoot,
  'docs/shared/shared-api-ws-config-stack-integration-checklist.md',
);

const requiredScenarios = [
  'WSCFG-I1',
  'WSCFG-I2',
  'WSCFG-I3',
  'WSCFG-I4',
  'WSCFG-I5',
  'WSCFG-I6',
];

const requiredInvariants = [
  'WSCFG-C1',
  'WSCFG-C2',
  'WSCFG-C3',
  'WSCFG-C4',
  'WSCFG-C5',
  'WSCFG-C6',
];

const requiredEvidenceTests = [
  'tests/shared/task-177-shared-api-ws-config-stack-boundary.test.ts',
  'tests/shared/task-178-shared-api-ws-config-stack-internal-decomposition.test.ts',
  'tests/shared/task-179-shared-api-ws-config-stack-integration-contract.test.ts',
  'tests/docs/shared/task-179-shared-api-ws-config-stack-integration-checklist.test.ts',
];

describe('TASK-179 shared API-WS config stack integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all S3 integration scenarios and key route/surface coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/ai-chat`');
    expect(checklist).toContain('`/meetings/:id`');
    expect(checklist).toContain('dashboard notifications');
    expect(checklist).toContain('`src/shared/api/ws/**`');
    expect(checklist).toContain('manual API runtime boundaries');
  });

  test('documents local contracts/invariants and before-after S3 delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/shared/api/ws/** + manual api runtime boundaries`)',
    );

    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-177/178` baseline)');
    expect(checklist).toContain('После (`TASK-179`)');
  });

  test('contains automated evidence and residual risks for follow-up validation', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');

    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('offline/online transitions');
    expect(checklist).toContain('backend/network jitter');
    expect(checklist).toContain('Regenerated API clients');
  });
});
