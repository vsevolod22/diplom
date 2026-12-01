import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/company/company-component-integration-checklist.md');

const requiredScenarios = [
  'COMPCOMP-I1',
  'COMPCOMP-I2',
  'COMPCOMP-I3',
  'COMPCOMP-I4',
  'COMPCOMP-I5',
  'COMPCOMP-I6',
];
const requiredInvariants = [
  'COMPCOMP-C1',
  'COMPCOMP-C2',
  'COMPCOMP-C3',
  'COMPCOMP-C4',
  'COMPCOMP-C5',
  'COMPCOMP-C6',
];
const requiredEvidenceTests = [
  'tests/features/company/task-147-company-component-boundary.test.ts',
  'tests/features/company/task-148-company-component-internal-decomposition.test.ts',
  'tests/features/company/task-149-company-component-integration-contract.test.ts',
];

describe('TASK-149 company component integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all S3 integration scenarios and key company route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/company`');
  });

  test('documents local contracts and before-after S3 delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/features/company/**` + `src/pages/dashboard/company/**`)',
    );
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-147/148` baseline)');
    expect(checklist).toContain('После (`TASK-149`)');
  });

  test('contains evidence list and residual risks for follow-up validation', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Concurrent member mutations from multiple tabs');
    expect(checklist).toContain('Role/permission edge cases');
  });
});
