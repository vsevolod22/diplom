import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const reportPath = path.resolve(repoRoot, 'docs/tech-debt/wave-d-final-report-v3.md');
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

describe('TASK-186 Wave D final report v3 document', () => {
  let report = '';

  beforeAll(() => {
    report = fs.readFileSync(reportPath, 'utf8');
  });

  test('contains required sections and release verification commands', () => {
    expect(report).toContain('# Волна D Final Refactor Report v3');
    expect(report).toContain('## Команды воспроизведения');
    expect(report).toContain('## Результаты программы (Waves A/B/C/D)');
    expect(report).toContain('## Волна D Closure Artifacts');
    expect(report).toContain('## Проверка DoD (RPD section 7)');
    expect(report).toContain('## Чек-лист готовности к релизу');
    expect(report).toContain('## Остаточные риски and Decisions');
    expect(report).toContain('## Next Architecture Steps');
    expect(report).toContain('## Сводка верификации');

    expect(report).toContain('`pnpm exec jest tests/infrastructure/task-186-wave-d-program-readiness.test.ts --runInBand`');
    expect(report).toContain('`pnpm exec jest tests/docs/tech-debt/task-186-wave-d-final-report-v3.test.ts --runInBand`');
    expect(report).toContain('`pnpm run build`');
    expect(report).toContain('`pnpm exec tsc --noEmit`');
    expect(report).toContain('`pnpm exec jest`');
  });

  test('contains complete wave/program metrics and range references', () => {
    const counters = parseRegistryCounters(fs.readFileSync(registryPath, 'utf8'));

    expect(report).toContain('`TASK-069..TASK-186`: `118/118` tasks completed');
    expect(report).toContain('Волна A (`TASK-069..TASK-104`): `36/36` done');
    expect(report).toContain('Волна B (`TASK-105..TASK-122`): `18/18` done');
    expect(report).toContain('Волна C (`TASK-123..TASK-182`): `60/60` done');
    expect(report).toContain('Волна D (`TASK-183..TASK-186`): `4/4` done');
    expect(report).toContain('API migration/zero-legacy gate (`TASK-051..TASK-068`): `18/18` done');
    expect(report).toContain('`38` stacks and `114` scenario tasks');
    expect(report).toContain(`\`${counters.total}\` files (\`${counters.manual}\` manual, \`${counters.generated}\` generated)`);
  });

  test('tracks remaining Wave D decisions after closing the former meetings boundary debt', () => {
    expect(report).toContain('`TD-183-1`');
    expect(report).toContain('`TASK-232`');
    expect(report).not.toContain('`TD-183-2`');
    expect(report).not.toContain('`TD-183-3`');
    expect(report).toContain('`PRG-184-1`');
    expect(report).toContain('`TASK-101`');

    expect(report).toContain('`NEXT-186-4`');
    expect(report).not.toContain('`NEXT-186-1`');
    expect(report).not.toContain('`NEXT-186-2`');
    expect(report).not.toContain('`NEXT-186-3`');
  });
});
