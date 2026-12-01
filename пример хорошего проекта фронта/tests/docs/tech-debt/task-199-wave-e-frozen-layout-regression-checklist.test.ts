import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

type MatrixRow = {
  stack: string;
  waveTasks: string;
  scenarios: string;
  checklistArtifacts: string;
  contractTestArtifacts: string;
};

const repoRoot = path.resolve(__dirname, '../../../');
const reportPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-frozen-layout-regression-checklist.md');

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

const REQUIRED_SCENARIOS = [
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
  'DASH-01',
  'NOTIF-01',
  'HELP-01',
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
        scenarios: columns[2],
        checklistArtifacts: columns[3],
        contractTestArtifacts: columns[4],
      };
    });

describe('TASK-199 Wave E frozen-layout regression checklist report', () => {
  let report = '';

  beforeAll(() => {
    report = fs.readFileSync(reportPath, 'utf8');
  });

  test('contains required sections and reproducible commands', () => {
    expect(report).toContain('# Волна E Frozen-Layout Regression Checklist Refresh');
    expect(report).toContain('## Команды воспроизведения');
    expect(report).toContain('## Updated Checklist Artifact');
    expect(report).toContain('## Волна E Feature Stack Matrix');
    expect(report).toContain('## Link Validation Rules');
    expect(report).toContain('## Сводка верификации');

    expect(report).toContain(
      '`pnpm exec jest tests/infrastructure/task-199-wave-e-frozen-layout-regression-checklist.test.ts --runInBand`',
    );
    expect(report).toContain(
      '`pnpm exec jest tests/docs/tech-debt/task-199-wave-e-frozen-layout-regression-checklist.test.ts --runInBand`',
    );
    expect(report).toContain('`pnpm exec tsc --noEmit`');
    expect(report).toContain('`pnpm exec jest`');
  });

  test('keeps matrix rows for all Wave E stacks with checklist and contract artifacts', () => {
    const rows = parseMatrixRows(report);
    const uniqueStacks = new Set(rows.map((row) => row.stack));

    expect(rows).toHaveLength(REQUIRED_STACKS.length);
    expect(uniqueStacks.size).toBe(REQUIRED_STACKS.length);

    REQUIRED_STACKS.forEach((stack) => {
      expect(uniqueStacks.has(stack)).toBe(true);
    });

    rows.forEach((row) => {
      expect(row.waveTasks).toMatch(/TASK-\d{3}/);
      expect(row.scenarios).toMatch(/[A-Z]+-\d{2}/);
      expect(row.checklistArtifacts).toContain('docs/');
      expect(row.checklistArtifacts).toContain('integration-checklist');
      expect(row.contractTestArtifacts).toContain('tests/features/');
      expect(row.contractTestArtifacts).toContain('integration-contract');
    });
  });

  test('documents expanded scenario set and checklist artifact links', () => {
    expect(report).toContain('`docs/ui/regression-checklist.md`');
    expect(report).toContain('`tests/infrastructure/task-199-wave-e-frozen-layout-regression-checklist.test.ts`');
    expect(report).toContain('`tests/docs/tech-debt/task-199-wave-e-frozen-layout-regression-checklist.test.ts`');

    REQUIRED_SCENARIOS.forEach((scenarioId) => {
      expect(report).toContain(`\`${scenarioId}\``);
    });
  });
});
