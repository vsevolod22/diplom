import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const shareRoot = path.resolve(repoRoot, 'src/features/share');
const shareDownloadHookPath = path.resolve(shareRoot, 'model/api/use-download-meeting-share.ts');

const collectSourceFiles = (dirPath: string): string[] => {
  return fs.readdirSync(dirPath, { withFileTypes: true }).flatMap((entry) => {
    const targetPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      return collectSourceFiles(targetPath);
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    return isSourceFile ? [targetPath] : [];
  });
};

describe('TASK-093 share boundary contracts', () => {
  test('share module files do not import other features directly', () => {
    const sourceFiles = collectSourceFiles(shareRoot);
    const crossFeatureImports = sourceFiles.flatMap((filePath) => {
      const source = fs.readFileSync(filePath, 'utf8');
      const hasCrossFeatureImport = /from ['"]@\/features\//.test(source);

      return hasCrossFeatureImport ? [path.relative(repoRoot, filePath)] : [];
    });

    expect(crossFeatureImports).toEqual([]);
  });

  test('download hook uses shared auth boundary instead of auth feature store import', () => {
    const source = fs.readFileSync(shareDownloadHookPath, 'utf8');

    expect(source).toContain("from '../share-boundary';");
    expect(source).not.toContain("from '@/shared/api/request-client'");
    expect(source).not.toContain("from '@/features/auth'");
  });
});
