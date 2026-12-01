import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const companyRoot = path.resolve(repoRoot, 'src/features/company');
const companyUsersHookPath = path.resolve(companyRoot, 'model/api/use-list-company-users.ts');

const collectCompanySourceFiles = (dir: string): string[] => {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectCompanySourceFiles(fullPath));
      continue;
    }

    if (entry.isFile() && (fullPath.endsWith('.ts') || fullPath.endsWith('.tsx'))) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-075 company boundary contracts', () => {
  it('company feature has no deep imports from other feature internals', () => {
    const forbiddenPattern = /from ['"]@\/features\/(?!company\b)[^'"]+\/(model|modules|ui|lib)\//;
    const files = collectCompanySourceFiles(companyRoot);

    const violations = files
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenPattern.test(line))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
  });

  it('use-list-company-users relies on local error formatter adapter', () => {
    const source = fs.readFileSync(companyUsersHookPath, 'utf8');

    expect(source).toContain("import { formatCompanyErrorMessage } from './format-company-error';");
    expect(source).not.toContain("import { formatErrorMessage } from '@/features/auth/model/api/utils/format-error';");
  });
});
