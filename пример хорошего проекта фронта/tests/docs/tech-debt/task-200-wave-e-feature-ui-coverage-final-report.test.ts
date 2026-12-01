import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { beforeAll, describe, expect, test } from '@jest/globals';

type RegistryEntry = {
  filePath: string;
  featureDomain: string;
  loc: number;
  hasInlineTypesOrProps: boolean;
  decompositionCandidate: boolean;
};

type FreezeEntry = {
  filePath: string;
  featureDomain: string;
  violationCodes: string;
};

type MatrixEntry = {
  featureDomain: string;
  coverageStatus: 'refactored' | 'not-applicable' | 'exception';
};

const BASELINE_COMMIT = '5b95a119';
const BASELINE_REGISTRY_PATHS = [
  'docs/tech-debt/wave-e-feature-ui-coverage-registry.tsv',
  'docs/tech-debt/task-187-wave-e-feature-ui-coverage-registry.tsv',
];

const repoRoot = path.resolve(__dirname, '../../../');
const reportPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-feature-ui-coverage-final-report.md');
const currentRegistryPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-feature-ui-coverage-registry.tsv');
const freezeListPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-ui-quality-freeze-list.tsv');
const matrixPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-feature-ui-coverage-matrix.tsv');
const featuresRoot = path.resolve(repoRoot, 'src/features');

const TYPE_MODULE_PATTERN = /(?:\/types\/|(?:^|\/)types\.ts$|\.types\.ts$|ui-types\.ts$)/;

