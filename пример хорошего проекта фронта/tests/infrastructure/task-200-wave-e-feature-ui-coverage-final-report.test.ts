import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { describe, expect, test } from '@jest/globals';

type TaskItem = {
  id: string;
  status: string;
  dependencies: string[];
};

type RegistryEntry = {
  filePath: string;
  featureDomain: string;
  loc: number;
  hasInlineTypesOrProps: boolean;
  decompositionCandidate: boolean;
  candidateReason: string;
};

type FreezeEntry = {
  filePath: string;
  featureDomain: string;
  loc: number;
  violationCodes: string;
};

type MatrixEntry = {
  filePath: string;
  featureDomain: string;
  baselineLoc: string;
  baselineHasInlineTypesOrProps: string;
  baselineDecompositionCandidate: string;
  baselineCandidateReason: string;
  currentLoc: number;
  currentHasInlineTypesOrProps: string;
  currentDecompositionCandidate: string;
  currentCandidateReason: string;
  freezeViolationCodes: string;
  coverageStatus: 'refactored' | 'not-applicable' | 'exception';
  statusRationale: string;
};

const BASELINE_COMMIT = '5b95a119';
const BASELINE_REGISTRY_PATHS = [
  'docs/tech-debt/wave-e-feature-ui-coverage-registry.tsv',
  'docs/tech-debt/task-187-wave-e-feature-ui-coverage-registry.tsv',
];

const repoRoot = path.resolve(__dirname, '../..');
const tasksPath = path.resolve(repoRoot, 'docs/tasks/tasks.json');
const currentRegistryPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-feature-ui-coverage-registry.tsv');
const freezeListPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-ui-quality-freeze-list.tsv');
const matrixPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-feature-ui-coverage-matrix.tsv');
const featuresRoot = path.resolve(repoRoot, 'src/features');

const normalizePath = (targetPath: string): string => targetPath.split(path.sep).join('/');

const listFeatureTsxFiles = (directory: string): string[] => {
  const entries = fs.readdirSync(directory, { withFileTypes: true });

  return entries.flatMap((entry) => {
    const absolutePath = path.resolve(directory, entry.name);

    if (entry.isDirectory()) {
      return listFeatureTsxFiles(absolutePath);
    }

    if (absolutePath.endsWith('.tsx')) {
      return [normalizePath(path.relative(repoRoot, absolutePath))];
    }

    return [];
  });
};

const parseRegistry = (raw: string): RegistryEntry[] => {
  const lines = raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  expect(lines[0]).toBe('path\tfeature_domain\tloc\thas_inline_types_or_props\tdecomposition_candidate\tcandidate_reason');

  return lines.slice(1).map((line) => {
    const columns = line.split('\t');
    expect(columns).toHaveLength(6);

    const [filePath, featureDomain, locRaw, inlineRaw, candidateRaw, candidateReason] = columns;
    const loc = Number(locRaw);

    expect(Number.isInteger(loc)).toBe(true);
    expect(loc).toBeGreaterThan(0);
    expect(inlineRaw === 'yes' || inlineRaw === 'no').toBe(true);
    expect(candidateRaw === 'yes' || candidateRaw === 'no').toBe(true);

    return {
      filePath,
      featureDomain,
      loc,
      hasInlineTypesOrProps: inlineRaw === 'yes',
      decompositionCandidate: candidateRaw === 'yes',
      candidateReason,
    };
  });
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

    const [filePath, featureDomain, locRaw, violationCodes] = columns;
    const loc = Number(locRaw);

    expect(Number.isInteger(loc)).toBe(true);
    expect(loc).toBeGreaterThan(0);

    return {
      filePath,
      featureDomain,
      loc,
      violationCodes,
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

    const [
      filePath,
      featureDomain,
      baselineLoc,
      baselineHasInlineTypesOrProps,
      baselineDecompositionCandidate,
      baselineCandidateReason,
      currentLocRaw,
      currentHasInlineTypesOrProps,
      currentDecompositionCandidate,
      currentCandidateReason,
      freezeViolationCodes,
      coverageStatusRaw,
      statusRationale,
    ] = columns;

    expect(baselineHasInlineTypesOrProps === 'yes' || baselineHasInlineTypesOrProps === 'no' || baselineHasInlineTypesOrProps === '-').toBe(true);
    expect(currentHasInlineTypesOrProps === 'yes' || currentHasInlineTypesOrProps === 'no').toBe(true);
    expect(baselineDecompositionCandidate === 'yes' || baselineDecompositionCandidate === 'no').toBe(true);
    expect(currentDecompositionCandidate === 'yes' || currentDecompositionCandidate === 'no').toBe(true);
    expect(
      coverageStatusRaw === 'refactored' || coverageStatusRaw === 'not-applicable' || coverageStatusRaw === 'exception',
    ).toBe(true);

    const currentLoc = Number(currentLocRaw);

    expect(Number.isInteger(currentLoc)).toBe(true);
    expect(currentLoc).toBeGreaterThan(0);

    return {
      filePath,
      featureDomain,
      baselineLoc,
      baselineHasInlineTypesOrProps,
      baselineDecompositionCandidate,
      baselineCandidateReason,
      currentLoc,
      currentHasInlineTypesOrProps,
      currentDecompositionCandidate,
      currentCandidateReason,
      freezeViolationCodes,
      coverageStatus: coverageStatusRaw,
      statusRationale,
    };
  });
};

