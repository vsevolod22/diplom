import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const projectsRoot = path.resolve(repoRoot, 'src/features/projects');
const projectsApiRoot = path.resolve(projectsRoot, 'model/api');

const collectProjectSourceFiles = (dir: string): string[] => {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectProjectSourceFiles(fullPath));
      continue;
    }

    if (entry.isFile() && (fullPath.endsWith('.ts') || fullPath.endsWith('.tsx'))) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-072 projects boundary contracts', () => {
  it('projects feature has no deep imports from other feature internals', () => {
    const forbiddenPattern = /from ['"]@\/features\/(?!projects\b)[^'"]+\/(model|modules|ui|lib)\//;
    const files = collectProjectSourceFiles(projectsRoot);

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

  it('projects API hooks use local adapters instead of auth/meetings internals', () => {
    const apiFiles = fs
      .readdirSync(projectsApiRoot)
      .filter((filename) => filename.startsWith('use-') && filename.endsWith('.ts'));

    const violations = apiFiles.flatMap((filename) => {
      const source = fs.readFileSync(path.resolve(projectsApiRoot, filename), 'utf8');
      const hasAuthDeepImport = source.includes('@/features/auth/model/api/utils/format-error');
      const hasMeetingsDeepImport = source.includes('@/features/meetings/model/api/meeting-query-keys');
      return hasAuthDeepImport || hasMeetingsDeepImport ? [filename] : [];
    });

    expect(violations).toEqual([]);
  });
});
