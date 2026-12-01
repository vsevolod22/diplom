import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

type TaskItem = {
  id: string;
  status: string;
  dependencies: string[];
};

type FreezeEntry = {
  filePath: string;
  featureDomain: string;
  loc: number;
  violationCodes: string;
  owner: string;
  eta: string;
};

type MatrixEntry = {
  filePath: string;
  featureDomain: string;
  freezeViolationCodes: string;
  coverageStatus: 'refactored' | 'not-applicable' | 'exception';
};

const repoRoot = path.resolve(__dirname, '../..');
const tasksPath = path.resolve(repoRoot, 'docs/tasks/tasks.json');
const checklistPath = path.resolve(repoRoot, 'docs/ui/regression-checklist.md');
const freezeListPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-ui-quality-freeze-list.tsv');
const matrixPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-feature-ui-coverage-matrix.tsv');
const reportPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-finalization-report.md');

const buildRangeTaskIds = (start: number, end: number): string[] => {
  const ids: string[] = [];

  for (let value = start; value <= end; value += 1) {
    ids.push(`TASK-${String(value).padStart(3, '0')}`);
  }

  return ids;
};

const parseFreezeList = (raw: string): FreezeEntry[] => {
  const lines = raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  expect(lines[0]).toBe('path\tfeature_domain\tloc\tviolation_codes\towner\teta\tjustification');

  return lines.slice(1).map((line) => {
    const columns = line.split('\t');
    expect(columns).toHaveLength(7);

    const [filePath, featureDomain, locRaw, violationCodes, owner, eta] = columns;
    const loc = Number(locRaw);

    expect(Number.isInteger(loc)).toBe(true);
    expect(loc).toBeGreaterThan(0);
    expect(owner.trim().length).toBeGreaterThan(0);
    expect(eta).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(violationCodes.trim().length).toBeGreaterThan(0);

    return {
      filePath,
      featureDomain,
      loc,
      violationCodes,
      owner,
      eta,
    };
  });
};

const parseMatrix = (raw: string): MatrixEntry[] => {
  const lines = raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  expect(lines[0]).toBe(
    'path\tfeature_domain\tbaseline_loc\tbaseline_has_inline_types_or_props\tbaseline_decomposition_candidate\tbaseline_candidate_reason\tcurrent_loc\tcurrent_has_inline_types_or_props\tcurrent_decomposition_candidate\tcurrent_candidate_reason\tfreeze_violation_codes\tcoverage_status\tstatus_rationale',
  );

  return lines.slice(1).map((line) => {
    const columns = line.split('\t');
    expect(columns).toHaveLength(13);

    const [filePath, featureDomain, , , , , , , , , freezeViolationCodes, coverageStatusRaw] = columns;
    const coverageStatus = coverageStatusRaw as MatrixEntry['coverageStatus'];

    expect(coverageStatus === 'refactored' || coverageStatus === 'not-applicable' || coverageStatus === 'exception').toBe(true);

    return {
      filePath,
      featureDomain,
      freezeViolationCodes,
      coverageStatus,
    };
  });
};

describe('TASK-201 Wave E release-readiness gate', () => {
  const tasksJson = JSON.parse(fs.readFileSync(tasksPath, 'utf8')) as { tasks: TaskItem[] };
  const taskMap = new Map(tasksJson.tasks.map((task) => [task.id, task]));
  const checklist = fs.readFileSync(checklistPath, 'utf8');
  const freezeEntries = parseFreezeList(fs.readFileSync(freezeListPath, 'utf8'));
  const matrixEntries = parseMatrix(fs.readFileSync(matrixPath, 'utf8'));
  const report = fs.readFileSync(reportPath, 'utf8');

  test('keeps Wave E dependency and completion chain valid for finalization', () => {
    const requiredDoneTaskIds = buildRangeTaskIds(187, 200);
    requiredDoneTaskIds.forEach((taskId) => {
      expect(taskMap.get(taskId)?.status).toBe('done');
    });

    const task201 = tasksJson.tasks.find((task) => task.id === 'TASK-201' && task.dependencies.includes('TASK-200'));
    expect(task201).toBeDefined();
    expect(task201?.dependencies).toContain('TASK-200');
    expect(taskMap.get('TASK-200')?.status).toBe('done');
    expect(task201?.status === 'pending' || task201?.status === 'done').toBe(true);

    const pendingWaveETaskIds = tasksJson.tasks
      .filter((task) => task.status === 'pending' && /^TASK-(18[7-9]|19\\d|200|201)$/.test(task.id))
      .map((task) => task.id);
    expect(pendingWaveETaskIds).toEqual([]);
  });

  test('validates checklist and infrastructure audit invariants used by Wave E closure', () => {
    const requiredArtifacts = [
      'docs/ui/regression-checklist.md',
      'docs/tech-debt/wave-e-ui-quality-audit.md',
      'docs/tech-debt/wave-e-ui-quality-freeze-list.tsv',
      'docs/tech-debt/wave-e-frozen-layout-regression-checklist.md',
      'docs/tech-debt/wave-e-feature-ui-coverage-final-report.md',
      'docs/tech-debt/wave-e-feature-ui-coverage-matrix.tsv',
      'docs/tech-debt/wave-e-finalization-report.md',
      'tests/infrastructure/task-198-wave-e-ui-quality-audit.test.ts',
      'tests/infrastructure/task-199-wave-e-frozen-layout-regression-checklist.test.ts',
      'tests/infrastructure/task-200-wave-e-feature-ui-coverage-final-report.test.ts',
      'tests/infrastructure/task-201-wave-e-release-readiness.test.ts',
      'tests/docs/tech-debt/task-201-wave-e-finalization-report.test.ts',
    ];

    requiredArtifacts.forEach((artifactPath) => {
      expect(fs.existsSync(path.resolve(repoRoot, artifactPath))).toBe(true);
    });

    const exceptionEntries = matrixEntries.filter((entry) => entry.coverageStatus === 'exception');
    expect(exceptionEntries).toHaveLength(freezeEntries.length);

    const freezePaths = new Set(freezeEntries.map((entry) => entry.filePath));
    const exceptionPaths = new Set(exceptionEntries.map((entry) => entry.filePath));
    expect(exceptionPaths).toEqual(freezePaths);

    matrixEntries.forEach((entry) => {
      if (entry.coverageStatus === 'exception') {
        expect(entry.freezeViolationCodes).not.toBe('-');
      } else {
        expect(entry.freezeViolationCodes).toBe('-');
      }
    });

    expect(checklist).toContain('## Волна E Feature Stack Coverage (TASK-199)');

    const checklistScenarioIds = [
      'AUTH-01',
      'AUTH-02',
      'DASH-01',
      'PROJ-01',
      'PROJ-02',
      'COMP-01',
      'MEET-01',
      'MEET-02',
      'MEET-03',
      'AI-01',
      'AI-02',
      'NOTIF-01',
      'HELP-01',
    ];

    checklistScenarioIds.forEach((scenarioId) => {
      expect(checklist).toContain(scenarioId);
    });
  });

  test('keeps TASK-201 report wired to release-readiness commands', () => {
    expect(report).toContain('## Команды воспроизведения');
    expect(report).toContain('`pnpm run build`');
    expect(report).toContain('`pnpm exec tsc --noEmit`');
    expect(report).toContain('`pnpm exec jest`');
    expect(report).toContain('## Чек-лист готовности к релизу');
    expect(report).toContain('## Бэклог последующих работ (Exceptions With Owner/ETA)');
  });
});
