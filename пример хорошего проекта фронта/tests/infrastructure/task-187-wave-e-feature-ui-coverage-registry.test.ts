import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

type RegistryEntry = {
  filePath: string;
  featureDomain: string;
  loc: number;
  hasInlineTypesOrProps: boolean;
  decompositionCandidate: boolean;
  candidateReason: string;
};

const repoRoot = path.resolve(__dirname, '../..');
const featuresRoot = path.resolve(repoRoot, 'src/features');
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

const INLINE_TYPES_PATTERN =
  /(?:^|\n)\s*(?:export\s+)?interface\s+\w+\s*Props\b|(?:^|\n)\s*(?:export\s+)?type\s+\w+\s*Props\s*=|:\s*\{[^\n{}]*\}\s*\)|:\s*\{[^\n{}]*\}\s*=>|React\.FC<|\bFC</m;

const listFeatureTsxFiles = (directory: string): string[] => {
  const entries = fs.readdirSync(directory, { withFileTypes: true });

  return entries.flatMap((entry) => {
    const absolutePath = path.resolve(directory, entry.name);

    if (entry.isDirectory()) {
      return listFeatureTsxFiles(absolutePath);
    }

    if (absolutePath.endsWith('.tsx')) {
      return [path.relative(repoRoot, absolutePath).split(path.sep).join('/')];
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

    const [filePath, featureDomain, locRaw, hasInlineRaw, candidateRaw, candidateReason] = columns;

    expect(hasInlineRaw === 'yes' || hasInlineRaw === 'no').toBe(true);
    expect(candidateRaw === 'yes' || candidateRaw === 'no').toBe(true);

    const loc = Number(locRaw);
    expect(Number.isInteger(loc)).toBe(true);
    expect(loc).toBeGreaterThan(0);

    return {
      filePath,
      featureDomain,
      loc,
      hasInlineTypesOrProps: hasInlineRaw === 'yes',
      decompositionCandidate: candidateRaw === 'yes',
      candidateReason,
    };
  });
};

describe('TASK-187 Wave E feature UI coverage registry', () => {
  const registryRaw = fs.readFileSync(registryPath, 'utf8');
  const registryEntries = parseRegistry(registryRaw);
  const featureFiles = listFeatureTsxFiles(featuresRoot).sort((a, b) => a.localeCompare(b));
  const registryPaths = registryEntries.map((entry) => entry.filePath);
  const registrySet = new Set(registryPaths);
  const featureFileSet = new Set(featureFiles);

  test('covers every src/features/**/*.tsx file exactly once', () => {
    expect(registryEntries).toHaveLength(featureFiles.length);
    expect(registrySet.size).toBe(registryEntries.length);
    expect(registrySet).toEqual(featureFileSet);
  });

  test('keeps deterministic metadata for LOC, inline types and decomposition flag', () => {
    registryEntries.forEach((entry) => {
      const absolutePath = path.resolve(repoRoot, entry.filePath);
      const source = fs.readFileSync(absolutePath, 'utf8');
      const actualLoc = source.split('\n').length;
      const actualInlineSignal = INLINE_TYPES_PATTERN.test(source);

      expect(entry.loc).toBe(actualLoc);
      expect(entry.hasInlineTypesOrProps).toBe(actualInlineSignal);

      const expectedDomain = entry.filePath.split('/')[2];
      expect(entry.featureDomain).toBe(expectedDomain);

      if (entry.decompositionCandidate) {
        expect(entry.candidateReason).not.toBe('-');
      } else {
        expect(entry.candidateReason).toBe('-');
      }

      if (entry.loc > 200) {
        expect(entry.decompositionCandidate).toBe(true);
        expect(entry.candidateReason).toContain('loc>200');
      }

      if (entry.hasInlineTypesOrProps) {
        expect(entry.decompositionCandidate).toBe(true);
        expect(entry.candidateReason).toContain('inline-types-props');
      }
    });
  });

  test('covers all required feature domains from Wave E scope', () => {
    const domainSet = new Set(registryEntries.map((entry) => entry.featureDomain));

    REQUIRED_FEATURE_DOMAINS.forEach((domain) => {
      expect(domainSet.has(domain)).toBe(true);
    });
  });
});
