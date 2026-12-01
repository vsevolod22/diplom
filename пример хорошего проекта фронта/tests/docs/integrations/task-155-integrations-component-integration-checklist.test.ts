import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/integrations/integrations-component-integration-checklist.md');

const requiredScenarios = [
  'INTEGCOMP-I1',
  'INTEGCOMP-I2',
  'INTEGCOMP-I3',
  'INTEGCOMP-I4',
  'INTEGCOMP-I5',
  'INTEGCOMP-I6',
];
const requiredInvariants = [
  'INTEGCOMP-C1',
  'INTEGCOMP-C2',
  'INTEGCOMP-C3',
  'INTEGCOMP-C4',
  'INTEGCOMP-C5',
  'INTEGCOMP-C6',
];
const requiredEvidenceTests = [
  'tests/features/integrations/task-153-integrations-component-boundary.test.ts',
  'tests/features/integrations/task-154-integrations-component-internal-decomposition.test.ts',
  'tests/features/integrations/task-155-integrations-component-integration-contract.test.ts',
];

describe('TASK-155 integrations component integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all S3 integration scenarios and key route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/projects`');
    expect(checklist).toContain('`/projects/:projectId`');
    expect(checklist).toContain('`/meetings`');
    expect(checklist).toContain('`/main`');
  });

  test('documents local contracts and before-after S3 delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/features/integrations/**` + integrations entrypoints in projects)',
    );
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-153/154` baseline)');
    expect(checklist).toContain('После (`TASK-155`)');
  });

  test('contains evidence list and residual risks for follow-up validation', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Provider-specific backend payload variations');
    expect(checklist).toContain('Concurrent save/delete/refetch actions');
  });
});
