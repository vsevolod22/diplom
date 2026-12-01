import fs from 'node:fs';
import path from 'node:path';

const PROJECT_SRC_ROOT = path.resolve(process.cwd(), 'src');
const LEGACY_IMPORT = "@/shared/api/legacy/rq-client";

const collectSourceFiles = (rootDir: string): string[] => {
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const absolutePath = path.join(rootDir, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(absolutePath));
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    if (!/\.(ts|tsx)$/.test(entry.name)) {
      continue;
    }

    files.push(absolutePath);
  }

  return files;
};

describe('TASK-063 rq-client migration', () => {
  it('has zero imports from legacy rq-client in src/**', () => {
    const allSourceFiles = collectSourceFiles(PROJECT_SRC_ROOT);
    const legacyImportFiles: string[] = [];

    for (const sourceFile of allSourceFiles) {
      const sourceCode = fs.readFileSync(sourceFile, 'utf8');
      if (sourceCode.includes(LEGACY_IMPORT)) {
        legacyImportFiles.push(path.relative(process.cwd(), sourceFile));
      }
    }

    expect(legacyImportFiles).toEqual([]);
  });
});
