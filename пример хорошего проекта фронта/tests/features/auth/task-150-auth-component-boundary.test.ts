import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const authRoot = path.resolve(repoRoot, 'src/features/auth');
const authPagesRoot = path.resolve(repoRoot, 'src/pages/utils/auth');
const authPagesFeatureAdapterPath = path.resolve(authPagesRoot, 'model/adapters/feature-auth.ts');
const authFormsAdapterPath = path.resolve(authRoot, 'model/adapters/auth-page-forms.adapter.ts');
const authFormsPortPath = path.resolve(authRoot, 'model/ports/auth-page-forms.port.ts');

const collectSourceFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
      continue;
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    if (entry.isFile() && isSourceFile) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-150 auth component boundary contracts', () => {
  it('auth feature and auth pages do not import unrelated feature/page domains directly', () => {
    const sourceFiles = [...collectSourceFiles(authRoot), ...collectSourceFiles(authPagesRoot)];
    const forbiddenPattern = /from ['"]@\/features\/(?!auth\b)[^'"]+|from ['"]@\/pages\/(?!utils\/auth\b)[^'"]+/;

    const violations = sourceFiles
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

  it('auth pages consume the auth feature public API without a feature-local forms registry', () => {
    const pagesAdapterSource = fs.readFileSync(authPagesFeatureAdapterPath, 'utf8');

    expect(pagesAdapterSource).toContain("from '@/features/auth';");
    expect(pagesAdapterSource).not.toContain("from '@/features/auth/");
    expect(fs.existsSync(authFormsAdapterPath)).toBe(false);
    expect(fs.existsSync(authFormsPortPath)).toBe(false);
  });
});