const readBaselineRegistry = (): string => {
  for (const baselinePath of BASELINE_REGISTRY_PATHS) {
    try {
      return execSync(`git show ${BASELINE_COMMIT}:${baselinePath}`, {
        cwd: repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    } catch {
      // Try next known path variant.
    }
  }

  throw new Error(`Unable to read baseline registry from commit ${BASELINE_COMMIT}`);
};

describe('TASK-200 Wave E feature UI coverage final report matrix', () => {
  const tasksJson = JSON.parse(fs.readFileSync(tasksPath, 'utf8')) as { tasks: TaskItem[] };
  const taskMap = new Map(tasksJson.tasks.map((task) => [task.id, task]));

  const baselineRegistry = parseRegistry(readBaselineRegistry());

  const currentRegistry = parseRegistry(fs.readFileSync(currentRegistryPath, 'utf8'));
  const freezeEntries = parseFreezeList(fs.readFileSync(freezeListPath, 'utf8'));
  const matrixEntries = parseMatrix(fs.readFileSync(matrixPath, 'utf8'));
  const featureFiles = listFeatureTsxFiles(featuresRoot).sort((left, right) => left.localeCompare(right));

  const baselineByPath = new Map(baselineRegistry.map((entry) => [entry.filePath, entry]));
  const currentByPath = new Map(currentRegistry.map((entry) => [entry.filePath, entry]));
  const freezeByPath = new Map(freezeEntries.map((entry) => [entry.filePath, entry]));

  test('keeps dependency chain valid and confirms Wave E prerequisites are done', () => {
    const task200 = taskMap.get('TASK-200');

    expect(task200).toBeDefined();
    expect(task200?.dependencies).toContain('TASK-199');
    expect(taskMap.get('TASK-199')?.status).toBe('done');
    expect(task200?.status === 'pending' || task200?.status === 'done').toBe(true);

    for (let value = 188; value <= 199; value += 1) {
      const taskId = `TASK-${String(value).padStart(3, '0')}`;
      expect(taskMap.get(taskId)?.status).toBe('done');
    }
  });

  test('covers every src/features/**/*.tsx file exactly once and matches current registry metadata', () => {
    const matrixPaths = matrixEntries.map((entry) => entry.filePath);
    const matrixSet = new Set(matrixPaths);
    const featureSet = new Set(featureFiles);
    const registrySet = new Set(currentRegistry.map((entry) => entry.filePath));

    expect(matrixEntries).toHaveLength(featureFiles.length);
    expect(matrixEntries).toHaveLength(currentRegistry.length);
    expect(matrixSet.size).toBe(matrixEntries.length);
    expect(matrixSet).toEqual(featureSet);
    expect(matrixSet).toEqual(registrySet);

    matrixEntries.forEach((entry) => {
      const registryEntry = currentByPath.get(entry.filePath);

      expect(registryEntry).toBeDefined();
      expect(entry.featureDomain).toBe(registryEntry?.featureDomain);
      expect(entry.currentLoc).toBe(registryEntry?.loc);
      expect(entry.currentHasInlineTypesOrProps).toBe(registryEntry?.hasInlineTypesOrProps ? 'yes' : 'no');
      expect(entry.currentDecompositionCandidate).toBe(registryEntry?.decompositionCandidate ? 'yes' : 'no');
      expect(entry.currentCandidateReason).toBe(registryEntry?.candidateReason);

      const baselineEntry = baselineByPath.get(entry.filePath);

      if (baselineEntry) {
        expect(entry.baselineLoc).toBe(String(baselineEntry.loc));
        expect(entry.baselineHasInlineTypesOrProps).toBe(baselineEntry.hasInlineTypesOrProps ? 'yes' : 'no');
        expect(entry.baselineDecompositionCandidate).toBe(baselineEntry.decompositionCandidate ? 'yes' : 'no');
        expect(entry.baselineCandidateReason).toBe(baselineEntry.candidateReason);
      } else {
        expect(entry.baselineLoc).toBe('-');
        expect(entry.baselineHasInlineTypesOrProps).toBe('-');
        expect(entry.baselineDecompositionCandidate).toBe('no');
        expect(entry.baselineCandidateReason).toBe('-');
      }
    });
  });

  test('applies deterministic status rules against baseline candidates and active freeze-list', () => {
    const expectedStatusByPath = new Map<string, MatrixEntry['coverageStatus']>();

    currentRegistry.forEach((entry) => {
      const freezeEntry = freezeByPath.get(entry.filePath);
      const baselineEntry = baselineByPath.get(entry.filePath);

      if (freezeEntry) {
        expectedStatusByPath.set(entry.filePath, 'exception');
      } else if (!baselineEntry || baselineEntry.decompositionCandidate) {
        expectedStatusByPath.set(entry.filePath, 'refactored');
      } else {
        expectedStatusByPath.set(entry.filePath, 'not-applicable');
      }
    });

    const actualStatusCount = {
      refactored: 0,
      'not-applicable': 0,
      exception: 0,
    };

    matrixEntries.forEach((entry) => {
      const expectedStatus = expectedStatusByPath.get(entry.filePath);
      expect(expectedStatus).toBeDefined();
      expect(entry.coverageStatus).toBe(expectedStatus);

      if (entry.coverageStatus === 'exception') {
        expect(entry.freezeViolationCodes).not.toBe('-');
        expect(freezeByPath.has(entry.filePath)).toBe(true);
        expect(entry.statusRationale.toLowerCase()).toContain('freeze-list');
      } else {
        expect(entry.freezeViolationCodes).toBe('-');
      }

      if (entry.coverageStatus === 'refactored') {
        expect(entry.statusRationale.toLowerCase()).toContain('decomposition');
      }

      if (entry.coverageStatus === 'not-applicable') {
        expect(entry.statusRationale.toLowerCase()).toContain('not a baseline candidate');
      }

      actualStatusCount[entry.coverageStatus] += 1;
    });

    const expectedStatusCount = {
      refactored: Array.from(expectedStatusByPath.values()).filter((status) => status === 'refactored').length,
      'not-applicable': Array.from(expectedStatusByPath.values()).filter((status) => status === 'not-applicable').length,
      exception: Array.from(expectedStatusByPath.values()).filter((status) => status === 'exception').length,
    };

    expect(actualStatusCount).toEqual(expectedStatusCount);
    expect(actualStatusCount.exception).toBe(freezeEntries.length);
  });
});
