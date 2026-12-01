import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

type RegistryEntry = {
  filePath: string;
  classification: 'manual' | 'generated';
  linkedManualBoundary: string;
  generatedExceptionReason: string;
};

const repoRoot = path.resolve(__dirname, '../..');
const srcRoot = path.resolve(repoRoot, 'src');
const registryPath = path.resolve(repoRoot, 'docs/tech-debt/wave-d-src-coverage-registry.tsv');

const GENERATED_GROUP_MATCHERS = [
  (value: string) => value.startsWith('src/shared/api/kubb/client/'),
  (value: string) => value.startsWith('src/shared/api/kubb/types/'),
  (value: string) => value.startsWith('src/shared/api/kubb/schemas/'),
  (value: string) => value === 'src/shared/api/kubb/hooks/generated.ts',
  (value: string) => value === 'src/shared/api/kubb/hooks/index.ts',
  (value: string) => value === 'src/shared/api/kubb/index.ts',
];

const listFilesRecursively = (directory: string): string[] => {
  const entries = fs.readdirSync(directory, { withFileTypes: true });

  return entries.flatMap((entry) => {
    const absolutePath = path.resolve(directory, entry.name);

    if (entry.isDirectory()) {
      return listFilesRecursively(absolutePath);
    }

    return [path.relative(repoRoot, absolutePath).split(path.sep).join('/')];
  });
};

const parseRegistry = (raw: string): RegistryEntry[] => {
  const lines = raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  expect(lines[0]).toBe('path\tclassification\tlinked_manual_boundary\tgenerated_exception_reason');

  return lines.slice(1).map((line) => {
    const columns = line.split('\t');

    expect(columns).toHaveLength(4);

    const [filePath, classification, linkedManualBoundary, generatedExceptionReason] = columns;

    expect(classification === 'manual' || classification === 'generated').toBe(true);

    return {
      filePath,
      classification: classification as 'manual' | 'generated',
      linkedManualBoundary,
      generatedExceptionReason,
    };
  });
};

describe('TASK-185 Wave D src coverage registry', () => {
  const registryRaw = fs.readFileSync(registryPath, 'utf8');
  const registryEntries = parseRegistry(registryRaw);
  const srcFiles = listFilesRecursively(srcRoot).sort((a, b) => a.localeCompare(b));
  const registryFiles = registryEntries.map((entry) => entry.filePath);
  const registryFileSet = new Set(registryFiles);
  const srcFileSet = new Set(srcFiles);
  const entryByPath = new Map(registryEntries.map((entry) => [entry.filePath, entry]));

  test('covers every src/** file exactly once', () => {
    expect(registryEntries).toHaveLength(srcFiles.length);
    expect(registryFileSet.size).toBe(registryEntries.length);
    expect(registryFileSet).toEqual(srcFileSet);
  });

  test('keeps valid classification values and generated mapping invariants', () => {
    registryEntries.forEach((entry) => {
      expect(entry.classification === 'manual' || entry.classification === 'generated').toBe(true);

      if (entry.classification === 'manual') {
        expect(entry.linkedManualBoundary).toBe('-');
        expect(entry.generatedExceptionReason).toBe('-');
        return;
      }

      const matchesKnownGeneratedGroup = GENERATED_GROUP_MATCHERS.some((matcher) => matcher(entry.filePath));
      expect(matchesKnownGeneratedGroup).toBe(true);

      expect(entry.linkedManualBoundary).not.toBe('-');
      expect(entry.generatedExceptionReason).not.toBe('-');
      expect(fs.existsSync(path.resolve(repoRoot, entry.linkedManualBoundary))).toBe(true);

      const linkedBoundaryEntry = entryByPath.get(entry.linkedManualBoundary);
      expect(linkedBoundaryEntry).toBeDefined();
      expect(linkedBoundaryEntry?.classification).toBe('manual');
    });
  });

  test('keeps generated coverage non-empty and fully explainable', () => {
    const generatedEntries = registryEntries.filter((entry) => entry.classification === 'generated');
    const manualEntries = registryEntries.filter((entry) => entry.classification === 'manual');

    expect(generatedEntries.length).toBeGreaterThan(0);
    expect(manualEntries.length).toBeGreaterThan(0);

    generatedEntries.forEach((entry) => {
      expect(entry.generatedExceptionReason.length).toBeGreaterThan(10);
    });

    const generatedBoundarySet = new Set(generatedEntries.map((entry) => entry.linkedManualBoundary));

    generatedBoundarySet.forEach((boundaryPath) => {
      const boundaryEntry = entryByPath.get(boundaryPath);
      expect(boundaryEntry?.classification).toBe('manual');
    });
  });
});
