import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/ai-chat/ai-chat-integration-checklist.md');

const requiredScenarios = ['AICHAT-I1', 'AICHAT-I2', 'AICHAT-I3', 'AICHAT-I4', 'AICHAT-I5', 'AICHAT-I6'];
const requiredInvariants = ['AICHAT-C1', 'AICHAT-C2', 'AICHAT-C3', 'AICHAT-C4', 'AICHAT-C5', 'AICHAT-C6'];
const requiredEvidenceTests = [
  'tests/features/ai-chat/task-081-ai-chat-boundary.test.ts',
  'tests/features/ai-chat/model/modules/chat-thread-flow.test.ts',
  'tests/pages/dashboard/task-083-ai-chat-integration-contract.test.ts',
];

describe('TASK-083 ai-chat integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all key ai-chat integration scenarios and route coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings/:id`');
    expect(checklist).toContain('`/projects/:projectId`');
  });

  test('documents local contracts/invariants and before-after delta', () => {
    expect(checklist).toContain('## Локальные контракты и инварианты (`src/features/ai-chat/**`)');
    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Company-aligned ownership summary (`TASK-251`…`TASK-265`)');
    expect(checklist).toContain('`TanStack Query + generated Kubb`');
    expect(checklist).toContain('Feature-local `Zustand` owns only shared client flow/session state');
    expect(checklist).toContain('local `auth-boundary.ts` is removed');
    expect(checklist).toContain('Mixed `ui/model/**` owner-layer stays deleted');
    expect(checklist).toContain('This hardening track keeps `Zustand` bounded to client-only flow/session state');
    expect(checklist).toContain('## Дельта сценариев (до/после company-aligned refactor)');
    expect(checklist).toContain('До (pre-`TASK-251` baseline)');
    expect(checklist).toContain('После (`TASK-251`…`TASK-265`)');
  });

  test('contains automated evidence list and residual risks', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');
    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('Manual browser E2E');
    expect(checklist).toContain('Multi-tab concurrency');
    expect(checklist).toContain('Real backend latency/retry jitter');
  });
});
