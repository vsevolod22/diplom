import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

type ViolationCode = 'loc>200' | 'inline-types-props';

type FreezeEntry = {
  filePath: string;
  featureDomain: string;
  loc: number;
  violationCodes: ViolationCode[];
  owner: string;
  eta: string;
  justification: string;
};

type AuditEntry = {
  filePath: string;
  featureDomain: string;
  loc: number;
  violationCodes: ViolationCode[];
};

const SOFT_LIMIT = 200;

const INLINE_TYPES_PATTERN =
  /(?:^|\n)\s*(?:export\s+)?interface\s+\w+\s*Props\b|(?:^|\n)\s*(?:export\s+)?type\s+\w+\s*Props\s*=|:\s*\{[^\n{}]*\}\s*\)|:\s*\{[^\n{}]*\}\s*=>|React\.FC<|\bFC</m;

const repoRoot = path.resolve(__dirname, '../..');
const featuresRoot = path.resolve(repoRoot, 'src/features');
const freezeListPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-ui-quality-freeze-list.tsv');
const jestConfigPath = path.resolve(repoRoot, 'jest.config.cjs');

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

const parseViolationCodes = (value: string): ViolationCode[] => {
  const codes = value
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);

  expect(codes.length).toBeGreaterThan(0);

  const knownCodes = new Set(['loc>200', 'inline-types-props']);
  codes.forEach((code) => {
    expect(knownCodes.has(code)).toBe(true);
  });

  const uniqueCodes = Array.from(new Set(codes));
  expect(uniqueCodes.length).toBe(codes.length);

  return uniqueCodes as ViolationCode[];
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

    const [filePath, featureDomain, locRaw, violationCodesRaw, owner, eta, justification] = columns;
    const loc = Number(locRaw);

    expect(Number.isInteger(loc)).toBe(true);
    expect(loc).toBeGreaterThan(0);
    expect(filePath.startsWith('src/features/')).toBe(true);
    expect(owner.trim()).not.toBe('');
    expect(owner).not.toBe('-');
    expect(eta).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(justification.length).toBeGreaterThan(20);

    return {
      filePath,
      featureDomain,
      loc,
      violationCodes: parseViolationCodes(violationCodesRaw),
      owner,
      eta,
      justification,
    };
  });
};

const collectAuditEntries = (featureFiles: string[]): AuditEntry[] => {
  return featureFiles
    .map((filePath) => {
      const source = fs.readFileSync(path.resolve(repoRoot, filePath), 'utf8');
      const loc = source.split('\n').length;
      const hasInlineTypesOrProps = INLINE_TYPES_PATTERN.test(source);
      const violationCodes: ViolationCode[] = [];

      if (loc > SOFT_LIMIT) {
        violationCodes.push('loc>200');
      }

      if (hasInlineTypesOrProps) {
        violationCodes.push('inline-types-props');
      }

      if (violationCodes.length === 0) {
        return null;
      }

      return {
        filePath,
        featureDomain: filePath.split('/')[2],
        loc,
        violationCodes,
      };
    })
    .filter((entry): entry is AuditEntry => entry !== null)
    .sort((left, right) => left.filePath.localeCompare(right.filePath));
};

describe('TASK-198 Wave E UI quality audit gate', () => {
  const featureFiles = listFeatureTsxFiles(featuresRoot).sort((a, b) => a.localeCompare(b));
  const auditEntries = collectAuditEntries(featureFiles);
  const freezeRaw = fs.readFileSync(freezeListPath, 'utf8');
  const freezeEntries = parseFreezeList(freezeRaw);

  test('reproducibly audits ui quality rules for src/features/**/*.tsx', () => {
    expect(featureFiles.length).toBeGreaterThan(0);

    const overLimitCount = auditEntries.filter((entry) => entry.violationCodes.includes('loc>200')).length;
    const inlineSignalCount = auditEntries.filter((entry) => entry.violationCodes.includes('inline-types-props')).length;

    expect(auditEntries).toHaveLength(0);
    expect(overLimitCount).toBe(0);
    expect(inlineSignalCount).toBe(0);
  });

  test('freeze-list matches current violation set exactly', () => {
    const freezeByPath = new Map(freezeEntries.map((entry) => [entry.filePath, entry]));

    expect(freezeEntries).toHaveLength(auditEntries.length);
    expect(freezeByPath.size).toBe(freezeEntries.length);

    auditEntries.forEach((auditEntry) => {
      const freezeEntry = freezeByPath.get(auditEntry.filePath);

      expect(freezeEntry).toBeDefined();
      expect(freezeEntry?.featureDomain).toBe(auditEntry.featureDomain);
      expect(freezeEntry?.loc).toBe(auditEntry.loc);
      expect(freezeEntry?.violationCodes.join(';')).toBe(auditEntry.violationCodes.join(';'));
    });
  });

  test('freeze-list keeps explicit owner/eta/justification for every exception', () => {
    freezeEntries.forEach((entry) => {
      expect(entry.owner.toLowerCase()).toContain('owner');

      if (entry.violationCodes.includes('loc>200')) {
        expect(entry.justification.toLowerCase()).toContain('decomposition');
      }

      if (entry.violationCodes.includes('inline-types-props')) {
        expect(entry.justification.toLowerCase()).toContain('type');
      }
    });
  });

  test('audit is wired into project checks through jest test roots', () => {
    const jestConfig = fs.readFileSync(jestConfigPath, 'utf8');

    expect(jestConfig).toContain("roots: ['<rootDir>/tests']");
    expect(jestConfig).toContain("'**/*.test.ts'");
  });
});
