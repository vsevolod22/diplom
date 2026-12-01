import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/integrations/integrations-integration-checklist.md');

const requiredScenarios = ['INTEG-I1', 'INTEG-I2', 'INTEG-I3', 'INTEG-I4', 'INTEG-I5', 'INTEG-I6'];
const requiredInvariants = ['INTEG-C1', 'INTEG-C2', 'INTEG-C3', 'INTEG-C4', 'INTEG-C5', 'INTEG-C6'];
const requiredEvidenceTests = [
  'tests/features/integrations/task-087-integrations-boundary.test.ts',
  'tests/features/integrations/task-088-integrations-internal-decomposition.test.ts',
  'tests/pages/dashboard/projects/task-089-integrations-integration-contract.test.ts',
];

describe('TASK-089 integrations integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key integrations scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/projects`');
    expect(checklist).toContain('`/projects/:projectId`');
    expect(checklist).toContain('`/meetings`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/features/integrations/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-087/088` baseline)');
    expect(checklist).toContain('После (`TASK-089`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Provider-specific backend validation differences');
    expect(checklist).toContain('Real network instability');
  });
});
