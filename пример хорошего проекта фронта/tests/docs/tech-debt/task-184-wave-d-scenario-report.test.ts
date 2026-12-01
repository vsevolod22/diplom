import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const reportPath = path.resolve(repoRoot, 'docs/tech-debt/wave-d-scenario-report.md');

type MatrixRow = {
  stack: string;
  s1: string;
  s2: string;
  s3: string;
  checklistArtifact: string;
  testArtifact: string;
};

const parseMatrixRows = (markdown: string): MatrixRow[] => {
  return markdown
    .split('\n')
    .filter((line) => line.startsWith('| `Волна '))
    .map((line) => {
      const columns = line
        .split('|')
        .map((value) => value.trim())
        .filter((value) => value.length > 0)
        .map((value) => value.replace(/^`|`$/g, ''));

      return {
        stack: columns[0],
        s1: columns[1],
        s2: columns[2],
        s3: columns[3],
        checklistArtifact: columns[4],
        testArtifact: columns[5],
      };
    });
};

describe('TASK-184 Wave D unified scenario report document', () => {
  let report = '';

  beforeAll(() => {
    report = fs.readFileSync(reportPath, 'utf8');
  });

  test('contains required report sections and repro commands', () => {
    expect(report).toContain('# Волна D Unified Scenario Report for `src/**`');
    expect(report).toContain('## Coverage Summary');
    expect(report).toContain('## Unified S1/S2/S3 Matrix');
    expect(report).toContain('## Delta: Before vs After');
    expect(report).toContain('## Consistency Check (`docs/tasks/tasks.json` + `docs/progress.md`)');
    expect(report).toContain('## Остаточные риски and Control Plan');
    expect(report).toContain('## Сводка верификации');

    expect(report).toContain('`pnpm exec jest tests/infrastructure/task-184-wave-d-scenario-consistency.test.ts --runInBand`');
    expect(report).toContain('`pnpm exec jest tests/docs/tech-debt/task-184-wave-d-scenario-report.test.ts --runInBand`');
    expect(report).toContain('`pnpm exec tsc --noEmit`');
    expect(report).toContain('`pnpm exec jest`');
  });

  test('contains full matrix rows for all planned stacks', () => {
    const rows = parseMatrixRows(report);

    expect(rows).toHaveLength(38);

    const uniqueStacks = new Set(rows.map((row) => row.stack));
    expect(uniqueStacks.size).toBe(rows.length);

    rows.forEach((row) => {
      expect(row.s1).toMatch(/^TASK-\d{3}$/);
      expect(row.s2).toMatch(/^TASK-\d{3}$/);
      expect(row.s3).toMatch(/^TASK-\d{3}$/);
      expect(row.checklistArtifact).toMatch(/^docs\/.+\.md$/);
      expect(row.testArtifact).toMatch(/^tests\/.+\.test\.(ts|cjs)$/);
    });

    expect(rows.some((row) => row.stack === 'Волна C/app/layout stack')).toBe(true);
    expect(rows.some((row) => row.stack === 'Волна C/shared API/WS config stack')).toBe(true);
    expect(rows.some((row) => row.stack === 'Волна A/help-center')).toBe(true);
  });

  test('contains only active residual risk plus closure note for former boundary debt', () => {
    expect(report).toContain('`TD-183-1`');
    expect(report).toContain('`TASK-232`');
    expect(report).not.toContain('`TD-183-2`');
    expect(report).not.toContain('`TD-183-3`');
    expect(report).toContain('`PRG-184-1`');
    expect(report).toContain('`TASK-101`');
    expect(report).toContain('2026-03-10');
  });
});
