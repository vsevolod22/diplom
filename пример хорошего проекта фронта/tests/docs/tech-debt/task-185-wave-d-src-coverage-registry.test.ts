import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const reportPath = path.resolve(repoRoot, 'docs/tech-debt/wave-d-src-coverage-registry.md');
const registryPath = path.resolve(repoRoot, 'docs/tech-debt/wave-d-src-coverage-registry.tsv');

const parseRegistryCounters = (registryRaw: string) => {
  const lines = registryRaw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(1);

  const generated = lines.filter((line) => line.includes('\tgenerated\t')).length;
  const manual = lines.filter((line) => line.includes('\tmanual\t')).length;

  return {
    total: lines.length,
    manual,
    generated,
  };
};

describe('TASK-185 Wave D src coverage registry document', () => {
  let report = '';

  beforeAll(() => {
    report = fs.readFileSync(reportPath, 'utf8');
  });

  test('contains required sections and verification commands', () => {
    expect(report).toContain('# Волна D `src/**` Coverage Registry (manual/generated)');
    expect(report).toContain('## Команды воспроизведения');
    expect(report).toContain('## Registry Artifacts');
    expect(report).toContain('## Coverage Snapshot');
    expect(report).toContain('## Generated Exception Mapping (manual boundaries)');
    expect(report).toContain('## Audit/Release Usage');
    expect(report).toContain('## Сводка верификации');

    expect(report).toContain('`pnpm exec jest tests/infrastructure/task-185-wave-d-src-coverage-registry.test.ts --runInBand`');
    expect(report).toContain('`pnpm exec jest tests/docs/tech-debt/task-185-wave-d-src-coverage-registry.test.ts --runInBand`');
    expect(report).toContain('`pnpm exec tsc --noEmit`');
    expect(report).toContain('`pnpm exec jest`');
  });

  test('references attached registry artifacts and generated/manual totals', () => {
    const registryRaw = fs.readFileSync(registryPath, 'utf8');
    const counters = parseRegistryCounters(registryRaw);

    expect(report).toContain('`docs/tech-debt/wave-d-src-coverage-registry.tsv`');
    expect(report).toContain('`docs/tech-debt/wave-d-src-coverage-registry.md`');
    expect(report).toContain(`Total files in \`src/**\`: \`${counters.total}\`.`);
    expect(report).toContain(`\`manual\`: \`${counters.manual}\`.`);
    expect(report).toContain(`\`generated\`: \`${counters.generated}\`.`);

    expect(fs.existsSync(registryPath)).toBe(true);
  });

  test('documents generated exception mapping to manual boundaries', () => {
    expect(report).toContain('`src/shared/api/kubb/client/**`');
    expect(report).toContain('`src/shared/api/kubb/types/**`');
    expect(report).toContain('`src/shared/api/kubb/schemas/**`');
    expect(report).toContain('`src/shared/api/request-client.ts`');
    expect(report).toContain('`src/shared/api/schema-compat.ts`');
  });
});
