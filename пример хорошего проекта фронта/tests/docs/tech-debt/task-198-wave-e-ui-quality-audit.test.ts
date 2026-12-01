import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const reportPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-ui-quality-audit.md');
const freezeListPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-ui-quality-freeze-list.tsv');

const parseFreezeCounters = (raw: string) => {
  const lines = raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(1);

  const parsed = lines.map((line) => {
    const [, domain, , violationCodes] = line.split('\t');

    return {
      domain,
      hasLocLimitViolation: violationCodes.includes('loc>200'),
      hasInlineTypesViolation: violationCodes.includes('inline-types-props'),
    };
  });

  const domainCounts = new Map<string, { total: number; over200: number; inline: number }>();

  parsed.forEach((entry) => {
    const current = domainCounts.get(entry.domain) ?? { total: 0, over200: 0, inline: 0 };

    current.total += 1;
    if (entry.hasLocLimitViolation) {
      current.over200 += 1;
    }

    if (entry.hasInlineTypesViolation) {
      current.inline += 1;
    }

    domainCounts.set(entry.domain, current);
  });

  return {
    total: parsed.length,
    over200: parsed.filter((entry) => entry.hasLocLimitViolation).length,
    inlineSignals: parsed.filter((entry) => entry.hasInlineTypesViolation).length,
    domains: Array.from(domainCounts.entries()).sort((left, right) => left[0].localeCompare(right[0])),
  };
};

describe('TASK-198 Wave E UI quality audit report', () => {
  let report = '';

  beforeAll(() => {
    report = fs.readFileSync(reportPath, 'utf8');
  });

  test('contains required sections and reproducible commands', () => {
    expect(report).toContain('# Волна E UI Quality Audit Gate');
    expect(report).toContain('## Команды воспроизведения');
    expect(report).toContain('## Audit Rules');
    expect(report).toContain('## Freeze-list Artifact (Allowed Exceptions)');
    expect(report).toContain('## Current Audit Snapshot');
    expect(report).toContain('## Project Checks Integration');
    expect(report).toContain('## Сводка верификации');

    expect(report).toContain('`pnpm exec jest tests/infrastructure/task-198-wave-e-ui-quality-audit.test.ts --runInBand`');
    expect(report).toContain('`pnpm exec jest tests/docs/tech-debt/task-198-wave-e-ui-quality-audit.test.ts --runInBand`');
    expect(report).toContain('`pnpm exec tsc --noEmit`');
    expect(report).toContain('`pnpm exec jest`');
  });

  test('references freeze-list schema with owner/eta/justification fields', () => {
    expect(report).toContain('`docs/tech-debt/wave-e-ui-quality-freeze-list.tsv`');
    expect(report).toContain('`path`');
    expect(report).toContain('`feature_domain`');
    expect(report).toContain('`loc`');
    expect(report).toContain('`violation_codes`');
    expect(report).toContain('`owner`');
    expect(report).toContain('`eta`');
    expect(report).toContain('`justification`');

    expect(fs.existsSync(freezeListPath)).toBe(true);
  });

  test('keeps snapshot counters aligned with freeze-list data', () => {
    const freezeRaw = fs.readFileSync(freezeListPath, 'utf8');
    const counters = parseFreezeCounters(freezeRaw);

    expect(report).toContain(`Total exceptions in freeze-list: \`${counters.total}\`.`);
    expect(report).toContain(`Exceptions with \`loc > 200\`: \`${counters.over200}\`.`);
    expect(report).toContain(`Exceptions with inline type signals: \`${counters.inlineSignals}\`.`);

    counters.domains.forEach(([domain, counts]) => {
      expect(report).toContain(`| \`${domain}\` | \`${counts.total}\` | \`${counts.over200}\` | \`${counts.inline}\` |`);
    });
  });

  test('documents that audit runs through infrastructure jest slice and full jest', () => {
    expect(report).toContain('`tests/infrastructure/task-198-wave-e-ui-quality-audit.test.ts`');
    expect(report).toContain('`tests/docs/tech-debt/task-198-wave-e-ui-quality-audit.test.ts`');
    expect(report).toContain('included in `pnpm exec jest`');
    expect(report).toContain('no runtime impact');
  });
});
