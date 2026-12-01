import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/help-center/help-center-stack-integration-checklist.md');

const requiredScenarios = [
  'HELPSTACK-I1',
  'HELPSTACK-I2',
  'HELPSTACK-I3',
  'HELPSTACK-I4',
  'HELPSTACK-I5',
  'HELPSTACK-I6',
];

const requiredInvariants = [
  'HELPSTACK-C1',
  'HELPSTACK-C2',
  'HELPSTACK-C3',
  'HELPSTACK-C4',
  'HELPSTACK-C5',
  'HELPSTACK-C6',
];

const requiredEvidenceTests = [
  'tests/features/help-center/task-165-help-center-stack-boundary.test.ts',
  'tests/features/help-center/task-166-help-center-stack-internal-decomposition.test.ts',
  'tests/features/help-center/task-167-help-center-stack-integration-contract.test.ts',
  'tests/features/help-center/task-196-help-center-ui-types-extraction.test.ts',
  'tests/features/help-center/task-241-help-center-execution-matrix.test.ts',
  'tests/features/help-center/task-242-help-center-flow-store.test.ts',
  'tests/features/help-center/task-246-help-center-form-boundary.test.ts',
  'tests/features/help-center/model/api/use-submit-support-request.test.ts',
];

describe('TASK-167 help-center stack integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all S3 integration scenarios and key route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/help-center`');
    expect(checklist).toContain('sidebar');
  });

  test('documents post-refactor contract layer, local invariants and delta', () => {
    expect(checklist).toContain('## Post-refactor contract layer (`TASK-249`)');
    expect(checklist).toContain('`Zustand flow ownership`');
    expect(checklist).toContain('`FAQ/view ownership`');
    expect(checklist).toContain('`RHF + Zod boundary`');
    expect(checklist).toContain('`Kubb submit boundary`');
    expect(checklist).toContain('`Public API`');

    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/features/help-center/**` + `src/pages/dashboard/help-center/**`)',
    );

    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта контрактов (до/после refactor-track)');
    expect(checklist).toContain('До (`pre TASK-241…248`)');
    expect(checklist).toContain('После (`TASK-249`)');
  });

  test('contains evidence list and residual risks for follow-up validation', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');

    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('/api/v1/ticket/');
    expect(checklist).toContain('Translation/content consistency');
  });
});
