import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

type TaskItem = {
  id: string;
  description: string;
  status: string;
  dependencies: string[];
};

type ScenarioStackEntry = {
  1?: TaskItem;
  2?: TaskItem;
  3?: TaskItem;
};

const repoRoot = path.resolve(__dirname, '../..');
const tasksPath = path.resolve(repoRoot, 'docs/tasks/tasks.json');
const progressPath = path.resolve(repoRoot, 'docs/progress.md');
const rpdPath = path.resolve(repoRoot, 'docs/rpd.md');
const reportPath = path.resolve(repoRoot, 'docs/tech-debt/wave-d-final-report-v3.md');

const scenarioDescriptionPattern = /^(.*?)\s*—\s*Сценарий\s*([123])\/3/;

const buildRangeTaskIds = (start: number, end: number): string[] => {
  const ids: string[] = [];

  for (let value = start; value <= end; value += 1) {
    ids.push(`TASK-${String(value).padStart(3, '0')}`);
  }

  return ids;
};

const buildScenarioMap = (tasks: TaskItem[]): Map<string, ScenarioStackEntry> => {
  const result = new Map<string, ScenarioStackEntry>();

  tasks.forEach((task) => {
    const match = task.description.match(scenarioDescriptionPattern);
    if (!match) {
      return;
    }

    const stack = match[1].trim();
    const scenarioIndex = Number(match[2]) as 1 | 2 | 3;

    if (!result.has(stack)) {
      result.set(stack, {});
    }

    const stackEntry = result.get(stack);
    if (!stackEntry) {
      return;
    }

    stackEntry[scenarioIndex] = task;
  });

  return result;
};

describe('TASK-186 Wave D program readiness gate', () => {
  const tasksJson = JSON.parse(fs.readFileSync(tasksPath, 'utf8')) as { tasks: TaskItem[] };
  const taskMap = new Map(tasksJson.tasks.map((task) => [task.id, task]));
  const progress = fs.readFileSync(progressPath, 'utf8');
  const rpd = fs.readFileSync(rpdPath, 'utf8');
  const report = fs.readFileSync(reportPath, 'utf8');

  test('keeps prerequisite ranges done and allows only Wave E backlog as pending', () => {
    const requiredDoneRangeTaskIds = buildRangeTaskIds(51, 185);

    expect(requiredDoneRangeTaskIds.every((taskId) => taskMap.has(taskId))).toBe(true);

    requiredDoneRangeTaskIds.forEach((taskId) => {
      expect(taskMap.get(taskId)?.status).toBe('done');
    });

    const task186 = taskMap.get('TASK-186');
    expect(task186).toBeDefined();
    expect(task186?.dependencies).toContain('TASK-185');
    expect(taskMap.get('TASK-185')?.status).toBe('done');
    expect(task186?.status === 'pending' || task186?.status === 'done').toBe(true);

    const hasUnexpectedPendingInClosedRange = tasksJson.tasks.some((task) => {
      if (task.status !== 'pending') {
        return false;
      }

      const taskNumber = Number(task.id.replace('TASK-', ''));
      return Number.isFinite(taskNumber) && taskNumber <= 186;
    });

    expect(hasUnexpectedPendingInClosedRange).toBe(false);
  });

  test('satisfies per-stack DoD chain for all S1/S2/S3 scenario stacks', () => {
    const scenarioMap = buildScenarioMap(tasksJson.tasks);
    const allScenarioTasks = Array.from(scenarioMap.values()).flatMap((entry) => [entry[1], entry[2], entry[3]]);

    expect(scenarioMap.size).toBe(38);
    expect(allScenarioTasks).toHaveLength(114);

    allScenarioTasks.forEach((task) => {
      expect(task).toBeDefined();
      expect(task?.status).toBe('done');
      if (task) {
        expect(progress.includes(`${task.id} (done)`)).toBe(true);
      }
    });

    scenarioMap.forEach((entry) => {
      const s1 = entry[1];
      const s2 = entry[2];
      const s3 = entry[3];

      expect(s1).toBeDefined();
      expect(s2).toBeDefined();
      expect(s3).toBeDefined();

      if (!s1 || !s2 || !s3) {
        return;
      }

      expect(s2.dependencies).toContain(s1.id);
      expect(s3.dependencies).toContain(s2.id);
    });
  });

  test('keeps final artifacts and DoD/release references in place', () => {
    expect(rpd).toContain('## 7. Definition of Done');

    const requiredArtifacts = [
      'docs/tech-debt/wave-d-layer-boundary-checklist.md',
      'docs/tech-debt/wave-d-scenario-report.md',
      'docs/tech-debt/wave-d-src-coverage-registry.md',
      'docs/tech-debt/wave-d-src-coverage-registry.tsv',
      'docs/tech-debt/wave-d-final-report-v3.md',
      'tests/infrastructure/task-186-wave-d-program-readiness.test.ts',
      'tests/docs/tech-debt/task-186-wave-d-final-report-v3.test.ts',
    ];

    requiredArtifacts.forEach((artifactPath) => {
      expect(fs.existsSync(path.resolve(repoRoot, artifactPath))).toBe(true);
    });

    expect(report).toContain('## Чек-лист готовности к релизу');
    expect(report).toContain('`pnpm run build`');
    expect(report).toContain('`pnpm exec tsc --noEmit`');
    expect(report).toContain('`pnpm exec jest`');

    expect(progress).toContain('TASK-101 (done)');
  });
});
