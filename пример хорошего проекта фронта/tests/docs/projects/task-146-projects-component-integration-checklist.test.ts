import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/projects/projects-component-integration-checklist.md');

const requiredScenarios = [
  'PROJCOMP-I1',
  'PROJCOMP-I2',
  'PROJCOMP-I3',
  'PROJCOMP-I4',
  'PROJCOMP-I5',
  'PROJCOMP-I6',
];
const requiredInvariants = [
  'PROJCOMP-C1',
  'PROJCOMP-C2',
  'PROJCOMP-C3',
  'PROJCOMP-C4',
  'PROJCOMP-C5',
  'PROJCOMP-C6',
];
const requiredEvidenceTests = [
  'tests/features/projects/task-144-projects-component-boundary.test.ts',
  'tests/features/projects/task-145-projects-component-internal-decomposition.test.ts',
  'tests/features/projects/task-146-projects-component-integration-contract.test.ts',
];

describe('TASK-146 projects component integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all S3 integration scenarios and key projects route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/projects`');
    expect(checklist).toContain('`/projects/:projectId`');
  });

  test('documents local contracts and before-after S3 delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/features/projects/**` + `src/pages/dashboard/projects/**`)',
    );
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-144/145` baseline)');
    expect(checklist).toContain('После (`TASK-146`)');
  });

  test('contains evidence list and residual risks for follow-up validation', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Parallel async mutations in access flow');
    expect(checklist).toContain('Route transitions during pending create/delete flows');
  });
});
