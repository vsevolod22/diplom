import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(
  repoRoot,
  'docs/shared/media-player-stack-integration-checklist.md',
);

const requiredScenarios = [
  'MPSTACK-I1',
  'MPSTACK-I2',
  'MPSTACK-I3',
  'MPSTACK-I4',
  'MPSTACK-I5',
  'MPSTACK-I6',
];

const requiredInvariants = [
  'MPSTACK-C1',
  'MPSTACK-C2',
  'MPSTACK-C3',
  'MPSTACK-C4',
  'MPSTACK-C5',
  'MPSTACK-C6',
];

const requiredEvidenceTests = [
  'tests/shared/ui/task-171-media-player-stack-boundary.test.ts',
  'tests/shared/ui/task-172-media-player-stack-internal-decomposition.test.ts',
  'tests/shared/ui/task-173-media-player-stack-integration-contract.test.ts',
  'tests/docs/shared/task-173-media-player-stack-integration-checklist.test.ts',
];

describe('TASK-173 media-player stack integration checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains all S3 integration scenarios and route/surface coverage', () => {
    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`### ${scenarioId}`);
    });

    expect(checklist).toContain('`/meetings/:id`');
    expect(checklist).toContain('`src/pages/dashboard/meeting/view/**`');
    expect(checklist).toContain('audio and video playback');
  });

  test('documents local contracts/invariants and before-after S3 delta', () => {
    expect(checklist).toContain(
      '## Локальные контракты и инварианты (`src/shared/ui/MediaPlayer/**`)',
    );

    requiredInvariants.forEach((invariantId) => {
      expect(checklist).toContain(`- \`${invariantId}\``);
    });

    expect(checklist).toContain('## Дельта сценариев (до/после S1+S2)');
    expect(checklist).toContain('До (`TASK-171/172` baseline)');
    expect(checklist).toContain('После (`TASK-173`)');
  });

  test('contains evidence list and residual risks for follow-up validation', () => {
    expect(checklist).toContain('## Доказательная база (автотесты)');

    requiredEvidenceTests.forEach((testPath) => {
      expect(checklist).toContain(`- \`${testPath}\``);
    });

    expect(checklist).toContain('## Остаточные риски');
    expect(checklist).toContain('autoplay/fullscreen/PiP');
    expect(checklist).toContain('Keyboard/focus');
    expect(checklist).toContain('codec support');
  });
});
