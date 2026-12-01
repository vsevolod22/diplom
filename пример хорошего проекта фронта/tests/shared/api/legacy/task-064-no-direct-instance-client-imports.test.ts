import fs from 'node:fs';
import path from 'node:path';

const PROJECT_SRC_ROOT = path.resolve(process.cwd(), 'src');
const API_INFRA_ROOT = path.resolve(PROJECT_SRC_ROOT, 'shared/api');
const INSTANCE_CLIENT_IMPORT_REGEX =
  /import\s*{[^}]*\b(fetchClient|publicFetchClient)\b[^}]*}\s*from\s*['"]@\/shared\/api\/instance['"]/;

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

describe('TASK-064 direct instance client migration', () => {
  it('does not import fetchClient/publicFetchClient outside shared/api infrastructure', () => {
    const sourceFiles = collectSourceFiles(PROJECT_SRC_ROOT);
    const violations: string[] = [];

    for (const sourceFile of sourceFiles) {
      if (sourceFile.startsWith(API_INFRA_ROOT)) {
        continue;
      }

      const sourceCode = fs.readFileSync(sourceFile, 'utf8');
      if (INSTANCE_CLIENT_IMPORT_REGEX.test(sourceCode)) {
        violations.push(path.relative(process.cwd(), sourceFile));
      }
    }

    expect(violations).toEqual([]);
  });
});
