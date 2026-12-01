import fs from 'node:fs';
import path from 'node:path';

type TaskItem = {
  id: string;
  description: string;
  status: string;
  dependencies: string[];
};

type MatrixRow = {
  stack: string;
  s1: string;
  s2: string;
  s3: string;
  checklistArtifact: string;
  testArtifact: string;
};

const repoRoot = path.resolve(__dirname, '../..');
const tasksPath = path.resolve(repoRoot, 'docs/tasks/tasks.json');
const progressPath = path.resolve(repoRoot, 'docs/progress.md');
const reportPath = path.resolve(repoRoot, 'docs/tech-debt/wave-d-scenario-report.md');

const scenarioDescriptionPattern = /^(.*?)\s*—\s*Сценарий\s*([123])\/3/;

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

      const normalizedStack = columns[0].replace(/^Волна /, 'Wave ');

      return {
        stack: normalizedStack,
        s1: columns[1],
        s2: columns[2],
        s3: columns[3],
        checklistArtifact: columns[4],
        testArtifact: columns[5],
      };
    });
};

const buildScenarioMap = (tasks: TaskItem[]): Map<string, { 1: TaskItem; 2: TaskItem; 3: TaskItem }> => {
  const result = new Map<string, { 1: TaskItem; 2: TaskItem; 3: TaskItem }>();

  tasks.forEach((task) => {
    const match = task.description.match(scenarioDescriptionPattern);
    if (!match) {
      return;
    }

    const stack = match[1].trim();
    const scenarioIndex = Number(match[2]) as 1 | 2 | 3;

    if (!result.has(stack)) {
      result.set(stack, {} as { 1: TaskItem; 2: TaskItem; 3: TaskItem });
    }

    const stackEntry = result.get(stack);
    if (!stackEntry) {
      return;
    }

    stackEntry[scenarioIndex] = task;
  });

  return result;
};

describe('TASK-184 Wave D scenario consistency audit', () => {
  const tasksJson = JSON.parse(fs.readFileSync(tasksPath, 'utf8')) as { tasks: TaskItem[] };
  const taskMap = new Map(tasksJson.tasks.map((task) => [task.id, task]));
  const scenarioMap = buildScenarioMap(tasksJson.tasks);
  const report = fs.readFileSync(reportPath, 'utf8');
  const progress = fs.readFileSync(progressPath, 'utf8');
  const matrixRows = parseMatrixRows(report);

  it('covers all scenario stacks from docs/tasks/tasks.json without overlap and with valid dependency chains', () => {
    expect(matrixRows).toHaveLength(scenarioMap.size);

    const reportStacks = new Set(matrixRows.map((row) => row.stack));
    const expectedStacks = new Set(Array.from(scenarioMap.keys()));
    expect(reportStacks).toEqual(expectedStacks);

    const scenarioTaskIdsInReport = matrixRows.flatMap((row) => [row.s1, row.s2, row.s3]);
    const uniqueScenarioTaskIdsInReport = new Set(scenarioTaskIdsInReport);

    expect(uniqueScenarioTaskIdsInReport.size).toBe(scenarioTaskIdsInReport.length);

    matrixRows.forEach((row) => {
      const stackEntry = scenarioMap.get(row.stack);
      expect(stackEntry).toBeDefined();
      if (!stackEntry) {
        return;
      }

      expect(row.s1).toBe(stackEntry[1].id);
      expect(row.s2).toBe(stackEntry[2].id);
      expect(row.s3).toBe(stackEntry[3].id);

      const s1 = taskMap.get(row.s1);
      const s2 = taskMap.get(row.s2);
      const s3 = taskMap.get(row.s3);

      expect(s1?.status).toBe('done');
      expect(s2?.status).toBe('done');
      expect(s3?.status).toBe('done');

      expect(s2?.dependencies).toContain(row.s1);
      expect(s3?.dependencies).toContain(row.s2);
    });
  });

  it('ensures matrix artifact links point to existing docs/tests files', () => {
    matrixRows.forEach((row) => {
      expect(fs.existsSync(path.resolve(repoRoot, row.checklistArtifact))).toBe(true);
      expect(fs.existsSync(path.resolve(repoRoot, row.testArtifact))).toBe(true);
    });
  });

  it('checks progress consistency for matrix tasks and allows only documented legacy gap', () => {
    const missingProgressTaskIds = Array.from(new Set(matrixRows.flatMap((row) => [row.s1, row.s2, row.s3]))).filter(
      (taskId) => !progress.includes(`${taskId} (done)`),
    );

    const allowedMissingTaskIds = new Set(['TASK-101']);

    const hasUnexpectedMissingTask = missingProgressTaskIds.some((taskId) => !allowedMissingTaskIds.has(taskId));
    expect(hasUnexpectedMissingTask).toBe(false);

    if (missingProgressTaskIds.length > 0) {
      expect(report).toContain('`PRG-184-1`');

      missingProgressTaskIds.forEach((taskId) => {
        expect(report).toContain(`\`${taskId}\``);
      });
    }
  });
});
