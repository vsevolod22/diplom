import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../');
const sharedHooksRoot = path.resolve(repoRoot, 'src/shared/hooks');
const sharedUtilsRoot = path.resolve(repoRoot, 'src/shared/utils');
const sharedThemeContextPath = path.resolve(sharedHooksRoot, 'useTheme/theme-provider-context.ts');
const sharedUseThemeHookPath = path.resolve(sharedHooksRoot, 'useTheme/useTheme.ts');
const appThemeProviderPath = path.resolve(repoRoot, 'src/app/providers/Theme/ThemeProvider.tsx');
const appThemeBoundaryPath = path.resolve(
  repoRoot,
  'src/app/providers/Theme/model/theme-provider-boundary.ts',
);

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

describe('TASK-114 shared hooks+utils boundary contracts', () => {
  it('shared hooks/utils do not import app/pages/features/widgets/entities internals', () => {
    const forbiddenPattern = /from ['"]@\/(app|pages|features|widgets|entities)\//;
    const files = [...collectSourceFiles(sharedHooksRoot), ...collectSourceFiles(sharedUtilsRoot)];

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

  it('useTheme consumes local shared theme context contract', () => {
    const hookSource = fs.readFileSync(sharedUseThemeHookPath, 'utf8');
    const contextSource = fs.readFileSync(sharedThemeContextPath, 'utf8');

    expect(hookSource).toContain("from './theme-provider-context';");
    expect(hookSource).not.toContain("from '@/app/providers';");
    expect(contextSource).toContain("export type Theme = 'dark' | 'light' | 'system';");
    expect(contextSource).toContain('export const ThemeProviderContext = createContext<ThemeProviderState>(initialState);');
  });

  it('app ThemeProvider uses shared theme context contract via local app boundary', () => {
    const source = fs.readFileSync(appThemeProviderPath, 'utf8');
    const boundarySource = fs.readFileSync(appThemeBoundaryPath, 'utf8');

    expect(source).toContain("from './model/theme-provider-boundary';");
    expect(source).not.toContain('createContext');
    expect(boundarySource).toContain("from '@/shared/hooks/useTheme/theme-provider-context';");
  });
});