const parseRegistry = (raw: string): RegistryEntry[] => {
  const lines = raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  expect(lines[0]).toBe('path\tfeature_domain\tloc\thas_inline_types_or_props\tdecomposition_candidate\tcandidate_reason');

  return lines.slice(1).map((line) => {
    const columns = line.split('\t');
    expect(columns).toHaveLength(6);

    const [filePath, featureDomain, locRaw, inlineRaw, candidateRaw] = columns;

    return {
      filePath,
      featureDomain,
      loc: Number(locRaw),
      hasInlineTypesOrProps: inlineRaw === 'yes',
      decompositionCandidate: candidateRaw === 'yes',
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

    const [filePath, featureDomain, , violationCodes] = columns;

    return {
      filePath,
      featureDomain,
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

    const [, featureDomain, , , , , , , , , , coverageStatusRaw] = columns;

    expect(coverageStatusRaw === 'refactored' || coverageStatusRaw === 'not-applicable' || coverageStatusRaw === 'exception').toBe(
      true,
    );

    return {
      featureDomain,
      coverageStatus: coverageStatusRaw,
    };
  });
};

const listCurrentFeatureFiles = (directory: string): string[] => {
  const entries = fs.readdirSync(directory, { withFileTypes: true });

  return entries.flatMap((entry) => {
    const absolutePath = path.resolve(directory, entry.name);

    if (entry.isDirectory()) {
      return listCurrentFeatureFiles(absolutePath);
    }

    return [path.relative(repoRoot, absolutePath).split(path.sep).join('/')];
  });
};

const countTypeModules = (files: string[]): number =>
  files.filter((filePath) => filePath.endsWith('.ts') && TYPE_MODULE_PATTERN.test(filePath)).length;

const runCommand = (command: string, options: Parameters<typeof execSync>[1] = {}): string => {
  try {
    return execSync(command, options).toString();
  } catch (error) {
    const execError = error as NodeJS.ErrnoException & { status?: number; stdout?: Buffer | string };
    const stdout =
      typeof execError.stdout === 'string' ? execError.stdout : execError.stdout?.toString('utf8') ?? '';

    if (execError.code === 'EPERM' && execError.status === 0) {
      return stdout;
    }

    throw error;
  }
};

const readBaselineRegistry = (): string => {
  for (const baselinePath of BASELINE_REGISTRY_PATHS) {
    try {
      return runCommand(`git show ${BASELINE_COMMIT}:${baselinePath}`, {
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

describe('TASK-200 Wave E feature UI coverage final report document', () => {
  let report = '';

  beforeAll(() => {
    report = fs.readFileSync(reportPath, 'utf8');
  });

  test('contains required sections and reproducible commands', () => {
    expect(report).toContain('# Волна E Feature UI Coverage Final Report');
    expect(report).toContain('## Команды воспроизведения');
    expect(report).toContain('## Input Artifacts');
    expect(report).toContain('## Coverage Status Rules');
    expect(report).toContain('## До/После Metrics (Absolute)');
    expect(report).toContain('## Coverage Matrix Snapshot (All `src/features/**/*.tsx`)');
    expect(report).toContain('## Exceptions List (Canonical)');
    expect(report).toContain('## Волна E Status Consistency');
    expect(report).toContain('## Сводка верификации');

    expect(report).toContain('`pnpm exec jest tests/infrastructure/task-200-wave-e-feature-ui-coverage-final-report.test.ts --runInBand`');
    expect(report).toContain('`pnpm exec jest tests/docs/tech-debt/task-200-wave-e-feature-ui-coverage-final-report.test.ts --runInBand`');
    expect(report).toContain('`pnpm exec tsc --noEmit`');
    expect(report).toContain('`pnpm exec jest`');
  });

  test('keeps before/after metrics aligned with baseline/current registries and type-module counters', () => {
    const baselineRegistry = parseRegistry(readBaselineRegistry());

    const currentRegistry = parseRegistry(fs.readFileSync(currentRegistryPath, 'utf8'));
    const freezeEntries = parseFreezeList(fs.readFileSync(freezeListPath, 'utf8'));

    const baselineStats = {
      total: baselineRegistry.length,
      candidates: baselineRegistry.filter((entry) => entry.decompositionCandidate).length,
      over200: baselineRegistry.filter((entry) => entry.loc > 200).length,
      inline: baselineRegistry.filter((entry) => entry.hasInlineTypesOrProps).length,
    };

    const currentStats = {
      total: currentRegistry.length,
      candidates: currentRegistry.filter((entry) => entry.decompositionCandidate).length,
      over200: currentRegistry.filter((entry) => entry.loc > 200).length,
      inline: currentRegistry.filter((entry) => entry.hasInlineTypesOrProps).length,
    };

    const baselineFiles = runCommand(`git ls-tree -r --name-only ${BASELINE_COMMIT} src/features`, {
      cwd: repoRoot,
      encoding: 'utf8',
    })
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const currentFiles = listCurrentFeatureFiles(featuresRoot);

    const baselineTypeModules = countTypeModules(baselineFiles);
    const currentTypeModules = countTypeModules(currentFiles);

    expect(report).toContain(
      `| UI components (\`src/features/**/*.tsx\`) | \`${baselineStats.total}\` | \`${currentStats.total}\` | \`${currentStats.total - baselineStats.total >= 0 ? '+' : ''}${currentStats.total - baselineStats.total}\` |`,
    );
    expect(report).toContain(
      `| Decomposition candidates | \`${baselineStats.candidates}\` | \`${currentStats.candidates}\` | \`${currentStats.candidates - baselineStats.candidates}\` |`,
    );
    expect(report).toContain(
      `| Components with \`loc > 200\` | \`${baselineStats.over200}\` | \`${currentStats.over200}\` | \`${currentStats.over200 - baselineStats.over200}\` |`,
    );
    expect(report).toContain(
      `| Components with inline type/props signals | \`${baselineStats.inline}\` | \`${currentStats.inline}\` | \`${currentStats.inline - baselineStats.inline}\` |`,
    );
    expect(report).toContain(
      `| Extracted type modules in \`src/features/**\` | \`${baselineTypeModules}\` | \`${currentTypeModules}\` | \`${currentTypeModules - baselineTypeModules >= 0 ? '+' : ''}${currentTypeModules - baselineTypeModules}\` |`,
    );
    expect(report).toContain(
      `| Exception backlog (tracked) | \`${baselineStats.candidates}\` | \`${freezeEntries.length}\` | \`${freezeEntries.length - baselineStats.candidates}\` |`,
    );

    expect(report).toContain('`docs/tech-debt/wave-e-feature-ui-coverage-matrix.tsv`');
    expect(report).toContain('`docs/tech-debt/wave-e-ui-quality-freeze-list.tsv`');
  });

  test('keeps matrix status and exception-domain tables consistent with task-200/task-198 artifacts', () => {
    const matrixEntries = parseMatrix(fs.readFileSync(matrixPath, 'utf8'));
    const freezeEntries = parseFreezeList(fs.readFileSync(freezeListPath, 'utf8'));

    const statusCounters = {
      total: matrixEntries.length,
      refactored: matrixEntries.filter((entry) => entry.coverageStatus === 'refactored').length,
      notApplicable: matrixEntries.filter((entry) => entry.coverageStatus === 'not-applicable').length,
      exception: matrixEntries.filter((entry) => entry.coverageStatus === 'exception').length,
    };

    expect(report).toContain(`- Total components in matrix: \`${statusCounters.total}\`.`);
    expect(report).toContain(`- \`refactored\`: \`${statusCounters.refactored}\`.`);
    expect(report).toContain(`- \`not-applicable\`: \`${statusCounters.notApplicable}\`.`);
    expect(report).toContain(`- \`exception\`: \`${statusCounters.exception}\`.`);

    const byDomainStatus = new Map<string, { total: number; refactored: number; notApplicable: number; exception: number }>();

    matrixEntries.forEach((entry) => {
      const current = byDomainStatus.get(entry.featureDomain) ?? {
        total: 0,
        refactored: 0,
        notApplicable: 0,
        exception: 0,
      };

      current.total += 1;
      if (entry.coverageStatus === 'refactored') {
        current.refactored += 1;
      }

      if (entry.coverageStatus === 'not-applicable') {
        current.notApplicable += 1;
      }

      if (entry.coverageStatus === 'exception') {
        current.exception += 1;
      }

      byDomainStatus.set(entry.featureDomain, current);
    });

    Array.from(byDomainStatus.entries())
      .sort((left, right) => left[0].localeCompare(right[0]))
      .forEach(([domain, counters]) => {
        expect(report).toContain(
          `| \`${domain}\` | \`${counters.total}\` | \`${counters.refactored}\` | \`${counters.notApplicable}\` | \`${counters.exception}\` |`,
        );
      });

    const byDomainExceptions = new Map<string, { total: number; over200: number; inline: number }>();

    freezeEntries.forEach((entry) => {
      const current = byDomainExceptions.get(entry.featureDomain) ?? {
        total: 0,
        over200: 0,
        inline: 0,
      };

      current.total += 1;
      if (entry.violationCodes.includes('loc>200')) {
        current.over200 += 1;
      }

      if (entry.violationCodes.includes('inline-types-props')) {
        current.inline += 1;
      }

      byDomainExceptions.set(entry.featureDomain, current);
    });

    Array.from(byDomainExceptions.entries())
      .sort((left, right) => left[0].localeCompare(right[0]))
      .forEach(([domain, counters]) => {
        expect(report).toContain(`| \`${domain}\` | \`${counters.total}\` | \`${counters.over200}\` | \`${counters.inline}\` |`);
      });

    expect(report).toContain('`TASK-200` depends on `TASK-199`');
    expect(report).toContain('`TASK-188..TASK-199` are in `done` status');
  });
});
