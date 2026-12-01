import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

type FreezeEntry = {
  featureDomain: string;
  owner: string;
  eta: string;
};

type MatrixEntry = {
  featureDomain: string;
  coverageStatus: 'refactored' | 'not-applicable' | 'exception';
};

const repoRoot = path.resolve(__dirname, '../../../');
const reportPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-finalization-report.md');
const freezeListPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-ui-quality-freeze-list.tsv');
const matrixPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-feature-ui-coverage-matrix.tsv');

const parseFreezeList = (raw: string): FreezeEntry[] => {
  const lines = raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  expect(lines[0]).toBe('path\tfeature_domain\tloc\tviolation_codes\towner\teta\tjustification');

  return lines.slice(1).map((line) => {
    const columns = line.split('\t');
    expect(columns).toHaveLength(7);

    const [, featureDomain, , , owner, eta] = columns;
    expect(owner.trim().length).toBeGreaterThan(0);
    expect(eta).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    return {
      featureDomain,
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

    const [, featureDomain, , , , , , , , , , coverageStatusRaw] = columns;
    const coverageStatus = coverageStatusRaw as MatrixEntry['coverageStatus'];
    expect(coverageStatus === 'refactored' || coverageStatus === 'not-applicable' || coverageStatus === 'exception').toBe(true);

    return {
      featureDomain,
      coverageStatus,
    };
  });
};

describe('TASK-201 Wave E finalization report document', () => {
  let report = '';

  beforeAll(() => {
    report = fs.readFileSync(reportPath, 'utf8');
  });

  test('contains required sections and release verification commands', () => {
    expect(report).toContain('# Волна E Finalization Report');
    expect(report).toContain('## Команды воспроизведения');
    expect(report).toContain('## Волна E Program Closure Snapshot');
    expect(report).toContain('## Проверка DoD (Волна E)');
    expect(report).toContain('## Инварианты чек-листа и аудита');
    expect(report).toContain('## Бэклог последующих работ (Exceptions With Owner/ETA)');
    expect(report).toContain('## Чек-лист готовности к релизу');
    expect(report).toContain('## Сводка верификации');

    expect(report).toContain('`pnpm exec jest tests/infrastructure/task-201-wave-e-release-readiness.test.ts --runInBand`');
    expect(report).toContain('`pnpm exec jest tests/docs/tech-debt/task-201-wave-e-finalization-report.test.ts --runInBand`');
    expect(report).toContain('`pnpm run build`');
    expect(report).toContain('`pnpm exec tsc --noEmit`');
    expect(report).toContain('`pnpm exec jest`');
  });

  test('keeps matrix metrics and domain coverage aligned with task-200/task-198 artifacts', () => {
    const freezeEntries = parseFreezeList(fs.readFileSync(freezeListPath, 'utf8'));
    const matrixEntries = parseMatrix(fs.readFileSync(matrixPath, 'utf8'));

    const statusCounters = {
      refactored: matrixEntries.filter((entry) => entry.coverageStatus === 'refactored').length,
      notApplicable: matrixEntries.filter((entry) => entry.coverageStatus === 'not-applicable').length,
      exception: matrixEntries.filter((entry) => entry.coverageStatus === 'exception').length,
    };

    expect(report).toContain(`- Total Волна E UI components in matrix: \`${matrixEntries.length}\`.`);
    expect(report).toContain(`- Exception backlog from freeze-list: \`${freezeEntries.length}\`.`);
    expect(report).toContain(
      `- Matrix status distribution: \`refactored=${statusCounters.refactored}\`, \`not-applicable=${statusCounters.notApplicable}\`, \`exception=${statusCounters.exception}\`.`,
    );

    const domains = Array.from(new Set(matrixEntries.map((entry) => entry.featureDomain))).sort((left, right) =>
      left.localeCompare(right),
    );
    domains.forEach((domain) => {
      expect(report).toContain(`\`${domain}\``);
    });

    expect(report).toContain('`TASK-187..TASK-201`');
    expect(report).toContain('`TASK-187..TASK-200`');
  });

  test('keeps follow-up owner and eta mapping consistent with freeze-list', () => {
    const freezeEntries = parseFreezeList(fs.readFileSync(freezeListPath, 'utf8'));
    const byDomain = new Map<string, { count: number; owners: Set<string>; etas: Set<string> }>();

    freezeEntries.forEach((entry) => {
      const current = byDomain.get(entry.featureDomain) ?? { count: 0, owners: new Set<string>(), etas: new Set<string>() };
      current.count += 1;
      current.owners.add(entry.owner);
      current.etas.add(entry.eta);
      byDomain.set(entry.featureDomain, current);
    });

    Array.from(byDomain.entries())
      .sort((left, right) => left[0].localeCompare(right[0]))
      .forEach(([domain, counters]) => {
        expect(counters.owners.size).toBe(1);
        expect(counters.etas.size).toBe(1);

        const owner = Array.from(counters.owners.values())[0];
        const eta = Array.from(counters.etas.values())[0];

        expect(report).toContain(`| \`${domain}\` | \`${counters.count}\` | \`${owner}\` | \`${eta}\` |`);
      });
  });
});
