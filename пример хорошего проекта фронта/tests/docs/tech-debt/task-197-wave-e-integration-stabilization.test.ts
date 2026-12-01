import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const reportPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-integration-stabilization.md');

type MatrixRow = {
  stack: string;
  waveTasks: string;
  contractArtifacts: string;
  checklistArtifacts: string;
  regressionLink: string;
};

const REQUIRED_STACKS = [
  'auth',
  'dashboard',
  'projects',
  'company',
  'participants',
  'meetings/forms-dialogs',
  'meetings/realtime (chat+recording+comments)',
  'ai-chat',
  'notifications',
  'integrations',
  'share',
  'upload-meeting',
  'help-center',
];

const REQUIRED_TASK_005_SCENARIOS = [
  'AUTH-01',
  'AUTH-02',
  'MEET-01',
  'MEET-02',
  'MEET-03',
  'PROJ-01',
  'PROJ-02',
  'COMP-01',
  'AI-01',
  'AI-02',
];

const parseMatrixRows = (markdown: string): MatrixRow[] =>
  markdown
    .split('\n')
    .filter((line) => line.startsWith('| `'))
    .map((line) => {
      const columns = line
        .split('|')
        .map((value) => value.trim())
        .filter((value) => value.length > 0)
        .map((value) => value.replace(/^`|`$/g, ''));

      expect(columns).toHaveLength(5);

      return {
        stack: columns[0],
        waveTasks: columns[1],
        contractArtifacts: columns[2],
        checklistArtifacts: columns[3],
        regressionLink: columns[4],
      };
    });

describe('TASK-197 Wave E integration stabilization report', () => {
  let report = '';

  beforeAll(() => {
    report = fs.readFileSync(reportPath, 'utf8');
  });

  test('contains required sections and reproducible commands', () => {
    expect(report).toContain('# Волна E UI Integration Stabilization');
    expect(report).toContain('## Команды воспроизведения');
    expect(report).toContain('## Волна E Integration Matrix');
    expect(report).toContain('## Regression Checklist Cross-Check (`TASK-005`)');
    expect(report).toContain('## Сводка верификации');

    expect(report).toContain(
      '`pnpm exec jest tests/features/auth tests/features/dashboard tests/features/projects tests/features/company tests/features/participants tests/features/meetings tests/features/ai-chat tests/features/notifications tests/features/integrations tests/features/share tests/features/upload-meeting tests/features/help-center --runInBand`',
    );
    expect(report).toContain('`pnpm exec jest tests/infrastructure/task-197-wave-e-integration-stabilization.test.ts --runInBand`');
    expect(report).toContain('`pnpm exec jest tests/docs/tech-debt/task-197-wave-e-integration-stabilization.test.ts --runInBand`');
    expect(report).toContain('`pnpm exec tsc --noEmit`');
    expect(report).toContain('`pnpm exec jest`');
  });

  test('keeps matrix rows for all Wave E stacks with contract/checklist artifacts', () => {
    const rows = parseMatrixRows(report);
    const uniqueStacks = new Set(rows.map((row) => row.stack));

    expect(rows).toHaveLength(REQUIRED_STACKS.length);
    expect(uniqueStacks.size).toBe(REQUIRED_STACKS.length);

    REQUIRED_STACKS.forEach((stack) => {
      expect(uniqueStacks.has(stack)).toBe(true);
    });

    rows.forEach((row) => {
      expect(row.waveTasks).toMatch(/TASK-\d{3}/);
      expect(row.contractArtifacts).toContain('tests/');
      expect(row.contractArtifacts).toContain('.test.ts');
      expect(row.checklistArtifacts).toContain('docs/');
      expect(row.checklistArtifacts).toContain('.md');
    });

    const meetingsRealtimeRow = rows.find((row) => row.stack === 'meetings/realtime (chat+recording+comments)');
    expect(meetingsRealtimeRow).toBeDefined();
    expect(meetingsRealtimeRow?.contractArtifacts).toContain('task-131-meetings-chat-integration-contract');
    expect(meetingsRealtimeRow?.contractArtifacts).toContain('task-125-meetings-recording-integration-contract');
  });

  test('documents TASK-005 direct and indirect scenario alignment', () => {
    expect(report).toContain('`docs/ui/regression-checklist.md`');
    expect(report).toContain('indirect (feature checklist only)');
    expect(report).toContain('dashboard routes (`MEET-01`, `PROJ-01`, `COMP-01`)');

    REQUIRED_TASK_005_SCENARIOS.forEach((scenarioId) => {
      expect(report).toContain(`\`${scenarioId}\``);
    });
  });
});
