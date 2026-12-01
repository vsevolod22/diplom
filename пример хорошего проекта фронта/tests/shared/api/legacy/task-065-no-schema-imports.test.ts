import fs from 'node:fs';
import path from 'node:path';

const PROJECT_SRC_ROOT = path.resolve(process.cwd(), 'src');
const LEGACY_SCHEMA_IMPORT = '@/shared/api/schema';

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

describe('TASK-065 schema migration', () => {
  it('has zero imports from legacy schema layer in src/**', () => {
    const allSourceFiles = collectSourceFiles(PROJECT_SRC_ROOT);
    const legacySchemaImportFiles: string[] = [];

    for (const sourceFile of allSourceFiles) {
      const sourceCode = fs.readFileSync(sourceFile, 'utf8');
      if (sourceCode.includes(LEGACY_SCHEMA_IMPORT)) {
        legacySchemaImportFiles.push(path.relative(process.cwd(), sourceFile));
      }
    }

    expect(legacySchemaImportFiles).toEqual([]);
  });
});
