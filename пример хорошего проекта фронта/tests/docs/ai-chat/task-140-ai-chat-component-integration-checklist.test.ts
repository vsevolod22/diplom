import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/ai-chat/ai-chat-component-integration-checklist.md');

const requiredScenarios = ['AICOMP-I1', 'AICOMP-I2', 'AICOMP-I3', 'AICOMP-I4', 'AICOMP-I5', 'AICOMP-I6'];
const requiredInvariants = ['AICOMP-C1', 'AICOMP-C2', 'AICOMP-C3', 'AICOMP-C4', 'AICOMP-C5', 'AICOMP-C6'];
const requiredEvidenceTests = [
  'tests/features/ai-chat/task-138-ai-chat-component-boundary.test.ts',
  'tests/features/ai-chat/task-139-ai-chat-component-internal-decomposition.test.ts',
  'tests/features/ai-chat/task-140-ai-chat-component-integration-contract.test.ts',
];

describe('TASK-140 ai-chat component integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all S3 integration scenarios and key route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings/:id`');
    expect(checklist).toContain('`/projects/:projectId`');
  });

  test('documents ai-chat local contracts and before-after S3 delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/features/ai-chat/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Company-aligned ownership summary (`TASK-251`…`TASK-265`)');
    expect(checklist).toContain('`AskAiWidget` stays a feature container');
    expect(checklist).toContain('Feature-local `Zustand` is present only for shared thread/session flow state');
    expect(checklist).toContain('local ai-chat adapter/port layers stay deleted');
    expect(checklist).toContain('Mixed `ui/model/**` owner-layer stays deleted');
    expect(checklist).toContain('This track keeps `Zustand` bounded to shared client-only flow/session state');
    expect(checklist).toContain('## Дельта сценариев (до/после company-aligned refactor)');
    expect(checklist).toContain('До (pre-`TASK-251` baseline)');
    expect(checklist).toContain('После (`TASK-251`…`TASK-265`)');
  });

  test('contains evidence list and residual risks for follow-up validation', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Long assistant streaming sessions');
    expect(checklist).toContain('Multi-tab localStorage thread-state races');
  });
});
