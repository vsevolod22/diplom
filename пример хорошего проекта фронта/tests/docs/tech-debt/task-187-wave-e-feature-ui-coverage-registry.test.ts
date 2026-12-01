import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const reportPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-feature-ui-coverage-registry.md');
const registryPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-feature-ui-coverage-registry.tsv');

const REQUIRED_FEATURE_DOMAINS = [
  'auth',
  'projects',
  'company',
  'meetings',
  'ai-chat',
  'notifications',
  'integrations',
  'participants',
  'share',
  'upload-meeting',
  'help-center',
  'dashboard',
];

const parseRegistryCounters = (registryRaw: string) => {
  const lines = registryRaw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(1);

  const parsed = lines.map((line) => {
    const [, , locRaw, inlineRaw, candidateRaw] = line.split('\t');

    return {
      loc: Number(locRaw),
      inline: inlineRaw === 'yes',
      candidate: candidateRaw === 'yes',
    };
  });

  return {
    total: parsed.length,
    candidates: parsed.filter((entry) => entry.candidate).length,
    over200: parsed.filter((entry) => entry.loc > 200).length,
    inlineSignals: parsed.filter((entry) => entry.inline).length,
  };
};

describe('TASK-187 Wave E feature UI coverage registry document', () => {
  let report = '';

  beforeAll(() => {
    report = fs.readFileSync(reportPath, 'utf8');
  });

  test('contains required sections and repro commands', () => {
    expect(report).toContain('# Волна E Feature UI Coverage Registry');
    expect(report).toContain('## Команды воспроизведения');
    expect(report).toContain('## Волна E Rules');
    expect(report).toContain('## Registry Artifact');
    expect(report).toContain('## Coverage Snapshot');
    expect(report).toContain('## Feature Scope Matrix (minimum one scope + split plan)');
    expect(report).toContain('## Сводка верификации');

    expect(report).toContain('`pnpm exec jest tests/infrastructure/task-187-wave-e-feature-ui-coverage-registry.test.ts --runInBand`');
    expect(report).toContain('`pnpm exec jest tests/docs/tech-debt/task-187-wave-e-feature-ui-coverage-registry.test.ts --runInBand`');
    expect(report).toContain('`pnpm exec tsc --noEmit`');
    expect(report).toContain('`pnpm exec jest`');
  });

  test('documents Wave E rules and links registry artifact', () => {
    expect(report).toContain('`без визуальных изменений`');
    expect(report).toContain('`soft-limit 200 LOC`');
    expect(report).toContain('`model/types` or `ui/types`');

    expect(report).toContain('`docs/tech-debt/wave-e-feature-ui-coverage-registry.tsv`');
    expect(report).toContain('`docs/tech-debt/wave-e-feature-ui-coverage-registry.md`');

    expect(fs.existsSync(registryPath)).toBe(true);
  });

  test('matches snapshot counters from attached TSV', () => {
    const registryRaw = fs.readFileSync(registryPath, 'utf8');
    const counters = parseRegistryCounters(registryRaw);

    expect(report).toContain(`Total UI components in \`src/features/**/*.tsx\`: \`${counters.total}\`.`);
    expect(report).toContain(`Components with decomposition candidate flag: \`${counters.candidates}\`.`);
    expect(report).toContain(`Components above soft-limit (\`loc > 200\`): \`${counters.over200}\`.`);
    expect(report).toContain(`Components with inline types/props signal: \`${counters.inlineSignals}\`.`);
  });

  test('keeps scope matrix coverage for every required feature domain', () => {
    REQUIRED_FEATURE_DOMAINS.forEach((domain) => {
      expect(report).toContain(`| \`${domain}\` | \`src/features/`);
    });
  });
});
