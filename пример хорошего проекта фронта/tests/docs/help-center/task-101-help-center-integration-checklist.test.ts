import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/help-center/help-center-integration-checklist.md');

const requiredScenarios = ['HELP-I1', 'HELP-I2', 'HELP-I3', 'HELP-I4', 'HELP-I5', 'HELP-I6'];
const requiredInvariants = ['HELP-C1', 'HELP-C2', 'HELP-C3', 'HELP-C4', 'HELP-C5', 'HELP-C6'];
const requiredEvidenceTests = [
  'tests/features/help-center/task-099-help-center-boundary.test.ts',
  'tests/features/help-center/task-100-help-center-internal-decomposition.test.ts',
  'tests/features/help-center/task-101-help-center-integration-contract.test.ts',
  'tests/features/help-center/task-241-help-center-execution-matrix.test.ts',
  'tests/features/help-center/task-242-help-center-flow-store.test.ts',
  'tests/features/help-center/task-246-help-center-form-boundary.test.ts',
  'tests/features/help-center/model/api/use-submit-support-request.test.ts',
];

describe('TASK-101 help-center integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key help-center integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/help-center`');
    expect(checklist).toContain('sidebar');
  });

  test('documents post-refactor contract layer, local invariants and delta', () => {
    expect(checklist).toContain('## Post-refactor contract layer (`TASK-249`)');
    expect(checklist).toContain('`Zustand`');
    expect(checklist).toContain('`RHF + Zod`');
    expect(checklist).toContain('`Kubb submit boundary`');
    expect(checklist).toContain('`Public API`');

    expect(checklist).toContain('## Локальные контракты и инварианты (`src/features/help-center/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта контрактов (до/после refactor-track)');
    expect(checklist).toContain('До (`pre TASK-241…248`)');
    expect(checklist).toContain('После (`TASK-249`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('/api/v1/ticket/');
    expect(checklist).toContain('Translation completeness');
  });
});
